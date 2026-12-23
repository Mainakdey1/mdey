"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
} from "react";

/**
 * Two official YouTube uploads (Daft Punk / PharrellWilliamsVEVO) on a loop:
 * Get Lucky always opens first, then Happy, then back to Get Lucky. The video
 * stays a visible, un-proxied YouTube embed so YouTube serves the ads and
 * counts the views.
 */
const PLAYLIST = [
  {
    id: "5NV6Rdv1a3I",
    title: "Get Lucky",
    artist: "Daft Punk · Pharrell Williams · Nile Rodgers",
  },
  {
    id: "ZbZSe6N_BXs",
    title: "Happy",
    artist: "Pharrell Williams",
  },
] as const;

export type PeopleMusicStatus = "loading" | "ready" | "error";

export interface PeopleMusicControls {
  togglePlayback(): void;
}

interface PeopleMusicPlayerProps {
  /** Reports whether the YouTube video is actually playing or paused. */
  onPlayingChange?: (playing: boolean) => void;
  /** Reports whether the player is still loading, ready or unavailable. */
  onStatusChange?: (status: PeopleMusicStatus) => void;
}

const YT_PLAYER_STATE = {
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
  UNSTARTED: -1,
} as const;

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  unMute(): void;
  loadVideoById(videoId: string): void;
  destroy(): void;
}

interface YTPlayerEvent {
  target: YTPlayer;
  data: number;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      host: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: (event: YTPlayerEvent) => void;
        onStateChange: (event: YTPlayerEvent) => void;
        onError: (event: YTPlayerEvent) => void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;
let playerSequence = 0;

/** Load YouTube's IFrame Player API once and share it across the app. */
function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube player needs a browser."));
  }
  if (window.YT?.Player) return Promise.resolve(window.YT);

  if (!apiPromise) {
    apiPromise = new Promise<YTNamespace>((resolve, reject) => {
      const previousReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previousReady?.();
        if (window.YT?.Player) resolve(window.YT);
        else reject(new Error("YouTube player did not initialise."));
      };

      const existing = document.getElementById(
        "youtube-iframe-api",
      ) as HTMLScriptElement | null;
      if (existing) {
        // Another instance is already loading the API; the callback above
        // (or the previous one) will resolve this promise when it lands.
        if (window.YT?.Player) resolve(window.YT);
        return;
      }

      const script = document.createElement("script");
      script.id = "youtube-iframe-api";
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        script.remove();
        apiPromise = null;
        reject(new Error("Could not reach YouTube."));
      };
      document.head.appendChild(script);
    });
  }

  return apiPromise;
}

function PreviousIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        d="M6 5.5v13M19 6.2v11.6a.6.6 0 0 1-.94.5l-8.3-5.8a.6.6 0 0 1 0-1l8.3-5.8a.6.6 0 0 1 .94.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function NextIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        d="M18 5.5v13M5 6.2v11.6a.6.6 0 0 0 .94.5l8.3-5.8a.6.6 0 0 0 0-1L5.94 5.7a.6.6 0 0 0-.94.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px]">
      <path
        d="M8.2 5.6v12.8a.7.7 0 0 0 1.08.6l10-6.4a.7.7 0 0 0 0-1.2l-10-6.4a.7.7 0 0 0-1.08.6Z"
        fill="currentColor"
      />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px]">
      <rect x="6.2" y="5" width="4.2" height="14" rx="1.1" fill="currentColor" />
      <rect x="13.6" y="5" width="4.2" height="14" rx="1.1" fill="currentColor" />
    </svg>
  );
}

function MinimizeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        d="m6 9.5 6 6 6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function NoteIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        d="M9 17.2V6.4l9-2v10.8M9 17.2a2.6 2.6 0 1 1-2.6-2.6c.96 0 1.8.52 2.6 1.3v1.3Zm9-2.4a2.6 2.6 0 1 1-2.6-2.6c.96 0 1.8.52 2.6 1.3v1.3Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const EQ_BARS = [0.55, 1, 0.7, 0.42] as const;

function Equalizer({ playing }: { playing: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-3.5 w-4 items-end justify-center gap-[2px] text-white"
    >
      {EQ_BARS.map((height, index) => {
        const style: CSSProperties = {
          height: `${Math.round(height * 14)}px`,
          animation: playing
            ? `mdey-eq 0.78s ease-in-out ${index * 0.13}s infinite`
            : "none",
          transform: playing ? undefined : "scaleY(0.4)",
        };
        return (
          <span
            key={index}
            style={style}
            className="eq-bar block w-[2px] origin-bottom rounded-full bg-current"
          />
        );
      })}
    </span>
  );
}

/**
 * Bottom-right YouTube card for the People space. It opens compact over the
 * video: clicking it expands the player and reveals transport controls
 * (previous / play-pause / next). Playback is driven through YouTube's IFrame
 * API; nothing is proxied or self-hosted.
 */
const PeopleMusicPlayer = forwardRef<
  PeopleMusicControls,
  PeopleMusicPlayerProps
>(function PeopleMusicPlayer({ onPlayingChange, onStatusChange }, ref) {
  const [expanded, setExpanded] = useState(false);
  const [trackIndex, setTrackIndex] = useState(0);
  const [status, setStatus] = useState<PeopleMusicStatus>("loading");
  const [playing, setPlaying] = useState(false);

  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const trackIndexRef = useRef(0);
  const playingRef = useRef(false);
  const wantsPlayRef = useRef(true);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const playButtonRef = useRef<HTMLButtonElement>(null);
  const focusAfterToggleRef = useRef(false);

  const track = PLAYLIST[trackIndex];

  // Keep the room's top-right neon toggle in sync with real playback state.
  useEffect(() => {
    onPlayingChange?.(playing);
  }, [playing, onPlayingChange]);

  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  const switchTrack = useCallback((index: number) => {
    const next =
      ((index % PLAYLIST.length) + PLAYLIST.length) % PLAYLIST.length;
    trackIndexRef.current = next;
    setTrackIndex(next);
    wantsPlayRef.current = true;
    const player = playerRef.current;
    if (!player) return;
    try {
      player.loadVideoById(PLAYLIST[next].id);
    } catch {
      setStatus("error");
    }
  }, []);

  // Create YouTube's IFrame player once on mount and tear it down on exit.
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let createdElement: HTMLDivElement | null = null;
    let createdPlayer: YTPlayer | null = null;

    loadYouTubeApi()
      .then((YT) => {
        if (disposed) return;

        playerSequence += 1;
        createdElement = document.createElement("div");
        createdElement.id = `mdey-yt-player-${playerSequence}`;
        mount.appendChild(createdElement);

        createdPlayer = new YT.Player(createdElement, {
          videoId: PLAYLIST[trackIndexRef.current].id,
          host: "https://www.youtube-nocookie.com",
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            enablejsapi: 1,
            fs: 0,
            iv_load_policy: 3,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (disposed) return;
              playerRef.current = event.target;
              setStatus("ready");
              if (wantsPlayRef.current) {
                try {
                  event.target.playVideo();
                } catch {
                  // Autoplay is blocked; the first gesture retries playback.
                }
              }
            },
            onStateChange: (event) => {
              if (disposed) return;
              const state = event.data;
              if (state === YT_PLAYER_STATE.PLAYING) {
                playingRef.current = true;
                setPlaying(true);
              } else if (state === YT_PLAYER_STATE.PAUSED) {
                playingRef.current = false;
                setPlaying(false);
              } else if (state === YT_PLAYER_STATE.ENDED) {
                playingRef.current = false;
                setPlaying(false);
                switchTrack(trackIndexRef.current + 1);
              } else if (
                state === YT_PLAYER_STATE.CUED ||
                state === YT_PLAYER_STATE.UNSTARTED
              ) {
                playingRef.current = false;
                setPlaying(false);
              }
            },
            onError: () => {
              if (disposed) return;
              playingRef.current = false;
              setPlaying(false);
              setStatus("error");
            },
          },
        });
        playerRef.current = createdPlayer;
      })
      .catch(() => {
        if (disposed) return;
        setStatus("error");
        setPlaying(false);
      });

    return () => {
      disposed = true;
      const player = playerRef.current ?? createdPlayer;
      playerRef.current = null;
      playingRef.current = false;
      if (player) {
        try {
          player.destroy();
        } catch {
          // The iframe may already be gone.
        }
      }
      if (createdElement?.parentNode === mount) {
        mount.removeChild(createdElement);
      } else {
        createdElement?.remove();
      }
    };
  }, [switchTrack]);

  // Browsers often block unmuted autoplay. The first click or key press in
  // the space (for example, clicking Mainak to drop him in) resumes playback.
  useEffect(() => {
    const unlock = () => {
      const player = playerRef.current;
      if (!player || !wantsPlayRef.current || playingRef.current) return;
      try {
        player.unMute();
        player.playVideo();
      } catch {
        // Ignore; the next gesture or the play button will try again.
      }
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, []);

  // Move keyboard focus into the expanded player, and back to the card when
  // it collapses, so the click-to-expand overlay never strands focus.
  useEffect(() => {
    if (!focusAfterToggleRef.current) return;
    focusAfterToggleRef.current = false;
    if (expanded) playButtonRef.current?.focus({ preventScroll: true });
    else expandButtonRef.current?.focus({ preventScroll: true });
  }, [expanded]);

  const resumePlayback = () => {
    wantsPlayRef.current = true;
    const player = playerRef.current;
    if (!player || status !== "ready") return;
    try {
      player.unMute();
      player.playVideo();
    } catch {
      // The state change listener will reflect whatever YouTube decides.
    }
  };

  const expand = () => {
    focusAfterToggleRef.current = true;
    setExpanded(true);
    resumePlayback();
  };

  const collapse = () => {
    focusAfterToggleRef.current = true;
    setExpanded(false);
  };

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player || status !== "ready") return;
    if (playingRef.current) {
      wantsPlayRef.current = false;
      playingRef.current = false;
      setPlaying(false);
      player.pauseVideo();
    } else {
      wantsPlayRef.current = true;
      player.playVideo();
    }
  };

  // Let the room header toggle playback without opening the player card.
  useImperativeHandle(ref, () => ({ togglePlayback }));

  const ready = status === "ready";

  return (
    <div
      className="pointer-events-none absolute right-3 bottom-3 z-40 sm:right-5 sm:bottom-5"
      data-testid="people-music-player"
    >
      <section
        aria-label={`Music player: ${track.title} by ${track.artist}`}
        data-expanded={expanded}
        data-playing={playing}
        data-track-index={trackIndex}
        className={`pointer-events-auto relative max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-3xl border border-white/15 bg-[#0b0e14]/70 text-white shadow-[0_22px_60px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl transition-[width] duration-300 ease-out ${
          expanded ? "w-[22rem]" : "w-[14rem]"
        }`}
      >
        {/* Glassy sheen + translucent inner border */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.11] via-transparent to-white/[0.04]"
        />

        <header className="relative flex items-center gap-2.5 px-3 pt-2.5 pb-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.08] text-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
            <NoteIcon />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] leading-none font-semibold tracking-[0.22em] text-white/45 uppercase">
              Now playing
            </p>
            <p className="mt-1 truncate text-[13px] leading-tight font-semibold text-white/95">
              {track.title}
            </p>
          </div>
          {expanded ? (
            <Equalizer playing={playing} />
          ) : (
            <span className="rounded-full border border-white/15 bg-white/[0.07] px-1.5 py-0.5 text-[8px] font-semibold tracking-[0.16em] text-white/50 uppercase">
              YT
            </span>
          )}
          {expanded && (
            <button
              type="button"
              onClick={collapse}
              aria-label="Collapse music player"
              title="Collapse player"
              className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.07] text-white/70 transition hover:border-white/35 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
            >
              <MinimizeIcon />
            </button>
          )}
        </header>

        {/* The visible official YouTube embed. Inert while compact so clicks
            land on the expand overlay instead of YouTube's iframe. */}
        <div
          inert={!expanded || undefined}
          className="relative mx-2.5 overflow-hidden rounded-2xl border border-white/15 bg-black/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),inset_0_0_0_1px_rgba(255,255,255,0.04)]"
        >
          <div className="relative aspect-video w-full">
            <div
              ref={mountRef}
              className="absolute inset-0 h-full w-full [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0"
            />
            {status === "loading" && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#11151c] text-white/55">
                <Equalizer playing={false} />
                <span className="text-[10px] font-medium tracking-[0.18em] uppercase">
                  Tuning in…
                </span>
              </div>
            )}
            {status === "error" && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#11151c] px-4 text-center">
                <span className="text-[11px] font-semibold text-white/80">
                  YouTube player unavailable
                </span>
                <span className="text-[10px] leading-snug text-white/45">
                  Check your connection or open the official video below.
                </span>
              </div>
            )}
          </div>
        </div>

        {expanded ? (
          <div className="relative flex items-center gap-3 px-3 pt-2.5 pb-3">
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => switchTrack(trackIndex - 1)}
                disabled={!ready}
                aria-label="Previous track"
                title="Previous track"
                className="flex size-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 transition hover:border-white/35 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <PreviousIcon />
              </button>
              <button
                ref={playButtonRef}
                type="button"
                onClick={togglePlayback}
                disabled={!ready}
                aria-label={playing ? "Pause" : "Play"}
                title={playing ? "Pause" : "Play"}
                className="flex size-10 items-center justify-center rounded-full border border-white/30 bg-white text-[#0b0e14] shadow-[0_4px_16px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.8)] transition hover:scale-[1.04] hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {playing ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button
                type="button"
                onClick={() => switchTrack(trackIndex + 1)}
                disabled={!ready}
                aria-label="Next track"
                title="Next track"
                className="flex size-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 transition hover:border-white/35 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <NextIcon />
              </button>
            </div>

            <div className="min-w-0 flex-1 text-right">
              <p className="truncate text-xs font-semibold text-white/95">
                {track.title}
              </p>
              <p className="mt-0.5 truncate text-[10px] text-white/45">
                {track.artist}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <span className="rounded-full border border-white/10 bg-black/25 px-2 py-0.5 text-[9px] font-medium tabular-nums text-white/45">
                {trackIndex + 1}/{PLAYLIST.length}
              </span>
              <a
                href={`https://www.youtube.com/watch?v=${track.id}`}
                target="_blank"
                rel="noreferrer"
                aria-label="Open this video on YouTube"
                title="Open on YouTube"
                className="flex size-7 items-center justify-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5">
                  <path
                    d="M14 5h5v5M19 5l-8 8M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19h11a1.5 1.5 0 0 0 1.5-1.5V14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </a>
            </div>
          </div>
        ) : (
          <div className="relative flex items-center gap-2 px-3 pt-2 pb-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] leading-snug font-medium text-white/80">
                {track.artist}
              </p>
              <p className="truncate text-[10px] leading-snug text-white/40">
                {status === "error"
                  ? "Tap to open player"
                  : playing
                    ? "Playing on YouTube"
                    : "Click to open player"}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[9px] font-semibold tracking-[0.12em] text-white/65 uppercase">
              Open
            </span>
          </div>
        )}

        {!expanded && (
          <button
            ref={expandButtonRef}
            type="button"
            onClick={expand}
            aria-label="Expand music player"
            title="Open player"
            className="absolute inset-0 z-30 cursor-pointer rounded-3xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/80"
          />
        )}
      </section>
    </div>
  );
});

export default PeopleMusicPlayer;
