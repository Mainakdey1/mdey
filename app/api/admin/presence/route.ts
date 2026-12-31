import { NextResponse, type NextRequest } from "next/server";
import { getAdminSession } from "../../../lib/adminAuth";
import {
  hasDatabase,
  setOwnerPresence,
  touchOwnerPresence,
  type OwnerPresenceState,
  type OwnerPresenceStatus,
} from "../../../lib/db";

const NO_STORE = { "Cache-Control": "no-store" };

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

type ParsedPresenceAction =
  | { ok: true; action: "heartbeat" }
  | {
      ok: true;
      action: "set";
      status: OwnerPresenceStatus;
      ttlMinutes: number | null;
    }
  | { ok: false; error: string };

function validatePresenceAction(raw: unknown): ParsedPresenceAction {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid request body." };
  }
  const body = raw as Record<string, unknown>;

  if (body.action === "heartbeat") {
    return { ok: true, action: "heartbeat" };
  }
  if (body.action !== "set") {
    return { ok: false, error: "Unknown presence action." };
  }

  const status = body.status;
  if (status !== "auto" && status !== "online" && status !== "offline") {
    return { ok: false, error: "Invalid presence status." };
  }

  // ttlMinutes only matters for the timed "online" override. null (or omitted)
  // means stay online until changed; anything else must be a whole number of
  // minutes from 1 to 1440 (a day).
  let ttlMinutes: number | null = null;
  if (status === "online") {
    const ttl = body.ttlMinutes;
    if (ttl === null || ttl === undefined) {
      ttlMinutes = null;
    } else if (
      typeof ttl === "number" &&
      Number.isInteger(ttl) &&
      ttl >= 1 &&
      ttl <= 1440
    ) {
      ttlMinutes = ttl;
    } else {
      return {
        ok: false,
        error: "ttlMinutes must be a whole number from 1 to 1440, or null.",
      };
    }
  }

  return { ok: true, action: "set", status, ttlMinutes };
}

function stateResponse(state: OwnerPresenceState) {
  return NextResponse.json(state, { headers: NO_STORE });
}

/**
 * Admin-only owner presence control for the neon sign in the People room.
 *
 * - { action: "heartbeat" } moves last_seen_at without touching the manual
 *   status, so the sign follows the admin tab while it is open and visible
 *   and drops offline ~90s after the tab closes (in "auto" mode).
 * - { action: "set", status: "online", ttlMinutes } sets a timed override
 *   (ttlMinutes null = stay online until changed).
 * - { action: "set", status: "offline" } hides the owner.
 * - { action: "set", status: "auto" } returns to heartbeat-driven presence.
 *
 * Both actions respond with the same shape:
 * { status, online, lastSeenAt, statusUntil }.
 */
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
  const parsed = validatePresenceAction(raw);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Owner presence is unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }

  try {
    const state =
      parsed.action === "heartbeat"
        ? await touchOwnerPresence()
        : await setOwnerPresence(parsed.status, parsed.ttlMinutes);
    return stateResponse(state);
  } catch (error) {
    console.error("POST /api/admin/presence database error:", error);
    return NextResponse.json(
      { error: "Couldn't update owner presence right now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
