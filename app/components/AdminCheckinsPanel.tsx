"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buildMonthConsistency, partsFromDateKey } from "../lib/consistency";
import type {
  AdminCheckinsResponse,
  WorkingCheckinUpdateResponse,
  WorkingTileId,
} from "../lib/working";
import WorkingConsistencyChart from "./WorkingConsistencyChart";

const TILES = [
  {
    id: "rag-architectures",
    kicker: "Building",
    title: "RAG architectures",
    accent: "from-[#5cf4ff] to-[#7c8cff]",
    activeCellClass:
      "bg-gradient-to-br from-[#5cf4ff] to-[#7c8cff] text-[#06101c] shadow-[0_0_10px_rgba(92,244,255,0.22)]",
  },
  {
    id: "system-design",
    kicker: "Learning",
    title: "System design",
    accent: "from-[#57ff9a] to-[#3fd4ff]",
    activeCellClass:
      "bg-gradient-to-br from-[#57ff9a] to-[#3fd4ff] text-[#06101c] shadow-[0_0_10px_rgba(87,255,154,0.22)]",
  },
] as const;

function shiftMonthKey(month: string, delta: number): string | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const shifted = new Date(Date.UTC(year, monthIndex + delta, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

interface AdminCheckinsPanelProps {
  initial: AdminCheckinsResponse;
}

/**
 * Admin check-in manager: both tiles for any month up to the current one,
 * optimistic day toggles persisted through /api/admin/working/checkins.
 */
export default function AdminCheckinsPanel({
  initial,
}: AdminCheckinsPanelProps) {
  const router = useRouter();
  const [data, setData] = useState<AdminCheckinsResponse>(initial);
  const [loading, setLoading] = useState(false);
  const [pendingCell, setPendingCell] = useState<{
    tile: WorkingTileId;
    date: string;
  } | null>(null);
  const pendingRef = useRef(false);
  const [status, setStatus] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!status || status.tone !== "info") return;
    const timer = window.setTimeout(() => setStatus(null), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const busy = loading || pendingCell !== null;
  const currentMonth = data.today.slice(0, 7);
  const atCurrentMonth = data.month >= currentMonth;

  const loadMonth = async (target: string) => {
    if (busy || target === data.month) return;
    setLoading(true);
    setStatus(null);
    try {
      const response = await fetch(
        `/api/admin/working/checkins?month=${encodeURIComponent(target)}`,
        { cache: "no-store" },
      );
      if (response.status === 401) {
        router.replace("/admin/login");
        router.refresh();
        return;
      }
      let payload: Partial<AdminCheckinsResponse> & { error?: string } = {};
      try {
        payload = (await response.json()) as Partial<AdminCheckinsResponse> & {
          error?: string;
        };
      } catch {
        // Fall through to the generic error below.
      }
      if (
        !response.ok ||
        !payload.month ||
        !payload.monthLabel ||
        !payload.today ||
        !payload.tiles
      ) {
        throw new Error(payload.error || "Couldn't load that month.");
      }
      setData(payload as AdminCheckinsResponse);
    } catch (error) {
      setStatus({
        tone: "error",
        text:
          error instanceof Error
            ? error.message
            : "Couldn't load that month.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleDay = async (
    tile: WorkingTileId,
    date: string,
    nextActive: boolean,
  ) => {
    if (busy || pendingRef.current) return;
    const dayParts = partsFromDateKey(date);
    const todayParts = partsFromDateKey(data.today);
    const year = Number(data.month.slice(0, 4));
    const monthIndex = Number(data.month.slice(5, 7)) - 1;
    if (
      !dayParts ||
      !todayParts ||
      !Number.isFinite(year) ||
      !Number.isFinite(monthIndex)
    ) {
      return;
    }

    const previous = data;
    const marked = new Set(
      data.tiles[tile].days
        .filter((day) => day.inMonth && day.active)
        .map((day) => day.date),
    );
    if (nextActive) marked.add(date);
    else marked.delete(date);
    const optimistic = buildMonthConsistency({
      year,
      monthIndex,
      today: todayParts,
      marked,
    });

    pendingRef.current = true;
    setPendingCell({ tile, date });
    setStatus(null);
    setData({
      ...data,
      tiles: { ...data.tiles, [tile]: optimistic },
    });

    try {
      const response = await fetch("/api/admin/working/checkins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ tile, date, active: nextActive }),
      });
      if (response.status === 401) {
        router.replace("/admin/login");
        router.refresh();
        return;
      }
      let payload: Partial<WorkingCheckinUpdateResponse> & {
        error?: string;
      } = {};
      try {
        payload = (await response.json()) as Partial<WorkingCheckinUpdateResponse> & {
          error?: string;
        };
      } catch {
        // Fall through to the generic error below.
      }
      if (!response.ok || !payload.activity) {
        throw new Error(payload.error || "Couldn't save that check-in.");
      }
      const activity = payload.activity;
      setData((latest) => ({
        ...latest,
        tiles: { ...latest.tiles, [tile]: activity },
      }));
      const label =
        optimistic.days.find((day) => day.date === date)?.label ?? date;
      setStatus({
        tone: "info",
        text: nextActive
          ? `Marked ${label} as done.`
          : `Marked ${label} as not done.`,
      });
    } catch (error) {
      setData(previous);
      setStatus({
        tone: "error",
        text:
          error instanceof Error
            ? error.message
            : "Couldn't save that check-in. Please try again.",
      });
    } finally {
      pendingRef.current = false;
      setPendingCell(null);
    }
  };

  return (
    <section aria-label="Working check-ins">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.22em] text-white/40 uppercase">
            Check-ins
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Working consistency
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/50">
            Click a day to mark it done or not done. Past months can be
            backfilled; future days stay locked. Changes show up on the public
            Working page immediately.
          </p>
        </div>

        <div
          role="group"
          aria-label="Choose month"
          className="flex items-center gap-2"
        >
          <button
            type="button"
            aria-label="Previous month"
            title="Previous month"
            disabled={busy}
            onClick={() => {
              const previousMonth = shiftMonthKey(data.month, -1);
              if (previousMonth) void loadMonth(previousMonth);
            }}
            className="flex size-9 items-center justify-center rounded-full border border-white/20 bg-white/5 text-lg leading-none text-white/80 transition hover:border-white/40 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ‹
          </button>
          <span
            aria-live="polite"
            className="min-w-36 rounded-full border border-white/15 bg-white/[0.055] px-4 py-2 text-center text-sm font-semibold text-white/90"
          >
            {data.monthLabel}
          </span>
          <button
            type="button"
            aria-label="Next month"
            title={
              atCurrentMonth ? "Already on the current month" : "Next month"
            }
            disabled={busy || atCurrentMonth}
            onClick={() => {
              const nextMonth = shiftMonthKey(data.month, 1);
              if (nextMonth && nextMonth <= currentMonth) {
                void loadMonth(nextMonth);
              }
            }}
            className="flex size-9 items-center justify-center rounded-full border border-white/20 bg-white/5 text-lg leading-none text-white/80 transition hover:border-white/40 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ›
          </button>
        </div>
      </div>

      <div
        className={`mt-7 grid gap-4 sm:grid-cols-2 ${
          loading ? "opacity-60" : ""
        }`}
        aria-busy={loading || undefined}
      >
        {TILES.map((tile) => (
          <article
            key={tile.id}
            data-testid={`admin-tile-${tile.id}`}
            className="relative overflow-hidden rounded-[1.5rem] border border-white/15 bg-white/[0.055] p-6 text-left shadow-[0_24px_60px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-2xl"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -top-16 -right-12 size-40 rounded-full bg-gradient-to-br ${tile.accent} opacity-[0.13] blur-3xl`}
            />
            <div className="relative flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-semibold tracking-[0.22em] text-white/45 uppercase">
                  {tile.kicker}
                </span>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-white">
                  {tile.title}
                </h2>
              </div>
              <span
                aria-hidden="true"
                className={`mt-1 size-2.5 shrink-0 rounded-full bg-gradient-to-br ${tile.accent}`}
              />
            </div>

            <div className="relative mt-5">
              <WorkingConsistencyChart
                data={data.tiles[tile.id]}
                label="Consistency"
                badge={null}
                editable
                busy={busy}
                pendingDate={
                  pendingCell?.tile === tile.id ? pendingCell.date : null
                }
                onToggleDay={(date, nextActive) => {
                  void handleToggleDay(tile.id, date, nextActive);
                }}
                accentClass={tile.accent}
                activeCellClass={tile.activeCellClass}
              />
            </div>
          </article>
        ))}
      </div>

      <p
        role="status"
        aria-live="polite"
        className={`mt-4 min-h-5 text-sm leading-relaxed ${
          status?.tone === "error" ? "text-[#ffb4ad]" : "text-white/50"
        }`}
      >
        {status?.text ?? "All changes save to Neon immediately."}
      </p>
    </section>
  );
}
