"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { RELATION_LABEL, lookForPerson, type Person } from "../lib/people";
import { createPortrait, type Portrait } from "../lib/room/world";

interface PersonProfileProps {
  person: Person;
  onClose: () => void;
  /** Present only when this is the visitor's own chibi. */
  onEdit?: (trigger: HTMLButtonElement) => void;
  /** Present only when this is the visitor's own chibi. */
  onRemove?: () => Promise<void>;
  /** Origin geometry for the People portal expansion transition. */
  overlayStyle?: CSSProperties;
  /** True while the profile is collapsing back to its origin icon. */
  closing?: boolean;
  /** Only the Chibi Editor icon entry animates; in-room chibi clicks stay instant. */
  animated?: boolean;
}

/** Full-screen profile shown when a character is clicked in the space. */
export default function PersonProfile({
  person,
  onClose,
  onEdit,
  onRemove,
  overlayStyle,
  closing = false,
  animated = false,
}: PersonProfileProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const look = useMemo(() => lookForPerson(person), [person]);
  const accent = look.outfit;
  const isOwn = Boolean(onEdit || onRemove);

  // Esc closes the profile.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    backRef.current?.focus();
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Rotating 3D portrait of the same character.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let portrait: Portrait;
    try {
      portrait = createPortrait(canvas, look);
    } catch {
      return;
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        portrait.resize(rect.width, rect.height);
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    let raf = 0;
    let last = 0;
    const frame = (time: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (time - last) / 1000) : 0.016;
      last = time;
      if (document.hidden) return;
      portrait.render(dt);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      portrait.dispose();
    };
  }, [look]);

  const handleRemove = async () => {
    if (!onRemove) return;
    setRemoving(true);
    setRemoveError(null);
    try {
      await onRemove();
    } catch (error) {
      setRemoveError(
        error instanceof Error ? error.message : "Couldn't remove your chibi.",
      );
      setRemoving(false);
      setConfirming(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={person.name}
      style={animated ? overlayStyle : undefined}
      className={`${
        animated
          ? closing
            ? "room-app-leave"
            : "room-app-enter"
          : ""
      } fixed inset-0 z-[900] flex flex-col overflow-y-auto bg-[#070a0f] font-sans text-white`.trim()}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(55% 55% at 30% 45%, ${accent}2e, transparent 70%), radial-gradient(45% 45% at 82% 18%, rgba(123,108,255,0.16), transparent 70%)`,
        }}
      />

      <header className="relative flex shrink-0 items-center justify-between px-5 py-4 sm:px-10 sm:py-7">
        <button
          ref={backRef}
          type="button"
          onClick={onClose}
          className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/80 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
        >
          <span aria-hidden="true">←</span>
          Back to the space
        </button>
      </header>

      <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-6 px-6 py-6 sm:flex-row sm:gap-16 sm:px-10">
        <div className="relative h-60 w-60 shrink-0 sm:h-[28rem] sm:w-[28rem]">
          <div
            aria-hidden="true"
            className="absolute inset-6 rounded-full blur-3xl"
            style={{ background: `${accent}26` }}
          />
          <canvas
            ref={canvasRef}
            aria-label={`3D portrait of ${person.name}`}
            className="relative h-full w-full"
          />
        </div>

        <div className="max-w-xl text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <span
              className="inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-medium tracking-[0.2em] uppercase"
              style={{
                borderColor: `${accent}66`,
                backgroundColor: `${accent}1a`,
                color: accent,
              }}
            >
              {person.host ? "Host" : RELATION_LABEL[person.relation]}
            </span>
            {isOwn && (
              <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold tracking-[0.2em] text-white/70 uppercase">
                Your chibi
              </span>
            )}
          </div>

          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:mt-5 sm:text-6xl">
            {person.name}
          </h1>

          {person.age !== null && (
            <p className="mt-3 text-sm text-white/45">{person.age} years old</p>
          )}

          {person.note ? (
            <p className="mt-5 text-lg leading-relaxed text-white/75 sm:mt-7 sm:text-xl">
              {person.note}
            </p>
          ) : (
            <p className="mt-5 text-lg leading-relaxed text-white/35 italic sm:mt-7 sm:text-xl">
              No fun fact shared yet.
            </p>
          )}

          {isOwn && (
            <div className="mt-7 flex flex-col items-center gap-3 sm:items-start">
              {!confirming ? (
                <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-start">
                  {onEdit && (
                    <button
                      type="button"
                      onClick={(event) => onEdit?.(event.currentTarget)}
                      className="rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-medium text-white transition hover:border-white/35 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
                    >
                      Edit chibi
                    </button>
                  )}
                  {onRemove && (
                    <button
                      type="button"
                      onClick={() => setConfirming(true)}
                      className="rounded-full border border-rose-300/25 px-5 py-2.5 text-sm font-medium text-rose-100/80 transition hover:border-rose-300/50 hover:bg-rose-500/15 hover:text-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200/60"
                    >
                      Remove chibi
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-start">
                  <span className="text-sm text-white/65">
                    Remove your chibi from the space?
                  </span>
                  <button
                    type="button"
                    onClick={handleRemove}
                    disabled={removing}
                    className="rounded-full border border-rose-400/50 bg-rose-500/25 px-5 py-2 text-sm font-medium text-rose-50 transition hover:bg-rose-500/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200/60 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {removing ? "Removing…" : "Yes, remove"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    disabled={removing}
                    className="rounded-full border border-white/15 px-5 py-2 text-sm text-white/75 transition hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </div>
              )}
              {removeError && (
                <p role="alert" className="text-sm text-rose-200">
                  {removeError}
                </p>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="relative shrink-0 px-6 pb-6 text-center text-xs text-white/30">
        Press Esc to go back to the space
      </footer>
    </div>
  );
}
