"use client";

import { useEffect, useRef } from "react";
import { RARITY_LABEL, RELATION_LABEL, type Person } from "../lib/people";
import { lookFromSeed, rarityColor } from "../lib/room/character";
import { createPortrait, type Portrait } from "../lib/room/world";

interface PersonProfileProps {
  person: Person;
  onClose: () => void;
}

/** Full-screen profile shown when a character is clicked in the space. */
export default function PersonProfile({ person, onClose }: PersonProfileProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);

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
      portrait = createPortrait(
        canvas,
        lookFromSeed(person.seed, person.rarity),
      );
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
  }, [person.seed, person.rarity]);

  const accent = rarityColor(person.rarity);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={person.name}
      className="fixed inset-0 z-[900] flex flex-col overflow-y-auto bg-[#070a0f] font-sans text-white"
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
        <span className="hidden text-[11px] tracking-[0.28em] text-white/35 uppercase sm:block">
          People of mdeyOS
        </span>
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
              {RELATION_LABEL[person.relation]}
            </span>
            <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold tracking-[0.2em] text-white/70 uppercase">
              {RARITY_LABEL[person.rarity]}
            </span>
          </div>

          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:mt-5 sm:text-6xl">
            {person.name}
          </h1>

          <div
            className="mt-4 flex items-center justify-center gap-1.5 text-2xl sm:justify-start"
            aria-label={`${person.rarity} out of 5 stars`}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <span
                key={n}
                aria-hidden="true"
                style={n <= person.rarity ? { color: accent } : undefined}
                className={n <= person.rarity ? "" : "text-white/15"}
              >
                ★
              </span>
            ))}
          </div>

          {person.age !== null && (
            <p className="mt-3 text-sm text-white/45">{person.age} years old</p>
          )}

          <p className="mt-5 text-lg leading-relaxed text-white/75 sm:mt-7 sm:text-xl">
            {person.note}
          </p>
        </div>
      </main>

      <footer className="relative shrink-0 px-6 pb-6 text-center text-xs text-white/30">
        Press Esc to go back to the space
      </footer>
    </div>
  );
}
