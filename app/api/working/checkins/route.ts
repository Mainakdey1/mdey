import { connection, NextResponse } from "next/server";
import { hasDatabase, listWorkingCheckinDays } from "../../../lib/db";
import {
  dateKeyFromParts,
  istToday,
  monthKeyFromParts,
  monthLabelFor,
} from "../../../lib/consistency";
import { buildCheckinTiles } from "../../../lib/workingCheckins";
import type { WorkingCheckinsResponse } from "../../../lib/working";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Public read-only check-ins: the current month's RAG + System design
 * calendars. Marking days is admin-only through /api/admin/working/checkins.
 */
export async function GET() {
  await connection();
  const today = istToday();
  const todayKey = dateKeyFromParts(today.year, today.monthIndex, today.day);
  const base = {
    month: monthKeyFromParts(today.year, today.monthIndex),
    monthLabel: monthLabelFor(today.year, today.monthIndex),
    today: todayKey,
  };

  if (!hasDatabase()) {
    const body: WorkingCheckinsResponse = {
      ...base,
      tiles: null,
      serviceAvailable: false,
    };
    return NextResponse.json(body, { headers: NO_STORE });
  }

  try {
    const dates = await listWorkingCheckinDays(todayKey);
    const body: WorkingCheckinsResponse = {
      ...base,
      tiles: buildCheckinTiles(dates, today),
      serviceAvailable: true,
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    console.error("GET /api/working/checkins database error:", error);
    const body: WorkingCheckinsResponse = {
      ...base,
      tiles: null,
      serviceAvailable: false,
    };
    return NextResponse.json(body, { headers: NO_STORE });
  }
}
