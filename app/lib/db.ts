// Server-side Neon access for visitor chibis. Only import this from route
// handlers or other server code, never from client components.

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Relation } from "./people";
import type { Gender } from "./room/look";
import { WORKING_TILE_IDS, type WorkingTileId } from "./working";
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

/* ------------------------------ LeetCode cache ---------------------------- */

export interface LeetCodeCacheRow {
  /** Stored `{ "YYYY-MM-DD": count }` map, or null before the first fetch. */
  counts: unknown;
  /** Epoch ms of the last successful fetch, or null. */
  fetchedAtMs: number | null;
  /** Epoch ms before which no instance may call LeetCode. */
  nextAttemptAtMs: number;
  failures: number;
  lastError: string | null;
}

interface LeetCodeCacheQueryRow {
  counts: unknown;
  fetched_at_ms: number | null;
  next_attempt_at_ms: number;
  failures: number;
  last_error: string | null;
}

export interface LeetCodeCacheClaim {
  /** True only for the caller that won the refresh lease. */
  claimed: boolean;
  /** The claimed row, or the existing row when another caller holds the lease. */
  row: LeetCodeCacheRow | null;
}

interface LeetCodeCacheClaimQueryRow extends LeetCodeCacheQueryRow {
  claimed: boolean;
}

function toLeetCodeCacheRow(row: LeetCodeCacheQueryRow): LeetCodeCacheRow {
  return {
    counts: row.counts,
    fetchedAtMs:
      row.fetched_at_ms === null ? null : Number(row.fetched_at_ms),
    nextAttemptAtMs: Number(row.next_attempt_at_ms),
    failures: Number(row.failures) || 0,
    lastError: row.last_error,
  };
}

const LEETCODE_CACHE_COLUMNS = `
  counts, failures, last_error,
  (extract(epoch from fetched_at) * 1000)::float8 as fetched_at_ms,
  (extract(epoch from next_attempt_at) * 1000)::float8 as next_attempt_at_ms
`;

/** Latest stored LeetCode counts + refresh schedule for `username`. */
export async function readLeetCodeCacheRow(
  username: string,
): Promise<LeetCodeCacheRow | null> {
  const sql = getSql();
  if (!sql) return null;
  const rows = await sql.query(
    `select ${LEETCODE_CACHE_COLUMNS}
     from leetcode_activity_cache
     where username = $1
     limit 1`,
    [username],
  );
  const row = rows[0] as LeetCodeCacheQueryRow | undefined;
  return row ? toLeetCodeCacheRow(row) : null;
}

/**
 * Atomically claim the next LeetCode refresh and return the stored row in the
 * same round trip. The statement inserts the row on first use, or extends the
 * lease only when the previous one has elapsed. When it cannot claim, it also
 * returns the existing row (if any) so a cold instance can serve the shared
 * snapshot without a second query. `row` is null only if the lease is held and
 * the row is not yet visible (a concurrent first insert); callers then re-read.
 */
export async function claimLeetCodeRefresh(
  username: string,
  leaseMs: number,
): Promise<LeetCodeCacheClaim | null> {
  const sql = getSql();
  if (!sql) return null;
  const leaseSeconds = leaseMs / 1000;
  const rows = await sql`
    with claim as (
      insert into leetcode_activity_cache (username, next_attempt_at)
      values (${username}, now() + make_interval(secs => ${leaseSeconds}))
      on conflict (username) do update
        set next_attempt_at =
          now() + make_interval(secs => ${leaseSeconds})
        where leetcode_activity_cache.next_attempt_at <= now()
      returning username, counts, failures, last_error, fetched_at,
        next_attempt_at
    )
    select true as claimed, counts, failures, last_error,
      (extract(epoch from fetched_at) * 1000)::float8 as fetched_at_ms,
      (extract(epoch from next_attempt_at) * 1000)::float8
        as next_attempt_at_ms
    from claim
    union all
    select false as claimed, counts, failures, last_error,
      (extract(epoch from fetched_at) * 1000)::float8 as fetched_at_ms,
      (extract(epoch from next_attempt_at) * 1000)::float8
        as next_attempt_at_ms
    from leetcode_activity_cache
    where username = ${username}
      and not exists (select 1 from claim)
    limit 1
  `;
  const row = rows[0] as LeetCodeCacheClaimQueryRow | undefined;
  if (!row) return { claimed: false, row: null };
  return {
    claimed: Boolean(row.claimed),
    row: toLeetCodeCacheRow(row),
  };
}

/** Persist a successful fetch and schedule the next refresh window. */
export async function saveLeetCodeCacheSuccess(
  username: string,
  countsJson: string,
  nextDelayMs: number,
): Promise<LeetCodeCacheRow | null> {
  const sql = getSql();
  if (!sql) return null;
  const nextSeconds = nextDelayMs / 1000;
  const rows = await sql`
    insert into leetcode_activity_cache
      (username, counts, fetched_at, next_attempt_at, failures, last_error)
    values
      (${username}, ${countsJson}::jsonb, now(),
       now() + make_interval(secs => ${nextSeconds}), 0, null)
    on conflict (username) do update
      set counts = excluded.counts,
          fetched_at = excluded.fetched_at,
          next_attempt_at = excluded.next_attempt_at,
          failures = 0,
          last_error = null
    returning counts, failures, last_error,
      (extract(epoch from fetched_at) * 1000)::float8 as fetched_at_ms,
      (extract(epoch from next_attempt_at) * 1000)::float8 as next_attempt_at_ms
  `;
  const row = rows[0] as LeetCodeCacheQueryRow | undefined;
  return row ? toLeetCodeCacheRow(row) : null;
}

/**
 * Record a failed refresh: bump the consecutive failure count and push the
 * next attempt out by the backoff delay. Stored counts are left untouched.
 */
export async function saveLeetCodeCacheFailure(
  username: string,
  errorMessage: string,
  retryDelayMs: number,
): Promise<LeetCodeCacheRow | null> {
  const sql = getSql();
  if (!sql) return null;
  const retrySeconds = retryDelayMs / 1000;
  const rows = await sql`
    update leetcode_activity_cache
    set failures = failures + 1,
        last_error = ${errorMessage},
        next_attempt_at = now() + make_interval(secs => ${retrySeconds})
    where username = ${username}
    returning counts, failures, last_error,
      (extract(epoch from fetched_at) * 1000)::float8 as fetched_at_ms,
      (extract(epoch from next_attempt_at) * 1000)::float8 as next_attempt_at_ms
  `;
  const row = rows[0] as LeetCodeCacheQueryRow | undefined;
  return row ? toLeetCodeCacheRow(row) : null;
}

/* --------------------------- Working check-ins --------------------------- */

/** All marked check-in days up to `throughDate`, grouped by tile. */
export async function listWorkingCheckinDays(
  throughDate: string,
): Promise<Record<WorkingTileId, string[]>> {
  const sql = getSql();
  const days = Object.fromEntries(
    WORKING_TILE_IDS.map((tile) => [tile, [] as string[]]),
  ) as Record<WorkingTileId, string[]>;
  if (!sql) return days;
  const rows = await sql`
    select tile, to_char(day, 'YYYY-MM-DD') as day
    from working_checkins
    where day <= ${throughDate}::date
    order by day asc
  `;
  for (const row of rows as unknown as Array<{ tile: string; day: string }>) {
    if (row.tile === "rag-architectures" || row.tile === "system-design") {
      days[row.tile].push(row.day);
    }
  }
  return days;
}

/** Marked check-in days for one tile up to `throughDate`. */
export async function listWorkingCheckinDaysForTile(
  tile: WorkingTileId,
  throughDate: string,
): Promise<string[]> {
  const sql = getSql();
  if (!sql) return [];
  const rows = await sql`
    select to_char(day, 'YYYY-MM-DD') as day
    from working_checkins
    where tile = ${tile}
      and day <= ${throughDate}::date
    order by day asc
  `;
  return (rows as unknown as Array<{ day: string }>).map((row) => row.day);
}

/** Idempotently mark a day done for a tile, attributed to an admin. */
export async function addWorkingCheckin(
  tile: WorkingTileId,
  day: string,
  markedBy: string,
): Promise<void> {
  const sql = getSql();
  if (!sql) throw new Error("Database is not configured.");
  await sql`
    insert into working_checkins (tile, day, marked_by, updated_at)
    values (${tile}, ${day}::date, ${markedBy}::uuid, now())
    on conflict (tile, day) do update
      set marked_by = excluded.marked_by,
          updated_at = now()
  `;
}

/** Idempotently clear the done mark for a day. */
export async function removeWorkingCheckin(
  tile: WorkingTileId,
  day: string,
): Promise<void> {
  const sql = getSql();
  if (!sql) throw new Error("Database is not configured.");
  await sql`
    delete from working_checkins
    where tile = ${tile}
      and day = ${day}::date
  `;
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

/* ----------------------------- live presence ------------------------------ */

/** A visitor counts as "online" if seen within this many seconds. */
export const PRESENCE_ACTIVE_SECONDS = 45;

export interface PresenceCounts {
  /** Visitors active in the last PRESENCE_ACTIVE_SECONDS (incl. this one). */
  online: number;
  /** Unique browsers that have ever been counted (durable ledger). */
  totalVisitors: number;
}

/**
 * Record a heartbeat, add the browser to the all-time visitors ledger if this
 * is its first ever beat, and return both counts in one round-trip.
 *
 * - `added` returns a row only when the visitor is new; the snapshot count of
 *   site_visitors doesn't include that in-flight insert, so it's added back.
 * - `touched` upserts presence; the current visitor is unioned into the
 *   active count because the counting SELECT reads the pre-upsert snapshot.
 * - `pruned` drops presence rows older than a day (the visitors ledger is
 *   never pruned).
 */
export async function touchPresence(
  visitorHash: string,
): Promise<PresenceCounts> {
  const sql = getSql();
  if (!sql) return { online: 0, totalVisitors: 0 };
  const rows = await sql`
    with added as (
      insert into site_visitors (visitor_hash, first_seen_at)
      values (${visitorHash}, now())
      on conflict (visitor_hash) do nothing
      returning 1
    ),
    touched as (
      insert into site_presence (visitor_hash, first_seen_at, last_seen_at)
      values (${visitorHash}, now(), now())
      on conflict (visitor_hash) do update
        set last_seen_at = excluded.last_seen_at
      returning visitor_hash
    ),
    pruned as (
      delete from site_presence
      where last_seen_at < now() - interval '1 day'
      returning 1
    )
    select
      (
        select count(*)::int
        from (
          select visitor_hash
          from site_presence
          where last_seen_at > now() - make_interval(secs => ${PRESENCE_ACTIVE_SECONDS})
          union
          select visitor_hash from touched
        ) active
      ) as online,
      (
        (select count(*)::int from site_visitors)
        + (select count(*)::int from added)
      ) as total_visitors
  `;
  const row = (rows[0] ?? {}) as { online?: number; total_visitors?: number };
  return {
    online: Number(row.online ?? 0),
    totalVisitors: Number(row.total_visitors ?? 0),
  };
}

/**
 * Remove a visitor from the live presence table immediately (tab hidden /
 * closed / left the public site) and return the remaining online count plus
 * the all-time visitor total. The leaver stays in the visitors ledger.
 */
export async function leavePresence(
  visitorHash: string,
): Promise<PresenceCounts> {
  const sql = getSql();
  if (!sql) return { online: 0, totalVisitors: 0 };
  const rows = await sql`
    with gone as (
      delete from site_presence
      where visitor_hash = ${visitorHash}
      returning 1
    )
    select
      (
        select count(*)::int
        from site_presence
        where last_seen_at > now() - make_interval(secs => ${PRESENCE_ACTIVE_SECONDS})
          and visitor_hash <> ${visitorHash}
      ) as online,
      (select count(*)::int from site_visitors) as total_visitors
  `;
  const row = (rows[0] ?? {}) as { online?: number; total_visitors?: number };
  return {
    online: Number(row.online ?? 0),
    totalVisitors: Number(row.total_visitors ?? 0),
  };
}
