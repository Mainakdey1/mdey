// Client-only helpers for the anonymous IDs kept in this browser.
//
// - `mdey-presence-id` (localStorage): one random token per browser, used for
//   the live presence counter, the all-time visitor ledger and page-view
//   tracking. The server only ever stores its SHA-256 hash.
// - `mdey-visit-session` (sessionStorage): one random token per tab session,
//   rolled after 30 minutes idle, so page views can be grouped into visits.

export const PRESENCE_ID_KEY = "mdey-presence-id";
export const PRESENCE_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const VISIT_SESSION_KEY = "mdey-visit-session";
const VISIT_SESSION_IDLE_MS = 30 * 60 * 1000;

let memoryPresenceId: string | null = null;
let memoryVisitSession: { id: string; lastAt: number } | null = null;

function createRandomId(): string {
  try {
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to the random string below.
  }
  let id = "";
  while (id.length < 32) {
    id += Math.random().toString(36).slice(2);
  }
  return id.slice(0, 32);
}

/** Stable anonymous browser token, persisted in localStorage when possible. */
export function getPresenceId(): string {
  try {
    if (typeof window !== "undefined") {
      const stored = window.localStorage.getItem(PRESENCE_ID_KEY);
      if (stored && PRESENCE_ID_PATTERN.test(stored)) return stored;
      const created = createRandomId();
      window.localStorage.setItem(PRESENCE_ID_KEY, created);
      return created;
    }
  } catch {
    // localStorage can be unavailable in privacy-restricted contexts.
  }
  if (!memoryPresenceId) memoryPresenceId = createRandomId();
  return memoryPresenceId;
}

/**
 * Token grouping page views into one visit. Lives in sessionStorage (so a new
 * tab starts a new visit, closing the tab ends it) and rolls over after 30
 * minutes without a page view. Each call counts as activity.
 */
export function getVisitSessionId(now = Date.now()): string {
  try {
    if (typeof window !== "undefined") {
      const stored = window.sessionStorage.getItem(VISIT_SESSION_KEY);
      let parsed: { id?: unknown; lastAt?: unknown } | null = null;
      if (stored) {
        try {
          parsed = JSON.parse(stored) as { id?: unknown; lastAt?: unknown };
        } catch {
          parsed = null;
        }
      }
      const sameId =
        typeof parsed?.id === "string" && PRESENCE_ID_PATTERN.test(parsed.id);
      const fresh =
        sameId &&
        typeof parsed?.lastAt === "number" &&
        now - parsed.lastAt <= VISIT_SESSION_IDLE_MS;
      const id = fresh ? (parsed!.id as string) : createRandomId();
      window.sessionStorage.setItem(
        VISIT_SESSION_KEY,
        JSON.stringify({ id, lastAt: now }),
      );
      return id;
    }
  } catch {
    // sessionStorage can be unavailable in privacy-restricted contexts.
  }
  if (!memoryVisitSession || now - memoryVisitSession.lastAt > VISIT_SESSION_IDLE_MS) {
    memoryVisitSession = { id: createRandomId(), lastAt: now };
  }
  memoryVisitSession.lastAt = now;
  return memoryVisitSession.id;
}
