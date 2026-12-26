// Server-side LeetCode submission calendar fetcher for the Working tab.
// Uses LeetCode's undocumented public GraphQL endpoint. Raw daily counts are
// cached in memory and, when Neon is configured, in a shared table guarded by
// a refresh lease: only one server instance may call LeetCode per refresh
// window, failures back off exponentially, and the last good counts are served
// for up to a week. Day buckets match LeetCode's own UTC calendar days.

import {
  claimLeetCodeRefresh,
  hasDatabase,
  readLeetCodeCacheRow,
  saveLeetCodeCacheFailure,
  saveLeetCodeCacheSuccess,
  type LeetCodeCacheClaim,
  type LeetCodeCacheRow,
} from "./db";
import { buildMonthConsistency, utcToday } from "./consistency";
import type { LeetCodeActivityResponse } from "./working";

const LEETCODE_USERNAME = process.env.LEETCODE_USERNAME?.trim() || "magic_ron";
const LEETCODE_CACHE_KEY = LEETCODE_USERNAME.toLowerCase();
const LEETCODE_GRAPHQL_URL = "https://leetcode.com/graphql";

/** Configured freshness window, clamped so the endpoint stays LeetCode-friendly. */
function configuredCacheSeconds(): number {
  const seconds = Number(process.env.LEETCODE_CACHE_SECONDS);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(24 * 60 * 60, Math.max(5 * 60, Math.floor(seconds)));
  }
  return 15 * 60;
}

/** How long successfully fetched counts stay fresh (default 15 minutes). */
export const LEETCODE_CACHE_SECONDS = configuredCacheSeconds();
const CACHE_TTL_MS = LEETCODE_CACHE_SECONDS * 1000;
/** Last good counts stay servable for up to a week while refreshes fail. */
const STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
/** How long one instance may hold the shared refresh lease. */
const REFRESH_LEASE_MS = 30_000;
/** Consecutive failure backoffs: 15m, 30m, 1h, 3h, then 6h cap. */
const FAILURE_BACKOFF_MS = [15, 30, 60, 180, 360].map(
  (minutes) => minutes * 60_000,
);
/** Honor Retry-After up to one day even though local backoff caps at 6 hours. */
const MAX_BACKOFF_MS = 24 * 60 * 60 * 1000;

const CALENDAR_QUERY = `
  query userProfileCalendar($username: String!, $year: Int) {
    matchedUser(username: $username) {
      username
      userCalendar(year: $year) {
        activeYears
        streak
        totalActiveDays
        submissionCalendar
      }
    }
  }
`;

interface CalendarQueryResponse {
  data?: {
    matchedUser?: {
      username?: string;
      userCalendar?: {
        submissionCalendar?: string;
      } | null;
    } | null;
  };
  errors?: { message?: string }[];
}

/** Daily submission totals keyed by `YYYY-MM-DD` (UTC calendar days). */
type DailyCounts = Record<string, number>;

interface Snapshot {
  counts: DailyCounts;
  /** Epoch ms of the last successful fetch, or null before any fetch worked. */
  fetchedAt: number | null;
  /** Epoch ms before which this snapshot is fresh / no retry should happen. */
  nextAttemptAt: number;
  failures: number;
  lastError: string | null;
}

interface RefreshResult {
  ok: boolean;
  snapshot: Snapshot;
  error?: unknown;
}

class LeetCodeFetchError extends Error {
  retryAfterMs: number | null;

  constructor(message: string, retryAfterMs: number | null = null) {
    super(message);
    this.name = "LeetCodeFetchError";
    this.retryAfterMs = retryAfterMs;
  }
}

/** Per-process view of the shared cache; populated from Neon when available. */
let memorySnapshot: Snapshot | null = null;
let inflightRefresh: Promise<RefreshResult> | null = null;

function normalizeCounts(value: unknown): DailyCounts {
  let parsed: unknown = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return {};
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  const counts: DailyCounts = {};
  for (const [key, raw] of Object.entries(parsed)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const count = Number(raw);
    if (Number.isFinite(count) && count > 0) counts[key] = count;
  }
  return counts;
}

function snapshotFromRow(row: LeetCodeCacheRow): Snapshot {
  return {
    counts: normalizeCounts(row.counts),
    fetchedAt: row.fetchedAtMs,
    nextAttemptAt: row.nextAttemptAtMs,
    failures: row.failures,
    lastError: row.lastError,
  };
}

function hasUsableData(
  snapshot: Snapshot | null,
  now: number,
): snapshot is Snapshot {
  return (
    snapshot !== null &&
    snapshot.fetchedAt !== null &&
    now - snapshot.fetchedAt <= STALE_TTL_MS
  );
}

function successDelayMs(): number {
  // Small upward jitter keeps instances from refreshing in lockstep.
  return Math.round(CACHE_TTL_MS * (1 + Math.random() * 0.1));
}

function failureDelayMs(
  failures: number,
  retryAfterMs: number | null,
): number {
  const step = Math.min(
    Math.max(failures - 1, 0),
    FAILURE_BACKOFF_MS.length - 1,
  );
  const base = Math.max(
    FAILURE_BACKOFF_MS[step] ?? FAILURE_BACKOFF_MS[0]!,
    retryAfterMs ?? 0,
  );
  const jittered = base * (1 + Math.random() * 0.1);
  return Math.min(Math.round(jittered), MAX_BACKOFF_MS);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const at = Date.parse(trimmed);
  if (Number.isFinite(at)) return Math.max(0, at - Date.now());
  return null;
}

function parseSubmissionCounts(raw: string | undefined): DailyCounts {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const totals = new Map<string, number>();
    for (const [timestamp, value] of Object.entries(parsed)) {
      const seconds = Number(timestamp);
      const count = Number(value);
      if (
        !Number.isFinite(seconds) ||
        !Number.isFinite(count) ||
        count <= 0
      ) {
        continue;
      }
      // LeetCode timestamps are UTC midnight buckets for each active day.
      const dateKey = new Date(seconds * 1000).toISOString().slice(0, 10);
      totals.set(dateKey, (totals.get(dateKey) ?? 0) + count);
    }
    return Object.fromEntries(
      [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)),
    );
  } catch {
    return {};
  }
}

async function fetchLeetCodeCounts(): Promise<DailyCounts> {
  const year = new Date().getUTCFullYear();
  const response = await fetch(LEETCODE_GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Referer: "https://leetcode.com/",
      "User-Agent": "mdey-portfolio-leetcode-activity/1.0",
    },
    body: JSON.stringify({
      query: CALENDAR_QUERY,
      variables: { username: LEETCODE_USERNAME, year },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new LeetCodeFetchError(
      `LeetCode GraphQL responded with ${response.status}`,
      parseRetryAfter(response.headers.get("retry-after")),
    );
  }

  const payload = (await response.json()) as CalendarQueryResponse;
  if (payload.errors?.length) {
    throw new Error(payload.errors[0]?.message || "LeetCode GraphQL error");
  }
  const matchedUser = payload.data?.matchedUser;
  if (!matchedUser?.userCalendar) {
    throw new Error("LeetCode user or calendar not found");
  }

  return parseSubmissionCounts(matchedUser.userCalendar.submissionCalendar);
}

/** Poll the shared row briefly while another instance finishes a first fetch. */
async function waitForStoredSnapshot(
  attempts = 5,
  intervalMs = 400,
): Promise<Snapshot | null> {
  if (!hasDatabase()) return null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    try {
      const row = await readLeetCodeCacheRow(LEETCODE_CACHE_KEY);
      if (row) {
        const snapshot = snapshotFromRow(row);
        if (snapshot.fetchedAt !== null) {
          memorySnapshot = snapshot;
          return snapshot;
        }
      }
    } catch (error) {
      console.error("LeetCode cache poll failed:", error);
      return null;
    }
  }
  return null;
}

/**
 * Call LeetCode exactly once, persisting the outcome (success schedule or
 * failure backoff) to Neon when available. Never rejects; callers inspect the
 * result. `previous` supplies the stored failure count and stale counts.
 */
async function performRefresh(previous: Snapshot | null): Promise<RefreshResult> {
  try {
    const counts = await fetchLeetCodeCounts();
    const nextDelay = successDelayMs();
    const now = Date.now();
    let snapshot: Snapshot = {
      counts,
      fetchedAt: now,
      nextAttemptAt: now + nextDelay,
      failures: 0,
      lastError: null,
    };

    if (hasDatabase()) {
      try {
        const saved = await saveLeetCodeCacheSuccess(
          LEETCODE_CACHE_KEY,
          JSON.stringify(counts),
          nextDelay,
        );
        if (saved) {
          snapshot = {
            counts,
            fetchedAt: saved.fetchedAtMs ?? now,
            nextAttemptAt: saved.nextAttemptAtMs,
            failures: 0,
            lastError: null,
          };
        }
      } catch (error) {
        console.error("LeetCode cache write failed:", error);
      }
    }

    memorySnapshot = snapshot;
    return { ok: true, snapshot };
  } catch (error) {
    const message = errorMessage(error);
    const failures = (previous?.failures ?? 0) + 1;
    const delay = failureDelayMs(
      failures,
      error instanceof LeetCodeFetchError ? error.retryAfterMs : null,
    );
    const now = Date.now();
    let nextAttemptAt = now + delay;
    let recordedFailures = failures;

    if (hasDatabase()) {
      try {
        const saved = await saveLeetCodeCacheFailure(
          LEETCODE_CACHE_KEY,
          message.slice(0, 300),
          delay,
        );
        if (saved) {
          recordedFailures = saved.failures;
          nextAttemptAt = saved.nextAttemptAtMs;
        }
      } catch (dbError) {
        console.error("LeetCode cache failure write failed:", dbError);
      }
    }

    const snapshot: Snapshot = {
      counts: previous?.counts ?? {},
      fetchedAt: previous?.fetchedAt ?? null,
      nextAttemptAt,
      failures: recordedFailures,
      lastError: message,
    };
    memorySnapshot = snapshot;
    console.error("LeetCode activity refresh failed:", error);
    return { ok: false, snapshot, error };
  }
}

function toResponse(
  snapshot: Snapshot,
  freshlyFetched: boolean,
): LeetCodeActivityResponse {
  const today = utcToday();
  const activity = buildMonthConsistency({
    year: today.year,
    monthIndex: today.monthIndex,
    today,
    counts: new Map(Object.entries(snapshot.counts)),
  });
  const fetchedAt = snapshot.fetchedAt ?? Date.now();
  const age = Date.now() - fetchedAt;
  const stale = age > CACHE_TTL_MS || snapshot.failures > 0;
  return {
    activity,
    username: LEETCODE_USERNAME,
    profileUrl: `https://leetcode.com/u/${encodeURIComponent(LEETCODE_USERNAME)}/`,
    fetchedAt: new Date(fetchedAt).toISOString(),
    stale,
    cacheStatus: freshlyFetched ? "miss" : stale ? "stale" : "hit",
    cacheSeconds: LEETCODE_CACHE_SECONDS,
  };
}

/**
 * Public cached LeetCode monthly submission activity. Fresh counts are served
 * straight from memory or Neon; when the window has elapsed a single lease
 * owner refreshes while everyone else keeps serving the previous counts.
 */
export async function getLeetCodeActivity(): Promise<LeetCodeActivityResponse> {
  const now = Date.now();
  let snapshot = memorySnapshot;
  const usable = hasUsableData(snapshot, now);

  if (snapshot && usable && now < snapshot.nextAttemptAt) {
    return toResponse(snapshot, false);
  }

  // Backoff is active and there is no servable data yet.
  if (snapshot && !usable && now < snapshot.nextAttemptAt) {
    throw new Error(
      snapshot.lastError ?? "LeetCode activity is unavailable right now.",
    );
  }

  // A refresh in this process is already running; share its outcome.
  if (inflightRefresh) {
    if (hasUsableData(snapshot, now)) return toResponse(snapshot, false);
    const result = await inflightRefresh;
    if (hasUsableData(result.snapshot, Date.now())) {
      return toResponse(result.snapshot, result.ok);
    }
    throw result.error instanceof Error
      ? result.error
      : new Error("LeetCode activity is unavailable right now.");
  }

  if (hasDatabase()) {
    let claim: LeetCodeCacheClaim | "error";
    try {
      // On a cold process this single statement either wins the refresh lease
      // or returns the shared row refreshed by another instance.
      claim =
        (await claimLeetCodeRefresh(LEETCODE_CACHE_KEY, REFRESH_LEASE_MS)) ??
        "error";
    } catch (error) {
      console.error("LeetCode cache lease failed:", error);
      claim = "error";
    }

    if (claim !== "error" && !claim.claimed) {
      // Another instance holds the lease or is backing off. Use the shared row
      // returned with the claim, or re-read only if the row was not visible.
      try {
        const row =
          claim.row ??
          (await readLeetCodeCacheRow(LEETCODE_CACHE_KEY));
        if (row) {
          const shared = snapshotFromRow(row);
          memorySnapshot = shared;
          snapshot = shared;
          if (hasUsableData(shared, Date.now())) {
            return toResponse(shared, false);
          }
        }
      } catch (error) {
        console.error("LeetCode cache read failed:", error);
      }
      if (hasUsableData(snapshot, Date.now())) {
        return toResponse(snapshot, false);
      }
      const waited = await waitForStoredSnapshot();
      if (waited) return toResponse(waited, false);
      throw new Error("LeetCode activity is unavailable right now.");
    }

    if (claim !== "error" && claim.claimed && claim.row) {
      // The lease-claiming row carries the authoritative stored counts and
      // failure count, even on a cold process with no memory snapshot yet.
      const claimed = snapshotFromRow(claim.row);
      const previous: Snapshot | null =
        claim.row.fetchedAtMs !== null || claim.row.failures > 0
          ? claimed
          : snapshot;
      inflightRefresh = performRefresh(previous).finally(() => {
        inflightRefresh = null;
      });
      const result = await inflightRefresh;
      if (hasUsableData(result.snapshot, Date.now())) {
        return toResponse(result.snapshot, result.ok);
      }
      throw result.error instanceof Error
        ? result.error
        : new Error("LeetCode activity is unavailable right now.");
    }
    // A database error falls through to process-local throttling.
  }

  inflightRefresh = performRefresh(snapshot).finally(() => {
    inflightRefresh = null;
  });
  const result = await inflightRefresh;
  if (hasUsableData(result.snapshot, Date.now())) {
    return toResponse(result.snapshot, result.ok);
  }
  throw result.error instanceof Error
    ? result.error
    : new Error("LeetCode activity is unavailable right now.");
}
