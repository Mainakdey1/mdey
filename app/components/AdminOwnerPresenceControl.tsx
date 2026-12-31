"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { OwnerPresenceState, OwnerPresenceStatus } from "../lib/db";

/**
 * Admin-only control for the single neon owner-presence sign in the People
 * room. While this admin tab is mounted and visible it sends a heartbeat every
 * 25s, so "Auto" reads online while the tab is open and offline ~90s after it
 * is hidden or closed. The manual overrides survive heartbeats.
 *
 * Nothing here is rendered on the public site; the only public indicator is
 * the neon sign itself.
 */

const PRESENCE_ENDPOINT = "/api/admin/presence";
const HEARTBEAT_MS = 25_000;

interface Preset {
  key: string;
  label: string;
  status: OwnerPresenceStatus;
  /** Only used for status "online": minutes until the override expires. */
  ttlMinutes: number | null;
}

const PRESETS: readonly Preset[] = [
  { key: "auto", label: "Auto", status: "auto", ttlMinutes: null },
  {
    key: "online-1h",
    label: "Online 1h",
    status: "online",
    ttlMinutes: 60,
  },
  {
    key: "online-4h",
    label: "Online 4h",
    status: "online",
    ttlMinutes: 240,
  },
  {
    key: "online-today",
    label: "Online today",
    status: "online",
    ttlMinutes: 1440,
  },
  { key: "offline", label: "Appear offline", status: "offline", ttlMinutes: null },
];

function isOwnerPresenceState(value: unknown): value is OwnerPresenceState {
  if (!value || typeof value !== "object") return false;
  const state = value as Record<string, unknown>;
  return (
    (state.status === "auto" ||
      state.status === "online" ||
      state.status === "offline") &&
    typeof state.online === "boolean" &&
    (state.lastSeenAt === null || typeof state.lastSeenAt === "string") &&
    (state.statusUntil === null || typeof state.statusUntil === "string")
  );
}

/** Which preset button (if any) matches the server's current state. */
function activePresetKey(state: OwnerPresenceState | null): string | null {
  if (!state) return null;
  if (state.status === "auto") return "auto";
  if (state.status === "offline") return "offline";
  if (state.status !== "online") return null;
  if (state.statusUntil === null) return null;

  const remainingMs = Date.parse(state.statusUntil) - Date.now();
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return "auto";
  const remainingMinutes = remainingMs / 60_000;

  let bestKey: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const preset of PRESETS) {
    if (preset.status !== "online" || preset.ttlMinutes === null) continue;
    const distance = Math.abs(preset.ttlMinutes - remainingMinutes);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestKey = preset.key;
    }
  }
  return bestKey;
}

function formatUntil(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function summaryFor(state: OwnerPresenceState | null): string {
  if (!state) return "Checking the public sign…";
  if (state.status === "offline") {
    return "Sign shows offline (manual).";
  }
  if (state.status === "online") {
    return state.statusUntil
      ? `Sign shows online until ${formatUntil(state.statusUntil)}.`
      : "Sign shows online until you change it.";
  }
  return state.online
    ? "Sign shows online — follows this admin tab."
    : "Sign shows offline — opens while this admin tab is visible.";
}

export default function AdminOwnerPresenceControl() {
  const [state, setState] = useState<OwnerPresenceState | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);

  const applyState = useCallback((data: unknown, seq: number) => {
    if (!mountedRef.current || seq < appliedSeqRef.current) return;
    if (!isOwnerPresenceState(data)) return;
    appliedSeqRef.current = seq;
    setState(data);
  }, []);

  // Heartbeat loop: immediate beat on mount, then every 25s while the admin
  // tab is visible. Hidden tabs stop beating; becoming visible beats at once.
  useEffect(() => {
    mountedRef.current = true;
    let disposed = false;
    let visible = document.visibilityState !== "hidden";
    let timer: number | null = null;

    const stopTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const heartbeat = () => {
      if (disposed || !visible) return;
      const seq = ++requestSeqRef.current;
      try {
        void fetch(PRESENCE_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "heartbeat" }),
          cache: "no-store",
        })
          .then((response) => (response.ok ? response.json() : null))
          .then((data: unknown) => {
            if (disposed || !data) return;
            applyState(data, seq);
          })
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
      if (visible) startLoop();
      else stopTimer();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    if (visible) startLoop();

    return () => {
      disposed = true;
      mountedRef.current = false;
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [applyState]);

  const applyPreset = async (preset: Preset) => {
    if (pendingKey !== null) return;
    setPendingKey(preset.key);
    setError(null);
    const seq = ++requestSeqRef.current;
    const body =
      preset.status === "online"
        ? {
            action: "set",
            status: "online",
            ttlMinutes: preset.ttlMinutes,
          }
        : { action: "set", status: preset.status };
    try {
      const response = await fetch(PRESENCE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          data &&
          typeof data === "object" &&
          typeof (data as { error?: unknown }).error === "string"
            ? (data as { error: string }).error
            : "Couldn't update the public sign.";
        throw new Error(message);
      }
      applyState(data, seq);
    } catch (updateError) {
      if (!mountedRef.current) return;
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Couldn't update the public sign.",
      );
    } finally {
      if (mountedRef.current) setPendingKey(null);
    }
  };

  const activeKey = activePresetKey(state);
  const dotClass =
    state === null
      ? "bg-white/30"
      : state.online
        ? "bg-[#57ff9a] shadow-[0_0_8px_rgba(87,255,154,0.8)]"
        : "bg-[#ff9aa6]/60";

  return (
    <div className="border-t border-white/10">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-5 py-2.5 text-xs">
        <span className="flex items-center gap-2 font-medium text-white/70">
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${dotClass}`}
          />
          Public neon sign
        </span>
        <div
          role="group"
          aria-label="Owner online sign"
          className="flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1"
        >
          {PRESETS.map((preset) => {
            const active = activeKey === preset.key;
            const busy = pendingKey === preset.key;
            const activeClass =
              preset.status === "offline"
                ? "bg-[#ff9aa6]/15 text-[#ffd0d6] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                : preset.status === "online"
                  ? "bg-[#57ff9a]/15 text-[#c8ffe2] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                  : "bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]";
            return (
              <button
                key={preset.key}
                type="button"
                aria-pressed={active}
                disabled={pendingKey !== null}
                onClick={() => {
                  void applyPreset(preset);
                }}
                className={`rounded-full px-2.5 py-1 font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-wait disabled:opacity-60 ${
                  active
                    ? activeClass
                    : "text-white/50 hover:text-white/85"
                }`}
              >
                {busy ? `${preset.label}…` : preset.label}
              </button>
            );
          })}
        </div>
        <span role="status" aria-live="polite" className="text-white/45">
          {summaryFor(state)}
        </span>
        {error && (
          <span role="alert" className="text-[#ffb4ad]">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}
