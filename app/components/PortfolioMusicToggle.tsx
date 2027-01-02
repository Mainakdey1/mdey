"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSiteAudio } from "./SiteAudio";
import {
  disableFarmAudio,
  enableFarmAudio,
  isFarmAudioPlaying,
  playFarmSfx,
  startFarmSfx,
  stopFarmSfx,
} from "../lib/farmAudio";

function SpeakerGlyph({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      className="sd-music-toggle__icon"
    >
      <path
        d="M1.5 6.2h2.2L7 3.2v9.6L3.7 9.8H1.5z"
        fill="currentColor"
        stroke="#2a180b"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {on ? (
        <>
          <path
            d="M9.5 5.6c.9.6.9 4.2 0 4.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M11.6 3.8c1.9 1.3 1.9 7.1 0 8.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      ) : (
        <path
          d="M9.8 5.8l3.8 4.4M13.6 5.8l-3.8 4.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

/**
 * Nav music toggle for the Stardew portfolio.
 *
 * On every fresh load the page tries to autoplay "Spring Morning" (Ogg with an
 * AAC/M4A fallback for browsers without Vorbis). When the browser blocks
 * unmuted autoplay, the button honestly shows OFF and the track starts on the
 * visitor's first pointerdown / click / touch / key press anywhere on the page
 * — or immediately when they click Music. Once playing, clicking Music is the
 * only thing that stops it, and it stays off until clicked again. UI SFX are
 * constant and independent of this button. The portfolio has its own Music
 * control, so the site-wide mute used by the room/other apps does not silence
 * it; it still pauses the lofi BGM while playing.
 */
export default function PortfolioMusicToggle() {
  const { setPlayerSuppressed } = useSiteAudio();
  // `wanted` = first-gesture auto-start is still pending (true until the
  // visitor explicitly turns the music off).
  const [wanted, setWanted] = useState(true);
  // `playing` = the loop is actually sounding right now (drives the button).
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);

  const wantedRef = useRef(true);
  const playingRef = useRef(false);
  const startingRef = useRef(false);
  const suppressedRef = useRef(false);
  const mountedRef = useRef(false);
  const autoTokenRef = useRef(0);
  const suppressFnRef = useRef(setPlayerSuppressed);

  useEffect(() => {
    suppressFnRef.current = setPlayerSuppressed;
  }, [setPlayerSuppressed]);

  const acquireSuppression = useCallback(() => {
    if (suppressedRef.current) return;
    suppressedRef.current = true;
    suppressFnRef.current(true);
  }, []);

  // Mount: constant SFX listeners, always-on first-gesture retry, autoplay try.
  useEffect(() => {
    mountedRef.current = true;
    startFarmSfx();

    async function tryAutoStart(): Promise<void> {
      if (!wantedRef.current) return;
      if (isFarmAudioPlaying()) return;
      if (document.visibilityState === "hidden") return;
      const token = ++autoTokenRef.current;
      const ok = await enableFarmAudio();
      if (token !== autoTokenRef.current || !mountedRef.current) return;
      if (ok && wantedRef.current) {
        playingRef.current = true;
        setPlaying(true);
        acquireSuppression();
      }
    }

    const onGesture = (event: Event) => {
      const target = event.target;
      // Clicks on the Music button itself are handled by its toggle logic.
      if (target instanceof Element && target.closest("[data-farm-toggle]")) {
        return;
      }
      if (!wantedRef.current) return;
      if (isFarmAudioPlaying()) return;
      // Runs synchronously inside the gesture handler up to audio.play(),
      // which is what browsers require for unmuted playback.
      void tryAutoStart();
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") void tryAutoStart();
    };

    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    window.addEventListener("click", onGesture, true);
    window.addEventListener("touchend", onGesture, true);
    document.addEventListener("visibilitychange", onVisible);
    void tryAutoStart();

    return () => {
      mountedRef.current = false;
      autoTokenRef.current += 1;
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
      window.removeEventListener("click", onGesture, true);
      window.removeEventListener("touchend", onGesture, true);
      document.removeEventListener("visibilitychange", onVisible);
      stopFarmSfx();
      playingRef.current = false;
      disableFarmAudio();
      if (suppressedRef.current) {
        suppressedRef.current = false;
        suppressFnRef.current(false);
      }
    };
  }, [acquireSuppression]);

  const handleToggle = useCallback(async () => {
    if (startingRef.current) return;

    if (playingRef.current) {
      // Turn off: also cancels any pending autoplay / first-gesture wait.
      autoTokenRef.current += 1;
      wantedRef.current = false;
      playingRef.current = false;
      setWanted(false);
      setPlaying(false);
      playFarmSfx("ui-back");
      disableFarmAudio();
      if (suppressedRef.current) {
        suppressedRef.current = false;
        suppressFnRef.current(false);
      }
      return;
    }

    // Not playing (autoplay pending/blocked, or previously off): clicking
    // Music is a user gesture — start the loop immediately.
    startingRef.current = true;
    setStarting(true);
    try {
      wantedRef.current = true;
      autoTokenRef.current += 1;
      const ok = await enableFarmAudio();
      if (!ok) {
        wantedRef.current = false;
        setWanted(false);
        return;
      }
      playingRef.current = true;
      wantedRef.current = true;
      setWanted(true);
      setPlaying(true);
      if (!suppressedRef.current) {
        suppressedRef.current = true;
        suppressFnRef.current(true);
      }
      playFarmSfx("ui-confirm");
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, []);

  const pending = wanted && !playing;
  const label = playing
    ? "Turn off music — Spring Morning"
    : "Turn on music — Spring Morning";
  const title = playing
    ? "Spring Morning · music on — click to turn off"
    : pending
      ? "Play Spring Morning (or click anywhere on the page)"
      : "Play Spring Morning (UI sounds stay on)";

  return (
    <button
      type="button"
      onClick={() => {
        void handleToggle();
      }}
      aria-pressed={playing}
      aria-label={label}
      title={title}
      data-testid="portfolio-music-toggle"
      data-playing={playing ? "true" : "false"}
      data-pending={pending ? "true" : "false"}
      data-farm-toggle=""
      disabled={starting}
      className={`sd-nav__cta sd-nav__cta--ghost sd-music-toggle${
        playing ? " is-on" : ""
      }`}
    >
      <SpeakerGlyph on={playing} />
      <span>Music</span>
    </button>
  );
}
