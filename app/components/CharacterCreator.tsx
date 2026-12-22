"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  RELATION_LABEL,
  RELATIONS,
  type Relation,
} from "../lib/people";
import {
  GENDER_LABEL,
  lookFromSeed,
  type Gender,
} from "../lib/room/look";
import { createPortrait, type Portrait } from "../lib/room/world";
import {
  FUN_FACT_MAX,
  NAME_MAX,
  randomSeed,
  type OwnChibi,
} from "../lib/visitor";

interface CharacterCreatorProps {
  mode: "create" | "edit";
  /** Existing data when editing. */
  initial?: OwnChibi;
  onCancel: () => void;
  onSaved: (chibi: OwnChibi, mode: "create" | "edit") => void;
}

/** Full-screen registration form: four fields plus a live random chibi. */
export default function CharacterCreator({
  mode,
  initial,
  onCancel,
  onSaved,
}: CharacterCreatorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const portraitRef = useRef<Portrait | null>(null);

  const [name, setName] = useState(initial?.name ?? "");
  const [relation, setRelation] = useState<Relation | "">(
    initial?.relation ?? "",
  );
  const [funFact, setFunFact] = useState(initial?.funFact ?? "");
  const [gender, setGender] = useState<Gender>(initial?.gender ?? "male");
  // A fresh seed per new chibi; editing keeps the seed so the look only
  // changes when the gender toggle changes.
  const [seed] = useState(() => initial?.seed ?? randomSeed());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const look = useMemo(() => lookFromSeed(seed, gender), [seed, gender]);
  const accent = look.outfit;
  const lookRef = useRef(look);

  useEffect(() => {
    lookRef.current = look;
  }, [look]);

  // Mount the preview once; gender toggles swap the rig in place.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let portrait: Portrait;
    try {
      portrait = createPortrait(canvas, lookRef.current);
    } catch {
      return;
    }
    portraitRef.current = portrait;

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
      portraitRef.current = null;
    };
  }, []);

  useEffect(() => {
    portraitRef.current?.setLook(look);
  }, [look]);

  // Esc cancels the form (and stops the space's own Esc handler).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || saving) return;
      event.stopPropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel, saving]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Please enter your name.");
      return;
    }
    if (!relation) {
      setError("Pick how you're connected to Mainak.");
      return;
    }

    setSaving(true);
    setError(null);

    const payload =
      mode === "create"
        ? { name: trimmedName, relation, funFact: funFact.trim(), gender, seed }
        : { name: trimmedName, relation, funFact: funFact.trim(), gender };

    try {
      const response = await fetch(
        mode === "create" ? "/api/people" : "/api/people/me",
        {
          method: mode === "create" ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          cache: "no-store",
        },
      );
      const data = (await response.json().catch(() => null)) as {
        chibi?: OwnChibi;
        error?: string;
      } | null;
      if (!response.ok || !data?.chibi) {
        throw new Error(data?.error || "Something went wrong. Please try again.");
      }
      onSaved(data.chibi, mode);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.",
      );
      setSaving(false);
    }
  };

  const fieldClass =
    "mt-2 w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-base text-white placeholder:text-white/25 transition focus:border-white/45 focus:bg-white/8 focus:outline-none";
  const labelClass =
    "block text-[11px] font-medium tracking-[0.2em] text-white/50 uppercase";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "create" ? "Create your chibi" : "Edit your chibi"}
      className="fixed inset-0 z-[950] flex flex-col overflow-y-auto bg-[#070a0f] font-sans text-white"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(50% 50% at 28% 45%, ${accent}2e, transparent 70%), radial-gradient(45% 45% at 82% 18%, rgba(123,108,255,0.16), transparent 70%)`,
        }}
      />

      <header className="relative flex shrink-0 items-center justify-between px-5 py-4 sm:px-10 sm:py-7">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/80 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span aria-hidden="true">←</span>
          Cancel
        </button>
        <span className="text-[11px] tracking-[0.28em] text-white/35 uppercase">
          {mode === "create" ? "Join the space" : "Edit your chibi"}
        </span>
      </header>

      <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-8 px-6 py-6 sm:flex-row sm:gap-16 sm:px-10">
        <div className="flex shrink-0 flex-col items-center gap-4">
          <div className="relative h-60 w-60 sm:h-[26rem] sm:w-[26rem]">
            <div
              aria-hidden="true"
              className="absolute inset-6 rounded-full blur-3xl transition-colors"
              style={{ background: `${accent}26` }}
            />
            <canvas
              ref={canvasRef}
              aria-label="Preview of your chibi"
              className="relative h-full w-full"
            />
          </div>
          <p className="max-w-xs text-center text-xs leading-relaxed text-white/40">
            Your look is generated for you. Gender only guides how your chibi is
            styled.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="w-full max-w-md space-y-5 text-left"
          noValidate
        >
          <div>
            <label htmlFor="chibi-name" className={labelClass}>
              Your Name
            </label>
            <input
              id="chibi-name"
              name="name"
              type="text"
              required
              autoFocus
              autoComplete="name"
              maxLength={NAME_MAX}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Aarav Sharma"
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="chibi-relation" className={labelClass}>
              Your Connection to Mainak
            </label>
            <select
              id="chibi-relation"
              name="relation"
              required
              value={relation}
              onChange={(event) =>
                setRelation(event.target.value as Relation | "")
              }
              className={`${fieldClass} appearance-none ${relation ? "" : "text-white/35"}`}
            >
              <option value="" disabled className="bg-[#0f131a] text-white/40">
                How do you know Mainak?
              </option>
              {RELATIONS.map((option) => (
                <option
                  key={option}
                  value={option}
                  className="bg-[#0f131a] text-white"
                >
                  {RELATION_LABEL[option]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="chibi-fun-fact" className={labelClass}>
                A Fun Fact About You
              </label>
              <span className="text-[11px] text-white/30 tabular-nums">
                {funFact.length}/{FUN_FACT_MAX}
              </span>
            </div>
            <textarea
              id="chibi-fun-fact"
              name="funFact"
              rows={3}
              maxLength={FUN_FACT_MAX}
              value={funFact}
              onChange={(event) => setFunFact(event.target.value)}
              placeholder="e.g. I once biked 200 km for a plate of momos."
              className={`${fieldClass} resize-none leading-relaxed`}
            />
          </div>

          <div role="group" aria-labelledby="chibi-gender-label">
            <span id="chibi-gender-label" className={labelClass}>
              Gender
            </span>
            <div className="mt-2 inline-flex rounded-full border border-white/15 bg-white/5 p-1">
              {(["male", "female"] as const).map((option) => {
                const active = gender === option;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGender(option)}
                    className={`min-w-24 rounded-full px-5 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 ${
                      active
                        ? "bg-white text-[#0b0f16] shadow"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    {GENDER_LABEL[option]}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-white/40">
              Only used to style your chibi. It never appears on your profile.
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#0b0f16] transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving
                ? mode === "create"
                  ? "Adding you…"
                  : "Saving…"
                : mode === "create"
                  ? "Add me to the space"
                  : "Save changes"}
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="rounded-full border border-white/15 px-5 py-3 text-sm text-white/70 transition hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      </main>

      <footer className="relative shrink-0 px-6 pb-6 text-center text-xs text-white/30">
        Press Esc to go back
      </footer>
    </div>
  );
}
