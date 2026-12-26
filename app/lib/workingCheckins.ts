// Validation for Working check-in mutations. Shared by the check-ins API
// route; kept free of server imports so it can be exercised anywhere.

import { buildMonthConsistency, type DateParts } from "./consistency";
import {
  WORKING_TILE_IDS,
  type WorkingConsistency,
  type WorkingTileId,
} from "./working";

export interface CheckinMutation {
  tile: WorkingTileId;
  date: string;
  active: boolean;
}

export type CheckinValidation =
  | { ok: true; value: CheckinMutation }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isWorkingTileId(value: unknown): value is WorkingTileId {
  return (
    typeof value === "string" &&
    WORKING_TILE_IDS.includes(value as WorkingTileId)
  );
}

/** True for a real calendar date in `YYYY-MM-DD` form. */
export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    year < 2000 ||
    year > 2100
  ) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validateCheckinInput(raw: unknown): CheckinValidation {
  if (!isRecord(raw)) {
    return { ok: false, error: "Invalid request." };
  }
  if (!isWorkingTileId(raw.tile)) {
    return { ok: false, error: "Pick a valid tile." };
  }
  if (!isValidDateKey(raw.date)) {
    return { ok: false, error: "Pick a valid date." };
  }
  if (typeof raw.active !== "boolean") {
    return { ok: false, error: "Choose whether the day is done." };
  }
  return {
    ok: true,
    value: { tile: raw.tile, date: raw.date, active: raw.active },
  };
}

/** Build both tiles' calendars for one month from marked date lists. */
export function buildCheckinTiles(
  datesByTile: Record<WorkingTileId, string[]>,
  today: DateParts,
  year = today.year,
  monthIndex = today.monthIndex,
): Record<WorkingTileId, WorkingConsistency> {
  const tiles = {} as Record<WorkingTileId, WorkingConsistency>;
  for (const tile of WORKING_TILE_IDS) {
    tiles[tile] = buildMonthConsistency({
      year,
      monthIndex,
      today,
      marked: new Set(datesByTile[tile]),
    });
  }
  return tiles;
}
