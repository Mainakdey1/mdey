"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import {
  RELATION_LABEL,
  RELATIONS,
  type Relation,
} from "../lib/people";
import {
  ACCENT_COLORS,
  ACCESSORY_OPTIONS,
  EYE_COLORS,
  GENDER_LABEL,
  HAIR_COLORS,
  HAIR_STYLE_OPTIONS,
  OUTFIT_COLORS,
  PANTS_COLORS,
  SHOE_COLORS,
  SKIN_COLORS,
  lookFromSeed,
  type Gender,
  type Look,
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
  /** Origin geometry for the People portal expansion transition. */
  overlayStyle?: CSSProperties;
  /** True while the portal is collapsing back to the Chibi Editor icon. */
  closing?: boolean;
  /** False when opening from the Your chibi profile (keeps the old instant handoff). */
  animated?: boolean;
}

interface SwatchRowProps {
  name: string;
  label: string;
  value: string;
  options: readonly string[];
  onChange: (color: string) => void;
}

function SwatchRow({ name, label, value, options, onChange }: SwatchRowProps) {
  return (
    <div>
      <span className="block text-[11px] font-medium text-white/55">
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        className="mt-1.5 flex flex-wrap gap-1.5"
      >
        {options.map((color, index) => {
          const active = value === color;
          return (
            <button
              key={color}
              type="button"
              aria-label={`${label} ${index + 1}`}
              aria-pressed={active}
              title={`${label} ${index + 1}`}
              data-testid={`look-${name}-${index}`}
              onClick={() => onChange(color)}
              style={{ backgroundColor: color }}
              className={`size-6 rounded-full border-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
                active
                  ? "border-white ring-2 ring-white/25"
                  : "border-white/15"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

/** Compare every saved field of a chibi look. */
function looksEqual(a: Look, b: Look) {
  return (
    a.skin === b.skin &&
    a.hair === b.hair &&
    a.outfit === b.outfit &&
    a.accent === b.accent &&
    a.pants === b.pants &&
    a.shoe === b.shoe &&
    a.eye === b.eye &&
    a.hairStyle === b.hairStyle &&
    a.accessory === b.accessory &&
    a.cape === b.cape
  );
}

/** Full-screen registration/edit form with live customisable chibi. */
export default function CharacterCreator({
  mode,
  initial,
  onCancel,
  onSaved,
  overlayStyle,
  closing = false,
  animated = true,
}: CharacterCreatorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const portraitRef = useRef<Portrait | null>(null);

  const [name, setName] = useState(initial?.name ?? "");
  const [relation, setRelation] = useState<Relation | "">(
    initial?.relation ?? "",
  );
  const [funFact, setFunFact] = useState(initial?.funFact ?? "");
  const [gender, setGender] = useState<Gender>(initial?.gender ?? "male");
  // A fresh seed per new chibi; it still drives the generated default look
  // and the gender quick-toggle until the look is customised by hand.
  const [seed, setSeed] = useState(() => initial?.seed ?? randomSeed());
  const [look, setLook] = useState<Look>(
    () => initial?.look ?? lookFromSeed(seed, gender),
  );
  // Snapshot of the saved chibi when editing, so Save only unlocks once an
  // actual change has been made and relocks if every field is reverted.
  const [baseline] = useState(() => ({
    name: (initial?.name ?? "").trim(),
    relation: initial?.relation ?? "",
    funFact: (initial?.funFact ?? "").trim(),
    gender: initial?.gender ?? "male",
    look: initial?.look ?? lookFromSeed(seed, gender),
  }));
  const [customized, setCustomized] = useState(mode === "edit");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    mode === "create" ||
    name.trim() !== baseline.name ||
    relation !== baseline.relation ||
    funFact.trim() !== baseline.funFact ||
    gender !== baseline.gender ||
    !looksEqual(look, baseline.look);

  const accent = look.outfit;
  const lookRef = useRef(look);

  useEffect(() => {
    lookRef.current = look;
  }, [look]);

  // Mount the preview once; look edits swap the rig in place.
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

  const updateLook = <K extends keyof Look>(key: K, value: Look[K]) => {
    setLook((current) => ({ ...current, [key]: value }));
    setCustomized(true);
  };

  const chooseGender = (option: Gender) => {
    setGender(option);
    // Until the look has been hand-tuned, the gender toggle simply re-rolls
    // the default seed look. Custom picks are never overwritten by it.
    if (!customized) setLook(lookFromSeed(seed, option));
  };

  const shuffleLook = () => {
    const nextSeed = randomSeed();
    setSeed(nextSeed);
    setLook(lookFromSeed(nextSeed, gender));
    setCustomized(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !dirty) return;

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
        ? {
            name: trimmedName,
            relation,
            funFact: funFact.trim(),
            gender,
            seed,
            look,
          }
        : {
            name: trimmedName,
            relation,
            funFact: funFact.trim(),
            gender,
            look,
          };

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
  const chipClass = (active: boolean) =>
    `rounded-full border px-2.5 py-1 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 ${
      active
        ? "border-white bg-white text-[#0b0f16] shadow"
        : "border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white"
    }`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "create" ? "Create your chibi" : "Edit your chibi"}
      style={animated ? overlayStyle : undefined}
      className={`${
        animated
          ? closing
            ? "room-app-leave"
            : "room-app-enter"
          : ""
      } fixed inset-0 z-[950] flex flex-col overflow-y-auto bg-[#070a0f] font-sans text-white`.trim()}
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

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-5 py-6 sm:px-10">
        <div className="flex flex-col items-center gap-8 lg:flex-row lg:items-start lg:justify-center lg:gap-14">
          <div className="flex shrink-0 flex-col items-center gap-4 lg:sticky lg:top-8">
            <div className="relative h-56 w-56 sm:h-[24rem] sm:w-[24rem]">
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
            <button
              type="button"
              onClick={shuffleLook}
              data-testid="chibi-randomize"
              className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white/80 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5">
                <path
                  d="M4 7h3.2c4.8 0 5.8 10 10.6 10H20m0 0-3-3m3 3-3 3M4 17h3.2c1.3 0 2.4-.8 3.4-2M20 7h-2.2c-1.4 0-2.5.9-3.5 2.2m5.7-2.2-3 3m3-3-3-3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Randomize
            </button>
            <p className="max-w-xs text-center text-xs leading-relaxed text-white/40">
              Pick your colours, hairstyle and accessories. Your chibi is saved
              exactly like this.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="w-full max-w-xl space-y-5 text-left"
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

            <section
              aria-labelledby="chibi-look-label"
              className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.035] p-4"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="chibi-look-label" className={labelClass}>
                  Look
                </h2>
                <span className="text-[11px] text-white/30">
                  {customized ? "Custom look" : "Auto-generated"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                <SwatchRow
                  name="skin"
                  label="Skin"
                  value={look.skin}
                  options={SKIN_COLORS}
                  onChange={(color) => updateLook("skin", color)}
                />
                <SwatchRow
                  name="hair"
                  label="Hair colour"
                  value={look.hair}
                  options={HAIR_COLORS}
                  onChange={(color) => updateLook("hair", color)}
                />
                <SwatchRow
                  name="outfit"
                  label="Outfit"
                  value={look.outfit}
                  options={OUTFIT_COLORS}
                  onChange={(color) => updateLook("outfit", color)}
                />
                <SwatchRow
                  name="accent"
                  label="Trim"
                  value={look.accent}
                  options={ACCENT_COLORS}
                  onChange={(color) => updateLook("accent", color)}
                />
                <SwatchRow
                  name="pants"
                  label="Pants"
                  value={look.pants}
                  options={PANTS_COLORS}
                  onChange={(color) => updateLook("pants", color)}
                />
                <SwatchRow
                  name="shoe"
                  label="Shoes"
                  value={look.shoe}
                  options={SHOE_COLORS}
                  onChange={(color) => updateLook("shoe", color)}
                />
                <SwatchRow
                  name="eye"
                  label="Eyes"
                  value={look.eye}
                  options={EYE_COLORS}
                  onChange={(color) => updateLook("eye", color)}
                />
              </div>

              <div>
                <span className="block text-[11px] font-medium text-white/55">
                  Hair style
                </span>
                <div
                  role="group"
                  aria-label="Hair style"
                  className="mt-1.5 flex flex-wrap gap-1.5"
                >
                  {HAIR_STYLE_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={look.hairStyle === option.id}
                      data-testid={`look-hair-style-${option.id}`}
                      onClick={() => updateLook("hairStyle", option.id)}
                      className={chipClass(look.hairStyle === option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-medium text-white/55">
                  Accessory
                </span>
                <div
                  role="group"
                  aria-label="Accessory"
                  className="mt-1.5 flex flex-wrap gap-1.5"
                >
                  {ACCESSORY_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={look.accessory === option.id}
                      data-testid={`look-accessory-${option.id}`}
                      onClick={() => updateLook("accessory", option.id)}
                      className={chipClass(look.accessory === option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-0.5">
                <div>
                  <span className="block text-[11px] font-medium text-white/55">
                    Cape
                  </span>
                  <span className="text-[10px] text-white/35">
                    A little extra dramatic flair
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={look.cape}
                  aria-label="Cape"
                  data-testid="look-cape"
                  onClick={() => updateLook("cape", !look.cape)}
                  className={`relative h-6 w-11 shrink-0 rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 ${
                    look.cape
                      ? "border-white bg-white"
                      : "border-white/15 bg-white/10"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute top-[2px] left-[2px] size-[18px] rounded-full shadow transition ${
                      look.cape
                        ? "translate-x-5 bg-[#0b0f16]"
                        : "bg-white/60"
                    }`}
                  />
                </button>
              </div>
            </section>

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
                      onClick={() => chooseGender(option)}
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
                disabled={saving || !dirty}
                aria-busy={saving || undefined}
                title={
                  mode === "edit" && !dirty && !saving
                    ? "Make a change first"
                    : undefined
                }
                data-testid="chibi-submit"
                className="inline-grid place-items-center rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#0b0f16] transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {/* Both labels share one grid cell so the button keeps its
                    width while saving and the Cancel button never jumps. */}
                <span
                  className={`col-start-1 row-start-1 whitespace-nowrap ${
                    saving ? "invisible" : ""
                  }`}
                  aria-hidden={saving || undefined}
                >
                  {mode === "create" ? "Add me to the space" : "Save changes"}
                </span>
                <span
                  className={`col-start-1 row-start-1 whitespace-nowrap ${
                    saving ? "" : "invisible"
                  }`}
                  aria-hidden={saving ? undefined : true}
                >
                  {mode === "create" ? "Adding you…" : "Saving…"}
                </span>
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
        </div>
      </main>

      <footer className="relative shrink-0 px-6 pb-6 text-center text-xs text-white/30">
        Press Esc to go back
      </footer>
    </div>
  );
}
