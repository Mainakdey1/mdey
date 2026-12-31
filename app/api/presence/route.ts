import { NextResponse, type NextRequest } from "next/server";
import {
  clientIpFromHeaders,
  hasDatabase,
  hashBrowserToken,
  hashIp,
  leavePresence,
  touchPresence,
} from "../../lib/db";

/**
 * Live presence counter ("N online now").
 *
 * POST { id, leave? } — `id` is a random browser token generated once and kept
 * in localStorage. Only its SHA-256 hash is stored. A normal heartbeat upserts
 * last_seen_at and returns the number of visitors active in the last 45s;
 * `leave: true` removes the visitor immediately and returns the remaining
 * count. Both responses also carry `totalVisitors`, the all-time unique
 * browser count from the durable site_visitors ledger, and `ownerOnline`,
 * whether the neon sign in the People room should read "online". Works across
 * serverless instances because the counts live in Neon.
 */

const NO_STORE = { "Cache-Control": "no-store" };
const VISITOR_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

// Lights-out protection: heartbeats are ~4/min per visitor, so 120/min per IP
// hash leaves plenty of room for shared NATs while stopping trivial spam.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 120;
const rateBuckets = new Map<string, number[]>();

function allowPresenceRequest(ipHash: string): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(ipHash) ?? []).filter(
    (time) => now - time < RATE_WINDOW_MS,
  );
  if (recent.length >= RATE_MAX) {
    rateBuckets.set(ipHash, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(ipHash, recent);
  if (rateBuckets.size > 5000) {
    for (const [key, times] of rateBuckets) {
      const last = times[times.length - 1];
      if (last === undefined || now - last > RATE_WINDOW_MS) {
        rateBuckets.delete(key);
      }
    }
  }
  return true;
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400, headers: NO_STORE },
    );
  }

  const body =
    raw && typeof raw === "object"
      ? (raw as { id?: unknown; leave?: unknown })
      : null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!VISITOR_ID_PATTERN.test(id)) {
    return NextResponse.json(
      { error: "Invalid visitor id." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!hasDatabase()) {
    return NextResponse.json(
      { online: null, totalVisitors: null, ownerOnline: null, available: false },
      { headers: NO_STORE },
    );
  }

  const ipHash = hashIp(clientIpFromHeaders(request.headers));
  if (!allowPresenceRequest(ipHash)) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": "60" } },
    );
  }

  try {
    const visitorHash = hashBrowserToken(id);
    const counts =
      body?.leave === true
        ? await leavePresence(visitorHash)
        : await touchPresence(visitorHash);
    return NextResponse.json(
      {
        online: counts.online,
        totalVisitors: counts.totalVisitors,
        ownerOnline: counts.ownerOnline ?? null,
        available: true,
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error("POST /api/presence database error:", error);
    return NextResponse.json(
      { online: null, totalVisitors: null, ownerOnline: null, available: false },
      { status: 503, headers: NO_STORE },
    );
  }
}
