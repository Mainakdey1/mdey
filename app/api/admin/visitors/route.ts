import { NextResponse, type NextRequest } from "next/server";
import { getAdminSession } from "../../../lib/adminAuth";
import {
  getVisitStats,
  hasDatabase,
  pruneOldSiteVisits,
} from "../../../lib/db";
import { normalizeVisitRange } from "../../../lib/tracking";

const NO_STORE = { "Cache-Control": "no-store" };

/** Admin read: aggregated first-party visit stats for a range. */
export async function GET(request: NextRequest) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401, headers: NO_STORE },
    );
  }
  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Visitor stats are unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }

  const range = normalizeVisitRange(request.nextUrl.searchParams.get("range"));
  try {
    await pruneOldSiteVisits();
    const stats = await getVisitStats(range);
    return NextResponse.json(stats, { headers: NO_STORE });
  } catch (error) {
    console.error("GET /api/admin/visitors database error:", error);
    return NextResponse.json(
      { error: "Couldn't load visitor stats right now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
