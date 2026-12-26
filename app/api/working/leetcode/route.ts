import { connection, NextResponse } from "next/server";
import {
  getLeetCodeActivity,
  LEETCODE_CACHE_SECONDS,
} from "../../../lib/leetcode";

/** Public, cached LeetCode monthly submission activity (UTC calendar days). */
export async function GET() {
  // Always resolve at request time; the route has its own cache + refresh lease.
  await connection();
  try {
    const payload = await getLeetCodeActivity();
    // Fresh counts can stay on the CDN for the whole refresh window. Stale
    // counts (another instance refreshing or LeetCode backing off) revalidate
    // sooner so the updated snapshot shows up quickly.
    const maxAge = payload.stale
      ? Math.min(60, LEETCODE_CACHE_SECONDS)
      : LEETCODE_CACHE_SECONDS;
    const cacheControl = `public, s-maxage=${maxAge}, stale-while-revalidate=86400, stale-if-error=604800`;

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": cacheControl,
        "X-LeetCode-Cache": payload.cacheStatus,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "LeetCode activity is unavailable right now." },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(Math.min(300, LEETCODE_CACHE_SECONDS)),
        },
      },
    );
  }
}
