import { connection, NextResponse } from "next/server";
import {
  getLeetCodeActivity,
  LEETCODE_CACHE_SECONDS,
} from "../../../lib/leetcode";

/** Public, aggressively cached LeetCode monthly submission activity. */
export async function GET() {
  // Always resolve at request time; the route has its own aggressive cache.
  await connection();
  try {
    const payload = await getLeetCodeActivity();
    const cacheControl = payload.stale
      ? "public, s-maxage=300, stale-while-revalidate=3600, stale-if-error=604800"
      : `public, s-maxage=${LEETCODE_CACHE_SECONDS}, stale-while-revalidate=86400, stale-if-error=604800`;

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": cacheControl,
        "X-LeetCode-Cache": payload.cacheStatus,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "LeetCode activity is unavailable right now." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
