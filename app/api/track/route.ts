import { NextResponse, type NextRequest } from "next/server";
import {
  clientIpFromHeaders,
  hashBrowserToken,
  hashIp,
  hasDatabase,
  insertSiteVisit,
  updateSiteVisitDwell,
} from "../../lib/db";
import {
  classifyUserAgent,
  parseTrackPayload,
  referrerHostFromUrl,
  TRACK_BODY_MAX_BYTES,
} from "../../lib/tracking";

/**
 * Anonymous, first-party page-view tracking.
 *
 * POST { event?: "view", visitorId, sessionId, path, referrer?, utm_*? }
 *   → stores a hashed visitor/session id, normalised path, external referrer
 *     host, campaign tags, coarse country (from the Vercel geo header), and
 *     UA-derived device/browser/OS. Returns `{ id }` for the dwell beacon.
 * POST { event: "dwell", visitorId, visitId, dwellMs }
 *   → extends that visit's visible time on page (capped at 30 minutes).
 *
 * Bots, admin/API paths and same-origin referrers are ignored (204).
 */

const NO_STORE = { "Cache-Control": "no-store" };
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 240;
const rateBuckets = new Map<string, number[]>();

function allowTrackRequest(ipHash: string): boolean {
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

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

function cleanCountry(raw: string | null): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403, headers: NO_STORE },
    );
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > TRACK_BODY_MAX_BYTES) {
    return NextResponse.json(
      { error: "Request body too large." },
      { status: 413, headers: NO_STORE },
    );
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400, headers: NO_STORE },
    );
  }
  if (text.length > TRACK_BODY_MAX_BYTES) {
    return NextResponse.json(
      { error: "Request body too large." },
      { status: 413, headers: NO_STORE },
    );
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400, headers: NO_STORE },
    );
  }

  const parsed = parseTrackPayload(raw);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: 400, headers: NO_STORE },
    );
  }
  if (parsed.value === null) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }
  const payload = parsed.value;

  const ua = classifyUserAgent(request.headers.get("user-agent"));
  if (ua.bot) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }

  const ipHash = hashIp(clientIpFromHeaders(request.headers));
  if (!allowTrackRequest(ipHash)) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": "60" } },
    );
  }

  if (!hasDatabase()) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }

  const visitorHash = hashBrowserToken(payload.visitorId);

  try {
    if (payload.event === "dwell") {
      await updateSiteVisitDwell(
        payload.visitId,
        visitorHash,
        payload.dwellMs,
      );
      return new NextResponse(null, { status: 204, headers: NO_STORE });
    }

    const referrerHost = referrerHostFromUrl(payload.referrer);
    const ownHost = request.nextUrl.hostname.toLowerCase().replace(/^www\./, "");
    const id = await insertSiteVisit({
      visitorHash,
      sessionHash: hashBrowserToken(payload.sessionId),
      path: payload.path,
      referrerHost: referrerHost && referrerHost !== ownHost ? referrerHost : null,
      utmSource: payload.utmSource,
      utmMedium: payload.utmMedium,
      utmCampaign: payload.utmCampaign,
      country: cleanCountry(request.headers.get("x-vercel-ip-country")),
      device: ua.device,
      browser: ua.browser,
      os: ua.os,
    });
    if (!id) {
      return new NextResponse(null, { status: 204, headers: NO_STORE });
    }
    return NextResponse.json({ id }, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error("POST /api/track error:", error);
    return NextResponse.json(
      { error: "Tracking is unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }
}
