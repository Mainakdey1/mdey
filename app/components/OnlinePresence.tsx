"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";

/**
 * Live "online now" presence for the public site.
 *
 * A random browser token (kept in localStorage, sent as a SHA-256 hash by the
 * API) identifies this browser. While the tab is visible on a public page we
 * heartbeat every 15s; hiding or closing the tab sends an immediate leave so
 * the shared count on /api/presence drops right away. The admin area is
 * excluded and leaves the count when entered.
 */

const PRESENCE_ENDPOINT = "/api/presence";
const PRESENCE_ID_KEY = "mdey-presence-id";
const PRESENCE_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const HEARTBEAT_MS = 15_000;
const LEAVE_DEBOUNCE_MS = 200;

let memoryPresenceId: string | null = null;

function createPresenceId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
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

function getPresenceId(): string {
  try {
    const stored = window.localStorage.getItem(PRESENCE_ID_KEY);
    if (stored && PRESENCE_ID_PATTERN.test(stored)) return stored;
    const created = createPresenceId();
    window.localStorage.setItem(PRESENCE_ID_KEY, created);
    return created;
  } catch {
    if (!memoryPresenceId) memoryPresenceId = createPresenceId();
    return memoryPresenceId;
  }
}

/** Best-effort leave signal that survives tab close / page unload. */
function sendPresenceLeave(id: string) {
  const payload = JSON.stringify({ id, leave: true });
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.sendBeacon === "function"
    ) {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon(PRESENCE_ENDPOINT, blob)) return;
    }
  } catch {
    // Fall back to keepalive fetch below.
  }
  try {
    void fetch(PRESENCE_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Nothing else we can do while the page is going away.
  }
}

interface OnlinePresenceValue {
  /** People on the public site right now, or null until known/unavailable. */
  online: number | null;
  /** Unique browsers that have ever visited the public site. */
  totalVisitors: number | null;
}

const OnlinePresenceContext = createContext<OnlinePresenceValue>({
  online: null,
  totalVisitors: null,
});

export function useOnlinePresence(): OnlinePresenceValue {
  return useContext(OnlinePresenceContext);
}

export function OnlinePresenceProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The admin area never counts as public presence and never shows the UI.
  const routeAllowed = pathname !== null && !pathname.startsWith("/admin");
  const [online, setOnline] = useState<number | null>(null);
  const [totalVisitors, setTotalVisitors] = useState<number | null>(null);
  const pendingLeaveRef = useRef<number | null>(null);

  useEffect(() => {
    if (!routeAllowed) return;

    // Cancel a leave scheduled by an effect cleanup that was immediately
    // followed by a re-run (React StrictMode, or a quick route bounce).
    if (pendingLeaveRef.current !== null) {
      window.clearTimeout(pendingLeaveRef.current);
      pendingLeaveRef.current = null;
    }

    let disposed = false;
    let visible = document.visibilityState !== "hidden";
    let timer: number | null = null;
    const id = getPresenceId();

    const stopTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const heartbeat = () => {
      if (disposed || !visible) return;
      try {
        void fetch(PRESENCE_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
          cache: "no-store",
        })
          .then((response) => (response.ok ? response.json() : null))
          .then(
            (
              data: { online?: unknown; totalVisitors?: unknown } | null,
            ) => {
              if (disposed || !data) return;
              if (data.online === null) setOnline(null);
              else if (typeof data.online === "number") setOnline(data.online);
              if (data.totalVisitors === null) setTotalVisitors(null);
              else if (typeof data.totalVisitors === "number") {
                setTotalVisitors(data.totalVisitors);
              }
            },
          )
          .catch(() => {
            // Offline or timed out; the next heartbeat tries again.
          });
      } catch {
        // Network unavailable; the next heartbeat tries again.
      }
    };

    const startLoop = () => {
      stopTimer();
      timer = window.setInterval(() => {
        if (document.visibilityState !== "hidden") heartbeat();
      }, HEARTBEAT_MS);
      heartbeat();
    };

    const onVisibilityChange = () => {
      visible = document.visibilityState !== "hidden";
      if (visible) {
        startLoop();
      } else {
        stopTimer();
        sendPresenceLeave(id);
      }
    };

    const onPageHide = () => {
      visible = false;
      stopTimer();
      sendPresenceLeave(id);
    };

    const onPageShow = () => {
      if (document.visibilityState === "hidden") return;
      visible = true;
      startLoop();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);

    if (visible) startLoop();

    return () => {
      disposed = true;
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      // Defer the leave slightly so an immediate effect re-run (StrictMode)
      // can cancel it; a real unmount / route change drops out ~200ms later.
      pendingLeaveRef.current = window.setTimeout(() => {
        pendingLeaveRef.current = null;
        sendPresenceLeave(id);
      }, LEAVE_DEBOUNCE_MS);
    };
  }, [routeAllowed]);

  const value = useMemo<OnlinePresenceValue>(
    () => ({ online, totalVisitors }),
    [online, totalVisitors],
  );

  return (
    <OnlinePresenceContext.Provider value={value}>
      {children}
    </OnlinePresenceContext.Provider>
  );
}
