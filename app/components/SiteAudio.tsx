"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";

export interface BgmTrack {
  id: string;
  title: string;
  src: string;
}

/**
 * Background lofi soundtrack. Two CC0 instrumentals by HoliznaCC0 (Free Music
 * Archive, CC0 1.0) plus four lofi tracks from Pixabay Music (Pixabay Content
 * License; Zephira Music and Velario Music). See public/music/CREDITS.md.
 * One track is picked at random per page load and looped as the People-space
 * background soundtrack. Nothing here ever plays on the retro 95 desktop.
 */
export const BGM_TRACKS: readonly BgmTrack[] = [
  { id: "snow-drift", title: "Snow Drift", src: "/music/snow-drift.mp3" },
  { id: "city-lights", title: "City Lights", src: "/music/city-lights.mp3" },
  { id: "lofi-pop", title: "Lofi Pop", src: "/music/lofi-pop.mp3" },
  { id: "blues-lofi", title: "Blues Lofi", src: "/music/blues-lofi.mp3" },
  { id: "chill-lofi", title: "Chill Lofi", src: "/music/chill-lofi.mp3" },
  {
    id: "lofi-relaxing",
    title: "Lofi Relaxing",
    src: "/music/lofi-relaxing.mp3",
  },
] as const;

/** localStorage key for the site-wide mute preference ("1" = muted). */
const MUTE_STORAGE_KEY = "mdey-audio-muted";
/** Retired per-soundtrack on/off preference from before site-wide mute. */
const LEGACY_BGM_KEY = "mdey-bgm";
const TARGET_VOLUME = 0.4;
const DROP_FADE_IN_MS = 1800;
const RESUME_FADE_IN_MS = 600;
const PAUSE_FADE_OUT_MS = 280;
/** Pause after the music player stops before the soundtrack resumes (ms). */
const PLAYER_RESUME_DELAY_MS = 4000;

/** Speaker glyph shared by the room header toggle and the page chips. */
export function AudioSpeakerGlyph({
  muted,
  className = "",
}: {
  muted: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-audio-glyph={muted ? "muted" : "on"}
      className={`audio-speaker-glyph size-5 ${className}`}
    >
      <path d="M4 9.4h3.1l4-3.3v11.8l-4-3.3H4z" />
      {muted ? (
        <path d="m15 9.5 5 5M20 9.5l-5 5" />
      ) : (
        <>
          <path d="M14.3 9.2a4.2 4.2 0 0 1 0 5.6" />
          <path d="M16.8 6.8a7.8 7.8 0 0 1 0 10.4" />
        </>
      )}
    </svg>
  );
}

interface SiteAudioContextValue {
  /** Site-wide mute: silences the soundtrack, music player and room chimes. */
  muted: boolean;
  /** True once background music has been started during this page load. */
  unlocked: boolean;
  /** True while the soundtrack audio element is actually playing. */
  playing: boolean;
  /** True while the room's music player is playing and BGM is yielding to it. */
  suppressedByPlayer: boolean;
  /** True when the browser blocked soundtrack playback until the next click. */
  blocked: boolean;
  trackIndex: number | null;
  /** Call synchronously from the Mainak drop click/pointer gesture. */
  startFromDrop: () => void;
  /** Flip the site-wide mute (persisted across visits). */
  toggleMute: () => void;
  /** Preload and randomly pick a track as soon as the People room mounts. */
  prepare: () => void;
  /** Called by the People room while its YouTube music player is playing. */
  setPlayerSuppressed: (suppressed: boolean) => void;
}

const SiteAudioContext = createContext<SiteAudioContextValue | null>(null);

export function useSiteAudio(): SiteAudioContextValue {
  const value = useContext(SiteAudioContext);
  if (!value) {
    throw new Error("useSiteAudio must be used inside <SiteAudioProvider>");
  }
  return value;
}

function clampVolume(value: number) {
  return Math.max(0, Math.min(1, value));
}

function persistMuted(value: boolean) {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, value ? "1" : "0");
  } catch {
    // Storage can be unavailable (private mode); the in-memory state still works.
  }
}

function readStoredMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function SiteAudioProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The retro 95 desktop and the admin area never play background music.
  const routeAllowed = pathname !== "/" && !pathname.startsWith("/admin");

  const [muted, setMuted] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [suppressedByPlayer, setSuppressedByPlayer] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [trackIndex, setTrackIndex] = useState<number | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(false);
  const unlockedRef = useRef(false);
  const suppressedRef = useRef(false);
  const routeAllowedRef = useRef(routeAllowed);
  const trackIndexRef = useRef<number | null>(null);
  const preparePendingRef = useRef(false);
  const playPendingRef = useRef(false);
  const pendingFadeInMsRef = useRef<number | null>(null);
  const fadeRafRef = useRef<number | null>(null);
  const fadeTokenRef = useRef(0);
  const fadeTargetRef = useRef<number | null>(null);
  const applyDesiredRef = useRef<() => void>(() => {});
  /** Pending grace period before BGM resumes after the music player stops. */
  const playerResumeTimerRef = useRef<number | null>(null);

  const clearPlayerResumeTimer = useCallback(() => {
    if (playerResumeTimerRef.current === null) return;
    window.clearTimeout(playerResumeTimerRef.current);
    playerResumeTimerRef.current = null;
  }, []);

  const cancelFade = useCallback(() => {
    fadeTokenRef.current += 1;
    if (fadeRafRef.current !== null) {
      window.cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
    fadeTargetRef.current = null;
  }, []);

  const shouldPlayNow = useCallback(() => {
    return (
      unlockedRef.current &&
      routeAllowedRef.current &&
      !suppressedRef.current
    );
  }, []);

  /**
   * Interpolate the audio element's volume to `target`. The guard is checked
   * on every frame so a fade is abandoned as soon as the desired state flips.
   */
  const fadeTo = useCallback(
    (
      target: number,
      durationMs: number,
      guard: () => boolean,
      onDone: () => void,
    ) => {
      const audio = audioRef.current;
      if (!audio) return;
      cancelFade();
      const token = fadeTokenRef.current;
      const from = audio.volume;
      const to = clampVolume(target);

      if (durationMs <= 0 || Math.abs(to - from) < 0.001) {
        audio.volume = to;
        if (guard()) onDone();
        return;
      }

      fadeTargetRef.current = to;
      // Use the first animation frame's timestamp as the start so a frame
      // timestamp earlier than performance.now() can never push progress
      // negative (which would briefly raise the volume).
      let startedAt: number | null = null;
      const step = (now: number) => {
        if (token !== fadeTokenRef.current) return;
        if (!guard()) {
          fadeRafRef.current = null;
          fadeTargetRef.current = null;
          return;
        }
        if (startedAt === null) startedAt = now;
        const progress = Math.min(
          1,
          Math.max(0, (now - startedAt) / durationMs),
        );
        audio.volume = clampVolume(from + (to - from) * progress);
        if (progress < 1) {
          fadeRafRef.current = window.requestAnimationFrame(step);
        } else {
          fadeRafRef.current = null;
          fadeTargetRef.current = null;
          onDone();
        }
      };
      fadeRafRef.current = window.requestAnimationFrame(step);
    },
    [cancelFade],
  );

  const ensureTrack = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return null;
    if (trackIndexRef.current === null) {
      const picked = Math.floor(Math.random() * BGM_TRACKS.length);
      trackIndexRef.current = picked;
      setTrackIndex(picked);
    }
    const track = BGM_TRACKS[trackIndexRef.current];
    if (audio.dataset.trackSrc !== track.src) {
      audio.dataset.trackSrc = track.src;
      audio.src = track.src;
      audio.volume = 0;
    }
    return track;
  }, []);

  /**
   * Bring the audio element in line with the desired state: start or resume
   * playback and fade in, or fade out and pause. Mute is independent (handled
   * by `audio.muted`), so muting never changes playback state. Safe to call
   * repeatedly.
   */
  const applyDesired = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!shouldPlayNow()) {
      pendingFadeInMsRef.current = null;
      setBlocked(false);
      cancelFade();
      if (audio.paused) {
        if (audio.volume !== 0) audio.volume = 0;
        return;
      }
      if (audio.volume <= 0.001) {
        audio.volume = 0;
        audio.pause();
        return;
      }
      fadeTo(
        0,
        PAUSE_FADE_OUT_MS,
        () => !shouldPlayNow(),
        () => {
          if (audioRef.current !== audio) return;
          audio.volume = 0;
          audio.pause();
        },
      );
      return;
    }

    ensureTrack();

    const startFadeIn = () => {
      if (!shouldPlayNow()) {
        applyDesiredRef.current();
        return;
      }
      if (fadeTargetRef.current === TARGET_VOLUME) {
        pendingFadeInMsRef.current = null;
        return;
      }
      cancelFade();
      const fadeMs = pendingFadeInMsRef.current ?? RESUME_FADE_IN_MS;
      pendingFadeInMsRef.current = null;
      if (audio.volume >= TARGET_VOLUME - 0.001) {
        audio.volume = TARGET_VOLUME;
        return;
      }
      fadeTo(
        TARGET_VOLUME,
        fadeMs,
        () => shouldPlayNow(),
        () => {
          if (audioRef.current === audio) audio.volume = TARGET_VOLUME;
        },
      );
    };

    if (audio.paused) {
      if (playPendingRef.current) return;
      playPendingRef.current = true;
      let result: Promise<void>;
      try {
        result = audio.play();
      } catch {
        playPendingRef.current = false;
        pendingFadeInMsRef.current = null;
        setBlocked(true);
        return;
      }
      result
        .then(() => {
          playPendingRef.current = false;
          setBlocked(false);
          startFadeIn();
        })
        .catch((error: unknown) => {
          playPendingRef.current = false;
          pendingFadeInMsRef.current = null;
          if ((error as { name?: string } | null)?.name === "AbortError") {
            return;
          }
          setBlocked(true);
        });
      return;
    }

    setBlocked(false);
    startFadeIn();
  }, [cancelFade, ensureTrack, fadeTo, shouldPlayNow]);

  useEffect(() => {
    applyDesiredRef.current = applyDesired;
  }, [applyDesired]);

  // One looping audio element lives for the whole page load, so playback
  // survives client-side route changes between the People space and apps.
  useEffect(() => {
    const audio = new Audio();
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    audio.muted = mutedRef.current;
    const handlePlay = () => setPlaying(true);
    const handlePause = () => setPlaying(false);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audioRef.current = audio;

    if (preparePendingRef.current) {
      preparePendingRef.current = false;
      ensureTrack();
    }

    return () => {
      cancelFade();
      audio.pause();
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audioRef.current = null;
    };
  }, [cancelFade, ensureTrack]);

  // Restore the site-wide mute preference. Deferred one tick so the hydrated
  // markup matches the server before applying the stored value.
  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_BGM_KEY);
    } catch {
      // Storage can be unavailable; nothing to clean up.
    }
    if (!readStoredMuted()) return;
    const timer = window.setTimeout(() => {
      mutedRef.current = true;
      setMuted(true);
      if (audioRef.current) audioRef.current.muted = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Leaving or entering the 95 desktop / admin flips route permission.
  // applyDesired drives the external audio element, so it runs on the next
  // animation frame rather than synchronously inside the effect body.
  useEffect(() => {
    routeAllowedRef.current = routeAllowed;
    const frame = window.requestAnimationFrame(() => applyDesired());
    return () => window.cancelAnimationFrame(frame);
  }, [applyDesired, routeAllowed]);

  // React to unlock and music-player suppression changes.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => applyDesired());
    return () => window.cancelAnimationFrame(frame);
  }, [applyDesired, suppressedByPlayer, unlocked]);

  // If a browser blocked an automatic resume, retry from the next click or
  // key press. The soundtrack was already unlocked by the Mainak drop, so this
  // never starts music from a random click uninvited.
  useEffect(() => {
    if (!blocked || !unlocked || !routeAllowed) return;
    const retry = () => applyDesired();
    window.addEventListener("pointerdown", retry, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", retry, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", retry, { capture: true });
      window.removeEventListener("keydown", retry, { capture: true });
    };
  }, [applyDesired, blocked, routeAllowed, unlocked]);

  const prepare = useCallback(() => {
    // Child effects run before the provider's mount effect on a hard load of
    // /people; remember the request until the audio element exists.
    if (!audioRef.current) {
      preparePendingRef.current = true;
      return;
    }
    ensureTrack();
  }, [ensureTrack]);

  const startFromDrop = useCallback(() => {
    if (!routeAllowedRef.current) return;
    if (!audioRef.current) return;
    unlockedRef.current = true;
    setUnlocked(true);
    pendingFadeInMsRef.current = DROP_FADE_IN_MS;
    applyDesired();
  }, [applyDesired]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    persistMuted(next);
    if (audioRef.current) audioRef.current.muted = next;
  }, []);

  const setPlayerSuppressed = useCallback(
    (next: boolean) => {
      if (next) {
        // The music player started: suppress immediately and cancel any
        // pending resume grace period.
        clearPlayerResumeTimer();
        if (suppressedRef.current) return;
        suppressedRef.current = true;
        setSuppressedByPlayer(true);
        return;
      }
      // The music player stopped: if the soundtrack is currently yielding,
      // wait out a short pause before resuming. Starting the player again (or
      // its next track beginning) cancels this timer above.
      if (!suppressedRef.current) return;
      if (playerResumeTimerRef.current !== null) return;
      playerResumeTimerRef.current = window.setTimeout(() => {
        playerResumeTimerRef.current = null;
        suppressedRef.current = false;
        setSuppressedByPlayer(false);
      }, PLAYER_RESUME_DELAY_MS);
    },
    [clearPlayerResumeTimer],
  );

  // Never let a pending grace period fire after the provider unmounts.
  useEffect(() => clearPlayerResumeTimer, [clearPlayerResumeTimer]);

  const value = useMemo<SiteAudioContextValue>(
    () => ({
      muted,
      unlocked,
      playing,
      suppressedByPlayer,
      blocked,
      trackIndex,
      startFromDrop,
      toggleMute,
      prepare,
      setPlayerSuppressed,
    }),
    [
      blocked,
      muted,
      playing,
      prepare,
      setPlayerSuppressed,
      startFromDrop,
      suppressedByPlayer,
      toggleMute,
      trackIndex,
      unlocked,
    ],
  );

  return (
    <SiteAudioContext.Provider value={value}>
      {children}
      <span
        hidden
        aria-hidden="true"
        data-site-audio
        data-muted={muted}
        data-unlocked={unlocked}
        data-playing={playing}
        data-suppressed={suppressedByPlayer}
        data-blocked={blocked}
        data-track={trackIndex === null ? "" : BGM_TRACKS[trackIndex].id}
      />
    </SiteAudioContext.Provider>
  );
}
