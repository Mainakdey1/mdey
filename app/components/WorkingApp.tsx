"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type {
  LeetCodeActivityResponse,
  WorkingCheckinsResponse,
} from "../lib/working";
import RoomAppHeader from "./RoomAppHeader";
import { AudioSpeakerGlyph, useSiteAudio } from "./SiteAudio";
import WorkingConsistencyChart from "./WorkingConsistencyChart";

interface WorkingAppProps {
  /** Present when opened inside the People space portal instead of a route. */
  onClose?: () => void;
  /** Origin geometry for the People portal expansion transition. */
  overlayStyle?: CSSProperties;
  /** True while the portal is collapsing back to the Working icon. */
  closing?: boolean;
}

const FOCUS_TILES = [
  {
    id: "rag-architectures",
    index: "01",
    kicker: "Building",
    title: "I'm working on RAG architectures",
    description:
      "Designing retrieval pipelines end to end — chunking, hybrid search, reranking, context assembly, and evaluation loops that hold up beyond a demo.",
    tags: ["Retrieval", "Ranking", "Evaluation"],
    accent: "from-[#5cf4ff] to-[#7c8cff]",
    tagClass: "border-[#5cf4ff]/25 bg-[#5cf4ff]/10 text-[#bdf7ff]",
    activeCellClass:
      "bg-gradient-to-br from-[#5cf4ff] to-[#7c8cff] text-[#06101c] shadow-[0_0_10px_rgba(92,244,255,0.22)]",
    icon: (
      <svg viewBox="0 0 32 32" aria-hidden="true" className="size-6">
        <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="5" width="8" height="6" rx="1.6" />
          <rect x="20.5" y="5" width="8" height="6" rx="1.6" />
          <rect x="12" y="21" width="8" height="6" rx="1.6" />
          <path d="M11.5 8h9M8 11v5.5l4 4.5M24 11v5.5l-4 4.5" />
          <circle cx="16" cy="15" r="1.6" fill="currentColor" stroke="none" />
          <path d="M16 16.6v4.4" />
        </g>
      </svg>
    ),
  },
  {
    id: "system-design",
    index: "02",
    kicker: "Learning",
    title: "Learning System design",
    description:
      "Going deeper on how systems scale and fail — caching, queues, consistency, observability, and the trade-offs behind resilient architectures.",
    tags: ["Scalability", "Reliability", "Trade-offs"],
    accent: "from-[#57ff9a] to-[#3fd4ff]",
    tagClass: "border-[#57ff9a]/25 bg-[#57ff9a]/10 text-[#c8ffe1]",
    activeCellClass:
      "bg-gradient-to-br from-[#57ff9a] to-[#3fd4ff] text-[#06101c] shadow-[0_0_10px_rgba(87,255,154,0.22)]",
    icon: (
      <svg viewBox="0 0 32 32" aria-hidden="true" className="size-6">
        <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="4.5" width="11" height="7" rx="1.6" />
          <rect x="18" y="4.5" width="10.5" height="7" rx="1.6" />
          <rect x="3.5" y="20.5" width="8" height="7" rx="1.6" />
          <rect x="15" y="20.5" width="6.5" height="7" rx="1.6" />
          <rect x="24.5" y="20.5" width="4" height="7" rx="1.4" />
          <path d="M9 11.5V16h14v-4.5M9 16v4.5M16 16v4.5M26.5 16v4.5" />
        </g>
      </svg>
    ),
  },
] as const;

const LEETCODE_TILE = {
  index: "03",
  kicker: "Practicing",
  title: "LeetCode activity",
  description:
    "Keeping algorithms and data structures sharp with regular problem-solving. Pulled from my public LeetCode submission calendar and cached aggressively.",
  tags: ["Algorithms", "Data structures", "Problem solving"],
  accent: "from-[#ffb347] to-[#ff7a45]",
  tagClass: "border-[#ffb347]/25 bg-[#ffb347]/10 text-[#ffe0b8]",
  activeCellClass:
    "bg-gradient-to-br from-[#ffb347] to-[#ff7a45] text-[#1d0d03] shadow-[0_0_10px_rgba(255,166,70,0.25)]",
  icon: (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="size-6">
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11.5 8.5 5 16l6.5 7.5M20.5 8.5 27 16l-6.5 7.5" />
        <path d="m18.4 6.5-4.8 19" />
      </g>
    </svg>
  ),
} as const;

/**
 * Shared What I'm working on rn app body for both the standalone route and
 * People overlay. Public and read-only: owner check-ins are managed from the
 * separate /admin panel.
 */
export default function WorkingApp({
  onClose,
  overlayStyle,
  closing = false,
}: WorkingAppProps) {
  const overlay = Boolean(onClose);
  const siteAudio = useSiteAudio();
  const [leetcode, setLeetcode] = useState<LeetCodeActivityResponse | null>(
    null,
  );
  const [leetcodeState, setLeetcodeState] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const lastLeetcodeAttemptRef = useRef(0);
  const leetcodeRefreshSecondsRef = useRef(900);

  const [checkins, setCheckins] = useState<WorkingCheckinsResponse | null>(
    null,
  );
  const [checkinsState, setCheckinsState] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const lastCheckinsAttemptRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const loadLeetcode = () => {
      lastLeetcodeAttemptRef.current = Date.now();
      fetch("/api/working/leetcode", {
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`LeetCode activity unavailable (${response.status})`);
          }
          return (await response.json()) as LeetCodeActivityResponse;
        })
        .then((payload) => {
          if (!active) return;
          if (Number.isFinite(payload.cacheSeconds) && payload.cacheSeconds > 0) {
            leetcodeRefreshSecondsRef.current = payload.cacheSeconds;
          }
          setLeetcode(payload);
          setLeetcodeState("ready");
        })
        .catch((error: unknown) => {
          if (!active) return;
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          // Keep the last good activity on screen if a background refresh fails.
          setLeetcodeState((previous) =>
            previous === "ready" ? previous : "error",
          );
        });
    };

    // Only refetch once the server's freshness window has elapsed, so focusing
    // the tab repeatedly can't multiply requests to the API or LeetCode.
    const refreshIfStale = () => {
      if (document.visibilityState === "hidden") return;
      const refreshAfterMs = leetcodeRefreshSecondsRef.current * 1000;
      if (Date.now() - lastLeetcodeAttemptRef.current < refreshAfterMs) return;
      loadLeetcode();
    };

    loadLeetcode();
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", refreshIfStale);

    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", refreshIfStale);
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadCheckins = () => {
      lastCheckinsAttemptRef.current = Date.now();
      fetch("/api/working/checkins", { cache: "no-store" })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Check-ins unavailable (${response.status})`);
          }
          return (await response.json()) as WorkingCheckinsResponse;
        })
        .then((payload) => {
          if (!active) return;
          setCheckins(payload);
          setCheckinsState("ready");
        })
        .catch((error: unknown) => {
          if (!active) return;
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          console.error("Failed to load Working check-ins:", error);
          // Keep the last good calendars on screen if a refresh fails.
          setCheckinsState((previous) =>
            previous === "ready" ? previous : "error",
          );
        });
    };

    // Check-ins are public and read-only; refresh when a tab regains focus,
    // throttled so focus/visibility bursts don't multiply database reads.
    const refreshIfStale = () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastCheckinsAttemptRef.current < 15_000) return;
      loadCheckins();
    };

    loadCheckins();
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", refreshIfStale);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", refreshIfStale);
    };
  }, []);

  const content = (
    <div className="w-full max-w-4xl">
      <div className="text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.07] px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.18em] text-white/75 uppercase backdrop-blur-md">
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#57ff9a] opacity-60 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-[#57ff9a]" />
          </span>
          Right now{checkins ? ` · ${checkins.monthLabel}` : ""}
        </div>

        <h1 className="mt-6 text-3xl leading-tight font-semibold tracking-tight text-white sm:text-5xl">
          What I&apos;m working on{" "}
          <span className="bg-gradient-to-r from-[#5cf4ff] via-[#b184ff] to-[#ff67dd] bg-clip-text text-transparent">
            rn
          </span>
        </h1>

        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-white/60 sm:text-base">
          A snapshot of what has my attention right now — one thing I&apos;m
          building and one thing I&apos;m learning.
        </p>
      </div>

      <div className="mt-9 grid gap-4 sm:grid-cols-2">
        {FOCUS_TILES.map((tile) => (
          <article
            key={tile.index}
            data-testid={`working-tile-${tile.index}`}
            className="group relative flex flex-col overflow-hidden rounded-[1.75rem] border border-white/15 bg-white/[0.055] p-6 text-left shadow-[0_24px_70px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.32)] backdrop-blur-2xl transition duration-300 motion-safe:hover:-translate-y-1 hover:border-white/30 hover:bg-white/[0.075] sm:p-7"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -top-16 -right-12 size-40 rounded-full bg-gradient-to-br ${tile.accent} opacity-[0.13] blur-3xl transition-opacity duration-300 group-hover:opacity-20`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-7 top-0 h-px bg-gradient-to-r from-transparent via-white/60 to-transparent`}
            />

            <div className="relative flex items-start justify-between">
              <span
                className={`flex size-11 items-center justify-center rounded-2xl border border-white/15 bg-gradient-to-br ${tile.accent} text-[#081018] shadow-[0_10px_24px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.55)]`}
              >
                {tile.icon}
              </span>
              <span className="font-mono text-[11px] tracking-[0.22em] text-white/30">
                {tile.index}
              </span>
            </div>

            <div className="relative mt-6">
              <span className="text-[10px] font-semibold tracking-[0.22em] text-white/45 uppercase">
                {tile.kicker}
              </span>
              <h2 className="mt-2 text-xl leading-snug font-semibold tracking-tight text-white sm:text-2xl">
                {tile.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-white/60">
                {tile.description}
              </p>
            </div>

            <div className="relative mt-6 flex flex-wrap gap-1.5 pt-1">
              {tile.tags.map((tag) => (
                <span
                  key={tag}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${tile.tagClass}`}
                >
                  {tag}
                </span>
              ))}
            </div>

            <div className="relative mt-auto pt-5">
              <WorkingConsistencyChart
                data={checkins?.tiles?.[tile.id] ?? null}
                loading={checkinsState === "loading"}
                error={
                  !checkins?.tiles &&
                  (checkinsState === "error" ||
                    (checkinsState === "ready" &&
                      checkins?.serviceAvailable === false))
                }
                accentClass={tile.accent}
                activeCellClass={tile.activeCellClass}
              />
            </div>
          </article>
        ))}

        <article
          data-testid="working-tile-03"
          className="group relative flex flex-col overflow-hidden rounded-[1.75rem] border border-white/15 bg-white/[0.055] text-left shadow-[0_24px_70px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.32)] backdrop-blur-2xl transition duration-300 hover:border-white/30 hover:bg-white/[0.075] sm:col-span-2 lg:flex-row lg:items-stretch"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -top-20 -right-12 size-52 rounded-full bg-gradient-to-br ${LEETCODE_TILE.accent} opacity-[0.13] blur-3xl transition-opacity duration-300 group-hover:opacity-20`}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-7 top-0 h-px bg-gradient-to-r from-transparent via-white/60 to-transparent"
          />

          <div className="relative flex min-w-0 flex-1 flex-col p-6 sm:p-7">
            <div className="flex items-start justify-between">
              <span
                className={`flex size-11 items-center justify-center rounded-2xl border border-white/15 bg-gradient-to-br ${LEETCODE_TILE.accent} text-[#1d0d03] shadow-[0_10px_24px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.55)]`}
              >
                {LEETCODE_TILE.icon}
              </span>
              <span className="font-mono text-[11px] tracking-[0.22em] text-white/30">
                {LEETCODE_TILE.index}
              </span>
            </div>

            <div className="mt-6">
              <span className="text-[10px] font-semibold tracking-[0.22em] text-white/45 uppercase">
                {LEETCODE_TILE.kicker}
              </span>
              <h2 className="mt-2 text-xl leading-snug font-semibold tracking-tight text-white sm:text-2xl">
                {LEETCODE_TILE.title}
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-white/60">
                {LEETCODE_TILE.description}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-1.5">
              {LEETCODE_TILE.tags.map((tag) => (
                <span
                  key={tag}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${LEETCODE_TILE.tagClass}`}
                >
                  {tag}
                </span>
              ))}
            </div>

            {leetcode && (
              <a
                href={leetcode.profileUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex w-fit items-center gap-1.5 text-xs font-medium text-white/50 transition hover:text-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
              >
                leetcode.com/u/{leetcode.username}
                <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>

          <div className="relative w-full shrink-0 px-6 pb-6 sm:px-7 sm:pb-7 lg:flex lg:w-[390px] lg:flex-col lg:justify-center lg:border-l lg:border-white/[0.08] lg:px-7 lg:py-7">
            <WorkingConsistencyChart
              data={leetcode?.activity ?? null}
              loading={leetcodeState === "loading"}
              error={leetcodeState === "error"}
              label="LeetCode activity"
              badge={null}
              weekHint="Mon – Sun · UTC"
              accentClass={LEETCODE_TILE.accent}
              activeCellClass={LEETCODE_TILE.activeCellClass}
            />
          </div>
        </article>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        {!overlay && (
          <Link
            href="/people"
            className="rounded-full border border-white/35 bg-white/10 px-5 py-2.5 text-sm font-medium text-white/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md transition hover:border-white/60 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            ← Back to the People space
          </Link>
        )}
        <Link
          href="/"
          className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white/65 transition hover:border-white/35 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
        >
          Home desktop
        </Link>
      </div>
    </div>
  );

  const backdrop = (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_55%_at_50%_28%,rgba(92,244,255,0.16),transparent_70%),radial-gradient(45%_45%_at_78%_76%,rgba(255,103,221,0.14),transparent_72%),radial-gradient(40%_40%_at_16%_82%,rgba(87,255,154,0.1),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.16] [background-image:linear-gradient(rgba(255,255,255,0.35)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.35)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(65%_65%_at_50%_45%,black,transparent)]"
      />
    </>
  );

  if (onClose) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="What I'm working on rn"
        style={overlayStyle}
        className={`${
          closing ? "room-app-leave" : "room-app-enter"
        } fixed inset-0 z-[950] flex flex-col overflow-y-auto bg-[#0b0e14] font-sans text-white`}
      >
        {backdrop}
        <RoomAppHeader title="What I'm working on rn" onClose={onClose} />
        <div className="relative flex flex-1 items-center justify-center px-5 py-8 pb-16 sm:px-10">
          {content}
        </div>
      </div>
    );
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#0b0e14] px-5 py-16 font-sans text-white">
      {backdrop}
      {content}
      {siteAudio.unlocked && (
        <button
          type="button"
          onClick={siteAudio.toggleMute}
          aria-label={
            siteAudio.muted
              ? "Unmute audio across the site"
              : "Mute audio across the site"
          }
          aria-pressed={siteAudio.muted}
          data-muted={siteAudio.muted}
          data-testid="working-mute-toggle"
          title={
            siteAudio.muted
              ? "Site audio muted — click to unmute everything"
              : "Mute all site audio (soundtrack, music player, room sounds)"
          }
          className={`fixed top-4 right-4 z-30 flex size-9 items-center justify-center rounded-full border backdrop-blur-md transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 sm:top-6 sm:right-6 ${
            siteAudio.muted
              ? "border-white/15 bg-white/[0.04] text-white/55 hover:border-white/30 hover:bg-white/10 hover:text-white/80"
              : "border-white/20 bg-white/[0.07] text-white/80 hover:border-white/35 hover:bg-white/15 hover:text-white"
          }`}
        >
          <AudioSpeakerGlyph
            muted={siteAudio.muted}
            className="size-[1.15rem]"
          />
        </button>
      )}
    </main>
  );
}
