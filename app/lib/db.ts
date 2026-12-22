// Server-side Neon access for visitor chibis. Only import this from route
// handlers or other server code, never from client components.

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Relation } from "./people";
import type { Gender } from "./room/look";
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
    select id, name, relation, fun_fact, gender, seed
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
    select id, name, relation, fun_fact, gender, seed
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
  const rows = await sql`
    insert into visitor_chibis
      (browser_hash, name, relation, fun_fact, gender, seed, ip_hash)
    values
      (${browserHash}, ${input.name}, ${input.relation}, ${input.funFact},
       ${input.gender}, ${input.seed}, ${ipHash})
    on conflict (browser_hash) do nothing
    returning id, name, relation, fun_fact, gender, seed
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
  const rows = await sql`
    update visitor_chibis
    set name = ${input.name},
        relation = ${input.relation},
        fun_fact = ${input.funFact},
        gender = ${input.gender},
        updated_at = now()
    where browser_hash = ${browserHash}
    returning id, name, relation, fun_fact, gender, seed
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
