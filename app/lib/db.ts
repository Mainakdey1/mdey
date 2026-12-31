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
import type {
  VisitRange,
  VisitStats,
  VisitTotals,
} from "./tracking";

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

/** The owner stays online for this long after their latest admin heartbeat. */
export const OWNER_PRESENCE_ACTIVE_SECONDS = 90;

export type OwnerPresenceStatus = "auto" | "online" | "offline";

export interface OwnerPresenceState {
  status: OwnerPresenceStatus;
  online: boolean;
  lastSeenAt: string | null;
  statusUntil: string | null;
}

export interface PresenceCounts {
  /** Visitors active in the last PRESENCE_ACTIVE_SECONDS (incl. this one). */
  online: number;
  /** Unique browsers that have ever been counted (durable ledger). */
  totalVisitors: number;
  /** Whether the site owner is online, or null when the database is down. */
  ownerOnline?: boolean | null;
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
  if (!sql) return { online: 0, totalVisitors: 0, ownerOnline: null };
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
      ) as total_visitors,
      coalesce(
        (
          select case
            when op.status = 'offline' then false
            when op.status = 'online'
                 and (op.status_until is null or op.status_until > now()) then true
            else op.last_seen_at is not null
                 and op.last_seen_at > now() - make_interval(secs => ${OWNER_PRESENCE_ACTIVE_SECONDS})
          end
          from owner_presence op
          where op.id = 'owner'
        ),
        false
      ) as owner_online
  `;
  const row = (rows[0] ?? {}) as {
    online?: number;
    total_visitors?: number;
    owner_online?: boolean;
  };
  return {
    online: Number(row.online ?? 0),
    totalVisitors: Number(row.total_visitors ?? 0),
    ownerOnline: Boolean(row.owner_online),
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
  if (!sql) return { online: 0, totalVisitors: 0, ownerOnline: null };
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
      (select count(*)::int from site_visitors) as total_visitors,
      coalesce(
        (
          select case
            when op.status = 'offline' then false
            when op.status = 'online'
                 and (op.status_until is null or op.status_until > now()) then true
            else op.last_seen_at is not null
                 and op.last_seen_at > now() - make_interval(secs => ${OWNER_PRESENCE_ACTIVE_SECONDS})
          end
          from owner_presence op
          where op.id = 'owner'
        ),
        false
      ) as owner_online
  `;
  const row = (rows[0] ?? {}) as {
    online?: number;
    total_visitors?: number;
    owner_online?: boolean;
  };
  return {
    online: Number(row.online ?? 0),
    totalVisitors: Number(row.total_visitors ?? 0),
    ownerOnline: Boolean(row.owner_online),
  };
}

/* ----------------------------- owner presence ----------------------------- */

interface OwnerPresenceRow {
  status?: unknown;
  last_seen_at?: unknown;
  status_until?: unknown;
  online?: unknown;
}

function toIsoString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function mapOwnerPresenceRow(row: OwnerPresenceRow): OwnerPresenceState {
  const status: OwnerPresenceStatus =
    row.status === "online" || row.status === "offline" ? row.status : "auto";
  return {
    status,
    online: Boolean(row.online),
    lastSeenAt: toIsoString(row.last_seen_at),
    statusUntil: status === "online" ? toIsoString(row.status_until) : null,
  };
}

const OWNER_PRESENCE_OFFLINE: OwnerPresenceState = {
  status: "auto",
  online: false,
  lastSeenAt: null,
  statusUntil: null,
};

/**
 * Record an admin heartbeat. This only moves last_seen_at; it never changes
 * status, so a manual "Appear offline" or "Online" override survives beats.
 */
export async function touchOwnerPresence(): Promise<OwnerPresenceState> {
  const sql = getSql();
  if (!sql) return OWNER_PRESENCE_OFFLINE;
  const rows = await sql`
    with upserted as (
      insert into owner_presence (id, last_seen_at, updated_at)
      values ('owner', now(), now())
      on conflict (id) do update
        set last_seen_at = excluded.last_seen_at,
            updated_at = now()
      returning status, last_seen_at, status_until
    )
    select
      case
        when status = 'online' and status_until is not null and status_until <= now()
          then 'auto'
        else status
      end as status,
      last_seen_at,
      status_until,
      case
        when status = 'offline' then false
        when status = 'online'
             and (status_until is null or status_until > now()) then true
        else last_seen_at > now() - make_interval(secs => ${OWNER_PRESENCE_ACTIVE_SECONDS})
      end as online
    from upserted
  `;
  const row = rows[0] as OwnerPresenceRow | undefined;
  return row ? mapOwnerPresenceRow(row) : OWNER_PRESENCE_OFFLINE;
}

/**
 * Set the manual override. `ttlMinutes` only applies to status "online":
 * null means stay online until changed, a number expires after that many
 * minutes. "auto" and "offline" always clear status_until.
 */
export async function setOwnerPresence(
  status: OwnerPresenceStatus,
  ttlMinutes: number | null,
): Promise<OwnerPresenceState> {
  const sql = getSql();
  if (!sql) return OWNER_PRESENCE_OFFLINE;
  const until =
    status === "online" && ttlMinutes !== null
      ? new Date(Date.now() + ttlMinutes * 60_000).toISOString()
      : null;
  const rows = await sql`
    with upserted as (
      insert into owner_presence (id, status, status_until, updated_at)
      values ('owner', ${status}, ${until}::timestamptz, now())
      on conflict (id) do update
        set status = excluded.status,
            status_until = excluded.status_until,
            updated_at = now()
      returning status, last_seen_at, status_until
    )
    select
      case
        when status = 'online' and status_until is not null and status_until <= now()
          then 'auto'
        else status
      end as status,
      last_seen_at,
      status_until,
      case
        when status = 'offline' then false
        when status = 'online'
             and (status_until is null or status_until > now()) then true
        else last_seen_at is not null
             and last_seen_at > now() - make_interval(secs => ${OWNER_PRESENCE_ACTIVE_SECONDS})
      end as online
    from upserted
  `;
  const row = rows[0] as OwnerPresenceRow | undefined;
  return row ? mapOwnerPresenceRow(row) : OWNER_PRESENCE_OFFLINE;
}

/** Current owner status; a missing row means offline in auto mode. */
export async function getOwnerPresence(): Promise<OwnerPresenceState> {
  const sql = getSql();
  if (!sql) return OWNER_PRESENCE_OFFLINE;
  const rows = await sql`
    select
      case
        when status = 'online' and status_until is not null and status_until <= now()
          then 'auto'
        else status
      end as status,
      last_seen_at,
      status_until,
      case
        when status = 'offline' then false
        when status = 'online'
             and (status_until is null or status_until > now()) then true
        else last_seen_at is not null
             and last_seen_at > now() - make_interval(secs => ${OWNER_PRESENCE_ACTIVE_SECONDS})
      end as online
    from owner_presence
    where id = 'owner'
  `;
  const row = rows[0] as OwnerPresenceRow | undefined;
  return row ? mapOwnerPresenceRow(row) : OWNER_PRESENCE_OFFLINE;
}

/* ------------------------------ site visits ------------------------------- */

export interface SiteVisitInput {
  visitorHash: string;
  sessionHash: string;
  path: string;
  referrerHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  country: string | null;
  device: string | null;
  browser: string | null;
  os: string | null;
}

/**
 * Record one page view and refresh the per-browser summary on the visitor
 * ledger in a single round trip. `visits` only advances on the first page view
 * of a session for that browser; `pageviews` advances every time.
 */
export async function insertSiteVisit(
  input: SiteVisitInput,
): Promise<string | null> {
  const sql = getSql();
  if (!sql) return null;
  const rows = await sql`
    with prior as (
      select exists (
        select 1 from site_visits
        where visitor_hash = ${input.visitorHash}
          and session_hash = ${input.sessionHash}
      ) as session_seen
    ),
    visit as (
      insert into site_visits (
        visitor_hash, session_hash, path, referrer_host,
        utm_source, utm_medium, utm_campaign,
        country, device, browser, os
      )
      values (
        ${input.visitorHash}, ${input.sessionHash}, ${input.path},
        ${input.referrerHost},
        ${input.utmSource}, ${input.utmMedium}, ${input.utmCampaign},
        ${input.country}, ${input.device}, ${input.browser}, ${input.os}
      )
      returning id
    ),
    summary as (
      insert into site_visitors (
        visitor_hash, first_seen_at, last_seen_at, visits, pageviews,
        first_path, last_path, country, device, browser, os,
        first_referrer_host
      )
      values (
        ${input.visitorHash}, now(), now(), 1, 1,
        ${input.path}, ${input.path}, ${input.country},
        ${input.device}, ${input.browser}, ${input.os},
        ${input.referrerHost}
      )
      on conflict (visitor_hash) do update set
        last_seen_at = now(),
        visits = site_visitors.visits
          + case when (select session_seen from prior) then 0 else 1 end,
        pageviews = site_visitors.pageviews + 1,
        first_path = coalesce(site_visitors.first_path, excluded.first_path),
        last_path = excluded.last_path,
        country = coalesce(excluded.country, site_visitors.country),
        device = coalesce(excluded.device, site_visitors.device),
        browser = coalesce(excluded.browser, site_visitors.browser),
        os = coalesce(excluded.os, site_visitors.os),
        first_referrer_host = coalesce(
          site_visitors.first_referrer_host,
          excluded.first_referrer_host
        )
      returning 1
    )
    select id::text as id from visit
  `;
  const row = (rows[0] ?? {}) as { id?: string };
  return row.id ?? null;
}

/** Extend the visible dwell time of a visit; later beacons can only add. */
export async function updateSiteVisitDwell(
  visitId: string,
  visitorHash: string,
  dwellMs: number,
): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  const rows = await sql`
    update site_visits
    set dwell_ms = greatest(coalesce(dwell_ms, 0), ${dwellMs})
    where id = ${visitId}::bigint
      and visitor_hash = ${visitorHash}
    returning id
  `;
  return rows.length > 0;
}

/** Drop page-view rows older than the 12-month retention window. */
export async function pruneOldSiteVisits(): Promise<number> {
  const sql = getSql();
  if (!sql) return 0;
  const rows = await sql`
    delete from site_visits
    where created_at < now() - interval '365 days'
    returning 1
  `;
  return rows.length;
}

function visitSince(range: VisitRange): string | null {
  if (range === "all") return null;
  const days = range === "24h" ? 1 : range === "7d" ? 7 : 30;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function isoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

/** Aggregated visitor analytics for the admin Visitors tab. */
export async function getVisitStats(range: VisitRange): Promise<VisitStats> {
  const sql = getSql();
  if (!sql) throw new Error("Database is not configured.");
  const since = visitSince(range);

  const [
    totalsRows,
    todayRows,
    ledgerRows,
    onlineRows,
    pageRows,
    referrerRows,
    countryRows,
    recentRows,
  ] = await Promise.all([
    sql`
      select
        count(*)::int as pageviews,
        count(distinct visitor_hash)::int as visitors,
        count(distinct (visitor_hash, session_hash))::int as visits,
        round(avg(dwell_ms))::int as avg_dwell_ms
      from site_visits
      where (${since}::timestamptz is null or created_at >= ${since}::timestamptz)
    `,
    sql`
      select
        count(*)::int as pageviews,
        count(distinct visitor_hash)::int as visitors
      from site_visits
      where (created_at at time zone 'Asia/Kolkata')::date
        = (now() at time zone 'Asia/Kolkata')::date
    `,
    sql`select count(*)::int as unique_browsers from site_visitors`,
    sql`
      select count(*)::int as online
      from site_presence
      where last_seen_at > now() - make_interval(secs => ${PRESENCE_ACTIVE_SECONDS})
    `,
    sql`
      select
        path,
        count(*)::int as pageviews,
        count(distinct visitor_hash)::int as visitors
      from site_visits
      where (${since}::timestamptz is null or created_at >= ${since}::timestamptz)
      group by path
      order by pageviews desc, path asc
      limit 8
    `,
    sql`
      select
        referrer_host,
        count(*)::int as pageviews,
        count(distinct visitor_hash)::int as visitors
      from site_visits
      where (${since}::timestamptz is null or created_at >= ${since}::timestamptz)
      group by referrer_host
      order by pageviews desc, referrer_host asc nulls last
      limit 8
    `,
    sql`
      select
        country,
        count(distinct visitor_hash)::int as visitors,
        count(*)::int as pageviews
      from site_visits
      where (${since}::timestamptz is null or created_at >= ${since}::timestamptz)
      group by country
      order by visitors desc, pageviews desc
      limit 8
    `,
    sql`
      select
        id::text as id, created_at, visitor_hash, session_hash, path,
        referrer_host, country, device, browser, os, dwell_ms
      from site_visits
      where (${since}::timestamptz is null or created_at >= ${since}::timestamptz)
      order by created_at desc, id desc
      limit 50
    `,
  ]);

  const totalsRow = (totalsRows[0] ?? {}) as {
    pageviews?: number;
    visitors?: number;
    visits?: number;
    avg_dwell_ms?: number | null;
  };
  const totals: VisitTotals = {
    pageviews: Number(totalsRow.pageviews ?? 0),
    visitors: Number(totalsRow.visitors ?? 0),
    visits: Number(totalsRow.visits ?? 0),
    avgDwellMs:
      totalsRow.avg_dwell_ms === null || totalsRow.avg_dwell_ms === undefined
        ? null
        : Number(totalsRow.avg_dwell_ms),
  };
  const todayRow = (todayRows[0] ?? {}) as {
    pageviews?: number;
    visitors?: number;
  };
  const ledgerRow = (ledgerRows[0] ?? {}) as { unique_browsers?: number };
  const onlineRow = (onlineRows[0] ?? {}) as { online?: number };

  return {
    range,
    totals,
    today: {
      pageviews: Number(todayRow.pageviews ?? 0),
      visitors: Number(todayRow.visitors ?? 0),
    },
    ledger: {
      uniqueBrowsers: Number(ledgerRow.unique_browsers ?? 0),
      online: Number(onlineRow.online ?? 0),
    },
    topPages: (pageRows as Array<Record<string, unknown>>).map((row) => ({
      path: String(row.path ?? "/"),
      pageviews: Number(row.pageviews ?? 0),
      visitors: Number(row.visitors ?? 0),
    })),
    topReferrers: (referrerRows as Array<Record<string, unknown>>).map(
      (row) => ({
        referrerHost:
          row.referrer_host === null || row.referrer_host === undefined
            ? null
            : String(row.referrer_host),
        pageviews: Number(row.pageviews ?? 0),
        visitors: Number(row.visitors ?? 0),
      }),
    ),
    topCountries: (countryRows as Array<Record<string, unknown>>).map(
      (row) => ({
        country:
          row.country === null || row.country === undefined
            ? null
            : String(row.country),
        visitors: Number(row.visitors ?? 0),
        pageviews: Number(row.pageviews ?? 0),
      }),
    ),
    recent: (recentRows as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id ?? ""),
      createdAt: isoString(row.created_at),
      visitor: String(row.visitor_hash ?? "").slice(0, 8),
      session: String(row.session_hash ?? "").slice(0, 8),
      path: String(row.path ?? "/"),
      referrerHost:
        row.referrer_host === null || row.referrer_host === undefined
          ? null
          : String(row.referrer_host),
      country:
        row.country === null || row.country === undefined
          ? null
          : String(row.country),
      device: row.device === null || row.device === undefined ? null : String(row.device),
      browser: row.browser === null || row.browser === undefined ? null : String(row.browser),
      os: row.os === null || row.os === undefined ? null : String(row.os),
      dwellMs:
        row.dwell_ms === null || row.dwell_ms === undefined
          ? null
          : Number(row.dwell_ms),
    })),
  };
}
