import { STARDEW_PALETTE, STARDEW_SPRITES } from "../lib/stardewSprites";

/**
 * Small shared building blocks for the Stardew-style pages: the inline pixel
 * sprite renderer (`Pix`), the wooden section heading (`SectionHead`) and the
 * run-length sprite data used by the hero landscape. Pure components with no
 * hooks or client APIs, so both server components and client shells can use
 * them.
 */

type Run = { x: number; y: number; w: number; fill: string };

function spriteRuns(rows: string[]): Run[] {
  const runs: Run[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === "." || ch === " ") {
        x += 1;
        continue;
      }
      let w = 1;
      while (x + w < row.length && row[x + w] === ch) w += 1;
      runs.push({ x, y, w, fill: STARDEW_PALETTE[ch] ?? "#ff00ff" });
      x += w;
    }
  });
  return runs;
}

/** Run-length merged sprite rectangles, keyed by sprite name. */
export const SPRITE_RUNS: Record<string, Run[]> = Object.fromEntries(
  Object.entries(STARDEW_SPRITES).map(([name, rows]) => [name, spriteRuns(rows)]),
);

const SIZES: Record<string, { w: number; h: number }> = Object.fromEntries(
  Object.entries(STARDEW_SPRITES).map(([name, rows]) => [
    name,
    { w: rows.reduce((m, r) => Math.max(m, r.length), 0), h: rows.length },
  ]),
);

/** Inline pixel sprite sized in em so it scales with the surrounding text. */
export function Pix({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const size = SIZES[name];
  return (
    <svg
      className={`sd-pix${className ? ` ${className}` : ""}`}
      viewBox={`0 0 ${size.w} ${size.h}`}
      aria-hidden="true"
      focusable="false"
    >
      {SPRITE_RUNS[name].map((run) => (
        <rect
          key={`${run.x}-${run.y}`}
          x={run.x + 0.04}
          y={run.y + 0.04}
          width={run.w - 0.08}
          height={0.92}
          fill={run.fill}
        />
      ))}
    </svg>
  );
}

/** Wooden plank heading with an icon, a dashed rule and a small kicker. */
export function SectionHead({
  id,
  icon,
  title,
  kicker,
}: {
  id: string;
  icon: string;
  title: string;
  kicker: string;
}) {
  return (
    <div className="sd-head">
      <h2 id={id} className="sd-head__title">
        <Pix name={icon} className="sd-head__icon" />
        {title}
      </h2>
      <span className="sd-head__rule" aria-hidden="true" />
      <span className="sd-head__kicker">{kicker}</span>
    </div>
  );
}
