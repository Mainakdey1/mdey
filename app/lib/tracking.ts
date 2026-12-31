// Shared types and pure validation helpers for anonymous, first-party
// page-view tracking. Safe to import from both the API route and the admin UI.

export const TRACK_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
export const TRACK_PATH_MAX = 300;
export const TRACK_UTM_MAX = 60;
export const TRACK_DWELL_MAX_MS = 30 * 60 * 1000;
export const TRACK_BODY_MAX_BYTES = 4096;

export type VisitRange = "24h" | "7d" | "30d" | "all";
export const VISIT_RANGES: readonly VisitRange[] = ["24h", "7d", "30d", "all"];

export function normalizeVisitRange(value: unknown): VisitRange {
  return VISIT_RANGES.includes(value as VisitRange)
    ? (value as VisitRange)
    : "7d";
}

export function visitRangeLabel(range: VisitRange): string {
  switch (range) {
    case "24h":
      return "24 hours";
    case "7d":
      return "7 days";
    case "30d":
      return "30 days";
    default:
      return "All time";
  }
}

export type DeviceClass = "desktop" | "mobile" | "tablet";

export interface TrackViewInput {
  event: "view";
  visitorId: string;
  sessionId: string;
  path: string;
  referrer: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
}

export interface TrackDwellInput {
  event: "dwell";
  visitorId: string;
  visitId: string;
  dwellMs: number;
}

export type TrackInput = TrackViewInput | TrackDwellInput;

export type TrackParseResult =
  | { ok: true; value: TrackInput | null }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanUtm(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > TRACK_UTM_MAX) return null;
  return /^[A-Za-z0-9 ._~+-]+$/.test(trimmed) ? trimmed : null;
}

/** Normalise a public pathname; null when it isn't one we should store. */
function cleanPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > TRACK_PATH_MAX) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  if (/[?#\s\u0000-\u001f\u007f]/.test(raw)) return null;
  if (!/^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/]*$/.test(raw)) return null;
  if (/(^|\/)\.\.?(\/|$)/.test(raw)) return null;
  const withoutTrailing = raw.length > 1 ? raw.replace(/\/+$/, "") : raw;
  return withoutTrailing || "/";
}

function isIgnoredPath(path: string): boolean {
  return (
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path === "/api" ||
    path.startsWith("/api/")
  );
}

/**
 * Validate a POST /api/track body. Returns `{ ok: true, value: null }` for
 * paths that must never be recorded (admin, API).
 */
export function parseTrackPayload(raw: unknown): TrackParseResult {
  if (!isRecord(raw)) return { ok: false, error: "Invalid request body." };
  const event = raw.event === undefined || raw.event === null ? "view" : raw.event;

  const visitorId = raw.visitorId;
  if (typeof visitorId !== "string" || !TRACK_ID_PATTERN.test(visitorId)) {
    return { ok: false, error: "Invalid visitor id." };
  }

  if (event === "dwell") {
    const visitId = raw.visitId;
    if (typeof visitId !== "string" || !/^\d{1,18}$/.test(visitId)) {
      return { ok: false, error: "Invalid visit id." };
    }
    const dwellRaw = raw.dwellMs;
    if (typeof dwellRaw !== "number" || !Number.isFinite(dwellRaw)) {
      return { ok: false, error: "Invalid dwell time." };
    }
    const dwellMs = Math.min(
      TRACK_DWELL_MAX_MS,
      Math.max(0, Math.round(dwellRaw)),
    );
    return {
      ok: true,
      value: { event: "dwell", visitorId, visitId, dwellMs },
    };
  }

  if (event !== "view") {
    return { ok: false, error: "Unknown track event." };
  }

  const sessionId = raw.sessionId;
  if (typeof sessionId !== "string" || !TRACK_ID_PATTERN.test(sessionId)) {
    return { ok: false, error: "Invalid session id." };
  }
  const path = cleanPath(raw.path);
  if (!path) return { ok: false, error: "Invalid path." };
  if (isIgnoredPath(path)) return { ok: true, value: null };

  const referrer =
    typeof raw.referrer === "string" && raw.referrer.length <= 2048
      ? raw.referrer
      : null;

  return {
    ok: true,
    value: {
      event: "view",
      visitorId,
      sessionId,
      path,
      referrer,
      utmSource: cleanUtm(raw.utm_source),
      utmMedium: cleanUtm(raw.utm_medium),
      utmCampaign: cleanUtm(raw.utm_campaign),
    },
  };
}

/** External hostname of a referrer URL, or null when absent/invalid. */
export function referrerHostFromUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return /^[a-z0-9.-]{1,253}$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

const BOT_PATTERN =
  /(bot\b|crawler|spider|crawls|slurp|bingpreview|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|discordbot|slackbot|headlesschrome|lighthouse|pagespeed|pingdom|uptime|curl\/|wget\/|python-requests|python-urllib|httpx|axios\/|node-fetch|undici|go-http-client|okhttp|libwww|scrapy|monitor|preview)/i;

export interface UserAgentInfo {
  bot: boolean;
  device: DeviceClass;
  browser: string;
  os: string;
}

/** Coarse browser / OS / device class derived server-side from User-Agent. */
export function classifyUserAgent(
  raw: string | null | undefined,
): UserAgentInfo {
  const ua = (raw ?? "").trim();
  if (!ua || BOT_PATTERN.test(ua)) {
    return { bot: true, device: "desktop", browser: "Other", os: "Other" };
  }

  const isIpad = /ipad/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua));
  const isIos = /iphone|ipad|ipod/i.test(ua) || isIpad;
  const isAndroid = /android/i.test(ua);

  let os = "Other";
  if (isIos) os = "iOS";
  else if (isAndroid) os = "Android";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/cros/i.test(ua)) os = "ChromeOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let device: DeviceClass = "desktop";
  if (isIpad || /tablet/i.test(ua) || (isAndroid && !/mobile/i.test(ua))) {
    device = "tablet";
  } else if (/mobi|iphone|ipod|android/i.test(ua)) {
    device = "mobile";
  }

  let browser = "Other";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera/i.test(ua)) browser = "Opera";
  else if (/firefox\/|fxios\//i.test(ua)) browser = "Firefox";
  else if (/chrome\/|crios\//i.test(ua)) browser = "Chrome";
  else if (/safari\//i.test(ua)) browser = "Safari";

  return { bot: false, device, browser, os };
}

/* ------------------------------ stats shapes ------------------------------ */

export interface VisitTotals {
  pageviews: number;
  visitors: number;
  visits: number;
  avgDwellMs: number | null;
}

export interface VisitToday {
  pageviews: number;
  visitors: number;
}

export interface VisitTopPage {
  path: string;
  pageviews: number;
  visitors: number;
}

export interface VisitTopReferrer {
  referrerHost: string | null;
  pageviews: number;
  visitors: number;
}

export interface VisitTopCountry {
  country: string | null;
  visitors: number;
  pageviews: number;
}

export interface VisitRecentRow {
  id: string;
  createdAt: string;
  /** First 8 hex chars of the hashed browser token. */
  visitor: string;
  /** First 8 hex chars of the hashed session token. */
  session: string;
  path: string;
  referrerHost: string | null;
  country: string | null;
  device: string | null;
  browser: string | null;
  os: string | null;
  dwellMs: number | null;
}

export interface VisitStats {
  range: VisitRange;
  totals: VisitTotals;
  /** Calendar day in IST. */
  today: VisitToday;
  ledger: {
    uniqueBrowsers: number;
    online: number;
  };
  topPages: VisitTopPage[];
  topReferrers: VisitTopReferrer[];
  topCountries: VisitTopCountry[];
  recent: VisitRecentRow[];
}
