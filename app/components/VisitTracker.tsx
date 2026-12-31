"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { getPresenceId, getVisitSessionId } from "../lib/browserId";
import { TRACK_DWELL_MAX_MS, TRACK_UTM_MAX } from "../lib/tracking";

const TRACK_ENDPOINT = "/api/track";
const VIEW_DEDUPE_MS = 1500;
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;

interface ActiveVisit {
  id: string;
  accumulatedMs: number;
  startedAt: number | null;
}

function isTrackedPath(path: string | null): path is string {
  return (
    !!path &&
    path !== "/admin" &&
    !path.startsWith("/admin/") &&
    path !== "/api" &&
    !path.startsWith("/api/")
  );
}

/** Fold the running clock into `accumulatedMs` and pause it. */
function pauseVisit(active: ActiveVisit): void {
  if (active.startedAt !== null) {
    active.accumulatedMs = Math.min(
      TRACK_DWELL_MAX_MS,
      active.accumulatedMs + Math.max(0, Date.now() - active.startedAt),
    );
    active.startedAt = null;
  }
}

/** Best-effort dwell report that survives tab hide / close. */
function sendDwellBeacon(visitId: string, dwellMs: number): void {
  const body = JSON.stringify({
    event: "dwell",
    visitorId: getPresenceId(),
    visitId,
    dwellMs,
  });
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.sendBeacon === "function"
    ) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(TRACK_ENDPOINT, blob)) return;
    }
  } catch {
    // Fall back to keepalive fetch below.
  }
  try {
    void fetch(TRACK_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
      cache: "no-store",
    }).catch(() => {});
  } catch {
    // Nothing else we can do while the page is going away.
  }
}

/**
 * Anonymous first-party page-view tracker. Mounted once in the root layout;
 * sends one /api/track view per public pathname change (never on /admin) and
 * reports visible time-on-page via sendBeacon when the tab hides, closes or
 * navigates. No UI.
 */
export default function VisitTracker() {
  const pathname = usePathname();
  const activeRef = useRef<ActiveVisit | null>(null);
  const lastViewRef = useRef<{ key: string; at: number } | null>(null);
  const firstViewRef = useRef(true);
  const navigationRef = useRef(0);

  // Pause/resume and flush the dwell clock with the tab's visibility.
  useEffect(() => {
    const flush = () => {
      const active = activeRef.current;
      if (!active) return;
      pauseVisit(active);
      if (active.accumulatedMs > 0) {
        sendDwellBeacon(active.id, active.accumulatedMs);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        flush();
      } else {
        const active = activeRef.current;
        if (active && active.startedAt === null) active.startedAt = Date.now();
      }
    };
    const onPageHide = () => flush();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  useEffect(() => {
    if (!isTrackedPath(pathname)) {
      // Leaving the public site (e.g. into /admin): stop timing and ignore any
      // track response still in flight.
      navigationRef.current += 1;
      const previous = activeRef.current;
      activeRef.current = null;
      if (previous) {
        pauseVisit(previous);
        if (previous.accumulatedMs > 0) {
          sendDwellBeacon(previous.id, previous.accumulatedMs);
        }
      }
      return;
    }

    const now = Date.now();
    const last = lastViewRef.current;
    // React StrictMode runs effects twice on mount; only count one view.
    if (last && last.key === pathname && now - last.at < VIEW_DEDUPE_MS) return;
    lastViewRef.current = { key: pathname, at: now };

    // Navigating within the SPA: bank the previous page's time first.
    const previous = activeRef.current;
    activeRef.current = null;
    if (previous) {
      pauseVisit(previous);
      if (previous.accumulatedMs > 0) {
        sendDwellBeacon(previous.id, previous.accumulatedMs);
      }
    }

    const navigation = ++navigationRef.current;
    const body: Record<string, string> = {
      visitorId: getPresenceId(),
      sessionId: getVisitSessionId(),
      path: pathname,
    };

    // External referrer and campaign tags belong to the landing view only.
    if (firstViewRef.current) {
      firstViewRef.current = false;
      if (document.referrer) {
        try {
          const referrer = new URL(document.referrer);
          if (referrer.origin !== window.location.origin) {
            body.referrer = referrer.href;
          }
        } catch {
          // Ignore malformed referrers.
        }
      }
      try {
        const params = new URLSearchParams(window.location.search);
        for (const key of UTM_KEYS) {
          const value = params.get(key);
          if (value) body[key] = value.slice(0, TRACK_UTM_MAX);
        }
      } catch {
        // Ignore malformed query strings.
      }
    }

    void fetch(TRACK_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      keepalive: true,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { id?: unknown } | null) => {
        if (navigation !== navigationRef.current) return;
        if (data && typeof data.id === "string" && /^\d+$/.test(data.id)) {
          activeRef.current = {
            id: data.id,
            accumulatedMs: 0,
            startedAt:
              document.visibilityState === "visible" ? Date.now() : null,
          };
        }
      })
      .catch(() => {});
  }, [pathname]);

  return null;
}
