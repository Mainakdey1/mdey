import { NextResponse, type NextRequest } from "next/server";
import { getAdminSession } from "../../../../lib/adminAuth";
import { hasAdminDatabase } from "../../../../lib/adminDb";
import {
  addWorkingCheckin,
  listWorkingCheckinDays,
  listWorkingCheckinDaysForTile,
  removeWorkingCheckin,
} from "../../../../lib/db";
import {
  buildMonthConsistency,
  dateKeyFromParts,
  istToday,
  monthKeyFromParts,
  monthLabelFor,
} from "../../../../lib/consistency";
import {
  buildCheckinTiles,
  validateCheckinInput,
} from "../../../../lib/workingCheckins";
import type {
  AdminCheckinsResponse,
  WorkingCheckinUpdateResponse,
} from "../../../../lib/working";

const NO_STORE = { "Cache-Control": "no-store" };

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

/**
 * Admin read: both check-in tiles for a requested month (YYYY-MM, IST).
 * Defaults to the current month; future months are rejected.
 */
export async function GET(request: NextRequest) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401, headers: NO_STORE },
    );
  }

  const today = istToday();
  const todayKey = dateKeyFromParts(today.year, today.monthIndex, today.day);
  const currentMonth = monthKeyFromParts(today.year, today.monthIndex);
  const requested = request.nextUrl.searchParams.get("month") ?? currentMonth;
  const match = /^(\d{4})-(\d{2})$/.exec(requested);
  if (!match) {
    return NextResponse.json(
      { error: "Pick a valid month." },
      { status: 400, headers: NO_STORE },
    );
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (
    !Number.isInteger(year) ||
    monthIndex < 0 ||
    monthIndex > 11 ||
    year < 2020 ||
    requested > currentMonth
  ) {
    return NextResponse.json(
      { error: "Pick a month up to the current one." },
      { status: 400, headers: NO_STORE },
    );
  }
  if (!hasAdminDatabase()) {
    return NextResponse.json(
      { error: "Check-ins are unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }

  try {
    const dates = await listWorkingCheckinDays(todayKey);
    const body: AdminCheckinsResponse = {
      month: requested,
      monthLabel: monthLabelFor(year, monthIndex),
      today: todayKey,
      tiles: buildCheckinTiles(dates, today, year, monthIndex),
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    console.error("GET /api/admin/working/checkins database error:", error);
    return NextResponse.json(
      { error: "Couldn't load check-ins right now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}

/** Admin-only: mark or unmark one day for one check-in tile. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403, headers: NO_STORE },
    );
  }
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 415, headers: NO_STORE },
    );
  }

  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401, headers: NO_STORE },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400, headers: NO_STORE },
    );
  }
  const parsed = validateCheckinInput(raw);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: 400, headers: NO_STORE },
    );
  }
  const { tile, date, active } = parsed.value;

  const today = istToday();
  const todayKey = dateKeyFromParts(today.year, today.monthIndex, today.day);
  if (date > todayKey) {
    return NextResponse.json(
      { error: "You can't mark a future day." },
      { status: 400, headers: NO_STORE },
    );
  }
  if (!hasAdminDatabase()) {
    return NextResponse.json(
      { error: "Check-ins are unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }

  try {
    if (active) await addWorkingCheckin(tile, date, admin.id);
    else await removeWorkingCheckin(tile, date);

    const days = await listWorkingCheckinDaysForTile(tile, todayKey);
    const year = Number(date.slice(0, 4));
    const monthIndex = Number(date.slice(5, 7)) - 1;
    const body: WorkingCheckinUpdateResponse = {
      tile,
      activity: buildMonthConsistency({
        year,
        monthIndex,
        today,
        marked: new Set(days),
      }),
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    console.error("POST /api/admin/working/checkins database error:", error);
    return NextResponse.json(
      { error: "Couldn't save that check-in right now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
