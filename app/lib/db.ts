// Server-side Neon access for visitor chibis. Only import this from route
// handlers or other server code, never from client components.

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Relation } from "./people";
import type { Gender } from "./room/look";
import {
  CHAT_COOLDOWN_SECONDS,
  CHAT_IP_PER_TEN_MINUTES,
  CHAT_PAGE_SIZE,
  CHAT_VISITOR_PER_MINUTE,
} from "./peopleChat";
import {
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_HOURS,
  VISITOR_LIMIT,
  type CreateChibiInput,
  type UpdateChibiInput,
} from "./visitor";

export interface VisitorRow {
  id: string;
  name: string;
  relation: Relation;
  fun_fact: string;
  gender: Gender;
  seed: number;
  /** Custom look jsonb from Postgres; null means derive it from the seed. */
  look: unknown;
}

export interface ChatMessageRow {
  id: string;
  visitor_id: string | null;
  author_name: string;
  author_exists: boolean;
  body: string;
  created_at: string;
}

export const VISITOR_COOKIE = "mdey_chibi";
export const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

let cached: { url: string; sql: NeonQueryFunction<false, false> } | null = null;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function getSql(): NeonQueryFunction<false, false> | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!cached || cached.url !== url) {
    cached = { url, sql: neon(url) };
  }
  return cached.sql;
}

/** Newest visitor rows first (the query limit is VISITOR_LIMIT). */
export async function listVisitorRows(): Promise<VisitorRow[]> {
  const sql = getSql();
  if (!sql) return [];
  const rows = await sql`
    select id, name, relation, fun_fact, gender, seed, look
    from visitor_chibis
    order by created_at desc
    limit ${VISITOR_LIMIT}
  `;
  // Oldest first, so the crowd grows in a stable order.
  return (rows as unknown as VisitorRow[]).reverse();
}

export async function countVisitors(): Promise<number> {
  const sql = getSql();
  if (!sql) return 0;
  const rows = await sql`select count(*)::int as count from visitor_chibis`;
  return Number((rows[0] as { count?: number } | undefined)?.count ?? 0);
}

export async function findVisitorByHash(
  browserHash: string,
): Promise<VisitorRow | null> {
  const sql = getSql();
  if (!sql) return null;
  const rows = await sql`
    select id, name, relation, fun_fact, gender, seed, look
    from visitor_chibis
    where browser_hash = ${browserHash}
    limit 1
  `;
  return (rows[0] as unknown as VisitorRow | undefined) ?? null;
}

export async function countRecentByIp(ipHash: string): Promise<number> {
  const sql = getSql();
  if (!sql) return 0;
  const rows = await sql`
    select count(*)::int as count
    from visitor_chibis
    where ip_hash = ${ipHash}
      and created_at > now() - make_interval(hours => ${RATE_LIMIT_WINDOW_HOURS})
  `;
  return Number((rows[0] as { count?: number } | undefined)?.count ?? 0);
}

/** Insert a new visitor; returns null if this browser already has a chibi. */
export async function insertVisitor(params: {
  browserHash: string;
  ipHash: string;
  input: CreateChibiInput;
}): Promise<VisitorRow | null> {
  const sql = getSql();
  if (!sql) return null;
  const { browserHash, ipHash, input } = params;
  const look = input.look ? JSON.stringify(input.look) : null;
  const rows = await sql`
    insert into visitor_chibis
      (browser_hash, name, relation, fun_fact, gender, seed, look, ip_hash)
    values
      (${browserHash}, ${input.name}, ${input.relation}, ${input.funFact},
       ${input.gender}, ${input.seed}, ${look}::jsonb, ${ipHash})
    on conflict (browser_hash) do nothing
    returning id, name, relation, fun_fact, gender, seed, look
  `;
  return (rows[0] as unknown as VisitorRow | undefined) ?? null;
}

/** Update the visitor owned by this browser; returns null if none exists. */
export async function updateVisitor(
  browserHash: string,
  input: UpdateChibiInput,
): Promise<VisitorRow | null> {
  const sql = getSql();
  if (!sql) return null;
  const look = input.look ? JSON.stringify(input.look) : null;
  const rows = await sql`
    update visitor_chibis
    set name = ${input.name},
        relation = ${input.relation},
        fun_fact = ${input.funFact},
        gender = ${input.gender},
        look = coalesce(${look}::jsonb, look),
        updated_at = now()
    where browser_hash = ${browserHash}
    returning id, name, relation, fun_fact, gender, seed, look
  `;
  return (rows[0] as unknown as VisitorRow | undefined) ?? null;
}

/** Delete the visitor owned by this browser; true when a row was removed. */
export async function deleteVisitor(browserHash: string): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  const rows = await sql`
    delete from visitor_chibis
    where browser_hash = ${browserHash}
    returning id
  `;
  return rows.length > 0;
}

/* -------------------------------- room chat ------------------------------- */

const CHAT_SELECT = `
  select m.id::text as id,
         m.visitor_id::text as visitor_id,
         coalesce(v.name, m.author_name) as author_name,
         (v.id is not null) as author_exists,
         m.body,
         to_char(
           m.created_at at time zone 'utc',
           'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
         ) as created_at
  from chat_messages m
  left join visitor_chibis v on v.id = m.visitor_id
`;

/** Latest CHAT_PAGE_SIZE messages, or messages after a cursor, oldest first. */
export async function listChatMessages(
  afterId: string | null,
): Promise<ChatMessageRow[]> {
  const sql = getSql();
  if (!sql) return [];

  if (afterId) {
    const rows = await sql.query(
      `${CHAT_SELECT}
       where m.id > $1::bigint
       order by m.id asc
       limit $2`,
      [afterId, CHAT_PAGE_SIZE],
    );
    return rows as unknown as ChatMessageRow[];
  }

  const rows = await sql.query(
    `${CHAT_SELECT}
     order by m.id desc
     limit $1`,
    [CHAT_PAGE_SIZE],
  );
  return (rows as unknown as ChatMessageRow[]).reverse();
}

/**
 * Insert a chat message for a verified visitor when all rate limits allow it.
 * Returns null when a limit blocks the insert (or the visitor vanished).
 */
export async function insertChatMessage(params: {
  visitorId: string;
  body: string;
  ipHash: string;
}): Promise<ChatMessageRow | null> {
  const sql = getSql();
  if (!sql) return null;
  const { visitorId, body, ipHash } = params;

  const rows = await sql`
    insert into chat_messages (visitor_id, author_name, body, ip_hash)
    select v.id, v.name, ${body}, ${ipHash}
    from visitor_chibis v
    where v.id = ${visitorId}::uuid
      and not exists (
        select 1 from chat_messages
        where visitor_id = v.id
          and created_at > now() - make_interval(secs => ${CHAT_COOLDOWN_SECONDS})
      )
      and (
        select count(*) from chat_messages
        where visitor_id = v.id
          and created_at > now() - make_interval(secs => 60)
      ) < ${CHAT_VISITOR_PER_MINUTE}
      and (
        select count(*) from chat_messages
        where ip_hash = ${ipHash}
          and created_at > now() - make_interval(secs => 600)
      ) < ${CHAT_IP_PER_TEN_MINUTES}
    returning id::text as id,
              visitor_id::text as visitor_id,
              author_name,
              body,
              to_char(
                created_at at time zone 'utc',
                'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
              ) as created_at
  `;

  const row = rows[0] as
    | Omit<ChatMessageRow, "author_exists">
    | undefined;
  return row ? { ...row, author_exists: true } : null;
}

/* ----------------------------- browser identity --------------------------- */

export function newBrowserToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashBrowserToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headers.get("x-real-ip")?.trim() || "unknown";
}

export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT || "mdey-dev-salt";
  return createHmac("sha256", salt).update(ip).digest("hex");
}

export function rateLimitMax(): number {
  // Local development gets a much higher ceiling so testing isn't blocked.
  return process.env.NODE_ENV === "production" ? RATE_LIMIT_MAX : 50;
}

export function visitorCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: VISITOR_COOKIE_MAX_AGE,
  };
}
