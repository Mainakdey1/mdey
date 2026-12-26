// Shared types for the Working page: monthly consistency calendars for the
// RAG + System design check-in tiles (IST days) and the LeetCode activity tile
// (UTC days, aggregated from LeetCode's public calendar and cached server-side).

export type WorkingTileId = "rag-architectures" | "system-design";

export const WORKING_TILE_IDS: WorkingTileId[] = [
  "rag-architectures",
  "system-design",
];

export interface ConsistencyDay {
  /** Empty string for out-of-month padding cells. */
  date: string;
  day: number | null;
  label: string;
  active: boolean;
  future: boolean;
  inMonth: boolean;
  /** LeetCode submission count when the day comes from a real calendar. */
  count?: number;
}

export interface WorkingConsistency {
  monthLabel: string;
  weekdays: string[];
  days: ConsistencyDay[];
  activeDays: number;
  elapsedDays: number;
  currentStreak: number;
  longestStreak: number;
}

export interface LeetCodeActivityResponse {
  activity: WorkingConsistency;
  username: string;
  profileUrl: string;
  fetchedAt: string;
  stale: boolean;
  cacheStatus: "hit" | "miss" | "stale";
  /** Freshness window in seconds; the client uses it to throttle refetches. */
  cacheSeconds: number;
}

/** Public read-only check-in calendars for the RAG and System design tiles. */
export interface WorkingCheckinsResponse {
  /** Displayed month as `YYYY-MM` (IST). */
  month: string;
  monthLabel: string;
  /** Today's date as `YYYY-MM-DD` (IST). */
  today: string;
  /** Null when the database is unavailable. */
  tiles: Record<WorkingTileId, WorkingConsistency> | null;
  serviceAvailable: boolean;
}

/** Admin API: check-in calendars for any requested month. */
export interface AdminCheckinsResponse {
  month: string;
  monthLabel: string;
  today: string;
  tiles: Record<WorkingTileId, WorkingConsistency>;
}

/** Response of a successful admin check-in toggle. */
export interface WorkingCheckinUpdateResponse {
  tile: WorkingTileId;
  activity: WorkingConsistency;
}
