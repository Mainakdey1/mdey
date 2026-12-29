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
 * Official YouTube uploads. A fresh visit starts on a random track, then
 * playback follows the playlist queue in order (previous/next wrap around).
 * An optional persisted repeat toggle loops the current song instead of
 * advancing when it ends. The video stays a visible, un-proxied YouTube embed
 * so YouTube serves the ads and counts the views.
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
  {
    id: "NF-kLy44Hls",
    title: "Lose Yourself to Dance",
    artist: "Daft Punk · Pharrell Williams · Nile Rodgers",
  },
  {
    id: "VWSRtPTmRr4",
    title: "Gust of Wind",
    artist: "Pharrell Williams · Daft Punk",
  },
  {
    id: "qeMFqkcPYcg",
    title: "Sweet Dreams (Are Made of This)",
    artist: "Eurythmics",
  },
  {
    id: "r2LpOUwca94",
    title: "Light It Up (Remix)",
    artist: "Major Lazer · Nyla · Fuse ODG",
  },
  {
    id: "EoVQ_TQFJy0",
    title: "End of Beginning",
    artist: "Djo",
  },
  {
    id: "AG-erEMhumc",
    title: "you broke me first",
    artist: "Tate McRae",
  },
  {
    id: "qFLhGq0060w",
    title: "I Feel It Coming",
    artist: "The Weeknd · Daft Punk",
  },
] as const;

/** Random starting track for a fresh visit; the queue runs in order after it. */
function randomTrackIndex() {
  return Math.floor(Math.random() * PLAYLIST.length);
}

/** Persisted "loop this song" preference. */
const LOOP_STORAGE_KEY = "mdey-music-loop";

function readStoredLoopSong(): boolean {
  try {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(LOOP_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function persistLoopSong(on: boolean) {
  try {
    window.localStorage.setItem(LOOP_STORAGE_KEY, on ? "1" : "0");
  } catch {
    // Storage can be unavailable (private mode); the toggle still works.
  }
}

export type PeopleMusicStatus = "loading" | "ready" | "error";

export interface PeopleMusicControls {
  togglePlayback(): void;
}

interface PeopleMusicPlayerProps {
  /** Whether the expanded player is open above the dock. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Site-wide mute; mutes/unmutes the player without changing playback. */
  muted?: boolean;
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
  mute(): void;
  unMute(): void;
  loadVideoById(videoId: string): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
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

function RepeatIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        d="M17 3.5 20 6.5l-3 3M20 6.5H8.5A4.5 4.5 0 0 0 4 11v1.5M7 20.5l-3-3 3-3M4 17.5h11.5A4.5 4.5 0 0 0 20 13v-1.5"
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
 * Dock-hosted YouTube card for the People space. It sits compact in the
 * bottom macOS-style dock over the video: clicking it expands the player card
 * upward and reveals transport controls (previous / play-pause / next / loop).
 * Playback is driven through YouTube's IFrame API; nothing is proxied or
 * self-hosted.
 */
const PeopleMusicPlayer = forwardRef<
  PeopleMusicControls,
  PeopleMusicPlayerProps
>(function PeopleMusicPlayer(
  { open, onOpenChange, muted = false, onPlayingChange, onStatusChange },
  ref,
) {
  const expanded = open;
  const [trackIndex, setTrackIndex] = useState<number>(() => randomTrackIndex());
  const [status, setStatus] = useState<PeopleMusicStatus>("loading");
  const [playing, setPlaying] = useState(false);
  const [loopSong, setLoopSong] = useState<boolean>(() => readStoredLoopSong());

  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const trackIndexRef = useRef(trackIndex);
  const loopSongRef = useRef(loopSong);
  const playingRef = useRef(false);
  const wantsPlayRef = useRef(false);
  const mutedRef = useRef(muted);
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

  const applyMuteState = useCallback((player: YTPlayer | null) => {
    if (!player) return;
    try {
      if (mutedRef.current) player.mute();
      else player.unMute();
    } catch {
      // The player may not be fully initialised yet.
    }
  }, []);

  // Mirror the site-wide mute into the YouTube player without touching
  // playback: a muted player keeps playing silently at its current position.
  useEffect(() => {
    mutedRef.current = muted;
    applyMuteState(playerRef.current);
  }, [applyMuteState, muted]);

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
            autoplay: 0,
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
              applyMuteState(event.target);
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
                if (loopSongRef.current) {
                  // Repeat one: seek back to the start and keep the song
                  // playing without changing tracks or flashing paused.
                  wantsPlayRef.current = true;
                  try {
                    event.target.seekTo(0, true);
                    event.target.playVideo();
                  } catch {
                    // Fall back to reloading the same video if seeking fails.
                    switchTrack(trackIndexRef.current);
                  }
                  return;
                }
                // Queue order: advance to the next playlist track (wraps).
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
  }, [applyMuteState, switchTrack]);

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
      applyMuteState(player);
      player.playVideo();
    } catch {
      // The state change listener will reflect whatever YouTube decides.
    }
  };

  const expand = () => {
    focusAfterToggleRef.current = true;
    onOpenChange(true);
    resumePlayback();
  };

  const collapse = () => {
    focusAfterToggleRef.current = true;
    onOpenChange(false);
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
      applyMuteState(player);
      player.playVideo();
    }
  };

  const toggleLoopSong = () => {
    const next = !loopSongRef.current;
    loopSongRef.current = next;
    setLoopSong(next);
    persistLoopSong(next);
  };

  // Let the room header toggle playback without opening the player card.
  useImperativeHandle(ref, () => ({ togglePlayback }));

  const ready = status === "ready";
  // Collapsed tiles show the pixel-art cover until playback actually starts;
  // once playing, the live YouTube embed stays visible inside the icon too.
  const embedVisible = expanded || playing;
  const compactSlide =
    "transition-transform duration-[520ms] ease-[cubic-bezier(0.4,0,0.2,1)] will-change-transform motion-reduce:transition-none";

  return (
    <div className="relative" data-testid="people-music-player">
      <section
        aria-label={`Music player: ${track.title} by ${track.artist}`}
        data-expanded={expanded}
        data-playing={playing}
        data-loop={loopSong ? "on" : "off"}
        data-track-index={trackIndex}
        className={`people-glass-icon pointer-events-auto relative flex flex-col overflow-hidden text-white transition-[width,height] duration-300 ease-out ${
          expanded
            ? "w-[22rem] max-w-[calc(100vw-1.5rem)] rounded-[2rem]"
            : "size-[5.5rem] shrink-0 rounded-[1.625rem] md:size-[8.25rem] md:rounded-[2.25rem]"
        }`}
      >
        {/* Glassy sheen + translucent inner border */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.08] via-transparent to-white/[0.03]"
        />

        {expanded && (
          <header className="relative flex items-center gap-2.5 px-3 pt-2.5 pb-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/35 bg-white/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38)]">
              <NoteIcon />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[9px] leading-none font-semibold tracking-[0.22em] text-white/80 uppercase">
                Now playing
              </p>
              <p className="mt-1 truncate text-[13px] leading-tight font-semibold text-white/95">
                {track.title}
              </p>
            </div>
            <Equalizer playing={playing} />
            <button
              type="button"
              onClick={toggleLoopSong}
              aria-pressed={loopSong}
              aria-label={loopSong ? "Stop looping this song" : "Loop this song"}
              title={loopSong ? "Looping this song — click to stop" : "Loop this song"}
              className={`relative flex size-7 shrink-0 items-center justify-center rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
                loopSong
                  ? "border-[#7ce7ff]/70 bg-[#7ce7ff]/20 text-white shadow-[0_0_12px_rgba(124,231,255,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] hover:border-[#a9efff] hover:bg-[#7ce7ff]/30"
                  : "border-white/35 bg-white/10 text-white/90 hover:border-white/55 hover:bg-white/25 hover:text-white"
              }`}
            >
              <RepeatIcon />
              {loopSong && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 bottom-0 text-[8px] leading-none font-bold"
                >
                  1
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={collapse}
              aria-label="Collapse music player"
              title="Collapse player"
              className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/35 bg-white/10 text-white/90 transition hover:border-white/55 hover:bg-white/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
            >
              <MinimizeIcon />
            </button>
          </header>
        )}

        {/* The official YouTube embed stays mounted in every state. In the
            compact tile the pixel-art cover slides out left when playback
            starts while the live video slides in from the right; pausing
            reverses the slide back to the icon. */}
        <div
          inert={!expanded || undefined}
          aria-hidden={!embedVisible || undefined}
          className={
            expanded
              ? "relative mx-2.5 overflow-hidden rounded-2xl border border-white/30 bg-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.3),inset_0_0_0_1px_rgba(255,255,255,0.06)]"
              : "people-icon-picture bg-black"
          }
        >
          <div
            className={
              expanded
                ? "relative aspect-video w-full"
                : `absolute inset-0 ${compactSlide} ${
                    playing ? "translate-x-0" : "translate-x-[105%]"
                  }`
            }
          >
            <div
              className={
                expanded
                  ? "absolute inset-0"
                  : "absolute top-1/2 left-1/2 aspect-video h-full w-auto -translate-x-1/2 -translate-y-1/2"
              }
            >
              <div
                ref={mountRef}
                className="absolute inset-0 h-full w-full [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0"
              />
              {status === "loading" && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#11151c] text-white/55">
                  <Equalizer playing={false} />
                  {expanded && (
                    <span className="text-[10px] font-medium tracking-[0.18em] uppercase">
                      Tuning in…
                    </span>
                  )}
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

          {!expanded && (
            <span
              aria-hidden="true"
              data-testid="people-music-cover"
              className={`absolute inset-0 bg-black ${compactSlide} ${
                playing ? "-translate-x-[105%]" : "translate-x-0"
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-contain bg-center bg-no-repeat"
                style={{ backgroundImage: "url('/music-icon.png')" }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/10 via-transparent to-black/20"
              />
            </span>
          )}
        </div>

        {expanded && (
          <div className="relative flex items-center gap-3 px-3 pt-2.5 pb-3">
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => switchTrack(trackIndex - 1)}
                disabled={!ready}
                aria-label="Previous track"
                title="Previous track"
                className="flex size-8 items-center justify-center rounded-full border border-white/35 bg-white/10 text-white/90 transition hover:border-white/55 hover:bg-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-not-allowed disabled:opacity-40"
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
                className="flex size-8 items-center justify-center rounded-full border border-white/35 bg-white/10 text-white/90 transition hover:border-white/55 hover:bg-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <NextIcon />
              </button>
            </div>

            <div className="min-w-0 flex-1 text-right">
              <p className="truncate text-xs font-semibold text-white/95">
                {track.title}
              </p>
              <p className="mt-0.5 truncate text-[10px] text-white/70">
                {track.artist}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <span className="rounded-full border border-white/30 bg-white/10 px-2 py-0.5 text-[9px] font-medium tabular-nums text-white/80">
                {trackIndex + 1}/{PLAYLIST.length}
              </span>
              <a
                href={`https://www.youtube.com/watch?v=${track.id}`}
                target="_blank"
                rel="noreferrer"
                aria-label="Open this video on YouTube"
                title="Open on YouTube"
                className="flex size-7 items-center justify-center rounded-full text-white/75 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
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
        )}

        {!expanded && (
          <button
            ref={expandButtonRef}
            type="button"
            onClick={expand}
            aria-label="Expand music player"
            title="Open player"
            className="absolute inset-0 z-30 cursor-pointer rounded-[1.625rem] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/80 md:rounded-[2.25rem]"
          />
        )}
      </section>
    </div>
  );
});

export default PeopleMusicPlayer;
