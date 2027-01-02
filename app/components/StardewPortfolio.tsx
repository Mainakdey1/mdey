import type { CSSProperties } from "react";
import Link from "next/link";
import { profile } from "../lib/content";
import { formatThoughtDate, getAllThoughts } from "../lib/thoughts";
import { Pix, SPRITE_RUNS, SectionHead } from "./StardewBits";
import PortfolioMusicToggle from "./PortfolioMusicToggle";
import ScrollWalker from "./ScrollWalker";

/**
 * The Stardew-Valley-style portfolio page.
 *
 * Warm pixel art, wooden planks and parchment panels: a little valley hero
 * scene (sky, sun, drifting clouds, hills, a farmhouse and trees) that carries
 * on as a meadow backdrop behind the intro, writing and contact panels. The
 * career blocks — Experience, Projects, Toolbox and Education — live on their
 * own page at /resume, linked from the hero, the nav and the footer. Every
 * sprite is original pixel art from `stardewSprites.ts`; everything renders on
 * the server and the only motion is decorative CSS animation, switched off
 * under prefers-reduced-motion.
 */

/* ---------------------------------------------------------------------------
   Hero landscape (art pixels on a 600 x 270 grid, scaled 2x)
--------------------------------------------------------------------------- */

/** A pixel "staircase" ridge: flat steps following yAt(x). */
function steppedRidge(
  step: number,
  width: number,
  bottom: number,
  yAt: (x: number) => number,
): string {
  let d = `M 0 ${Math.round(yAt(0))}`;
  for (let x = step; x <= width; x += step) {
    d += ` H ${x} V ${Math.round(yAt(x))}`;
  }
  return `${d} V ${bottom} H 0 Z`;
}

const FAR_RIDGE = steppedRidge(
  6,
  600,
  270,
  (x) => 166 - 16 * Math.sin(x / 78 + 0.6) - 6 * Math.sin(x / 31 + 2),
);
const MID_RIDGE = steppedRidge(
  6,
  600,
  270,
  (x) => 192 - 11 * Math.sin(x / 60 + 2.2) - 4 * Math.sin(x / 27),
);
const NEAR_RIDGE = steppedRidge(
  5,
  600,
  270,
  (x) => 220 - 8 * Math.sin(x / 42 + 4.4),
);

const HERO_SPRITES = [
  "sun",
  "cloud-a",
  "cloud-b",
  "tree",
  "pine",
  "house",
  "fence",
  "chicken",
  "flowersRed",
  "flowersYellow",
  "tuft",
  "sproutIcon",
] as const;

const SCENE_TREES: { name: string; x: number; y: number; s: number }[] = [
  { name: "pine", x: 26, y: 152, s: 1.7 },
  { name: "pine", x: 60, y: 164, s: 1.4 },
  { name: "tree", x: 86, y: 170, s: 1.7 },
  { name: "tree", x: 156, y: 164, s: 1.9 },
  { name: "pine", x: 196, y: 176, s: 1.5 },
  { name: "tree", x: 340, y: 158, s: 2.1 },
  { name: "tree", x: 300, y: 178, s: 1.5 },
  { name: "pine", x: 468, y: 168, s: 1.8 },
  { name: "tree", x: 498, y: 168, s: 1.8 },
  { name: "tree", x: 560, y: 180, s: 1.6 },
  { name: "pine", x: 240, y: 182, s: 1.3 },
];

const SCENE_FLOWERS: { name: string; x: number; y: number }[] = [
  { name: "flowersRed", x: 40, y: 246 },
  { name: "flowersYellow", x: 64, y: 256 },
  { name: "flowersRed", x: 186, y: 252 },
  { name: "flowersYellow", x: 214, y: 260 },
  { name: "flowersRed", x: 322, y: 254 },
  { name: "flowersYellow", x: 356, y: 262 },
  { name: "flowersRed", x: 486, y: 250 },
  { name: "flowersYellow", x: 548, y: 256 },
  { name: "flowersRed", x: 570, y: 266 },
  { name: "tuft", x: 110, y: 260 },
  { name: "tuft", x: 282, y: 262 },
  { name: "tuft", x: 430, y: 258 },
  { name: "tuft", x: 520, y: 264 },
];

function HeroScene() {
  return (
    <svg
      className="sd-hero__art"
      viewBox="0 0 1200 540"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="sd-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6ec6ee" />
          <stop offset="0.55" stopColor="#a9e0f4" />
          <stop offset="0.85" stopColor="#f4e7b4" />
          <stop offset="1" stopColor="#ffe2a0" />
        </linearGradient>
        {HERO_SPRITES.map((name) => (
          <g key={name} id={`sd-h-${name}`}>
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
          </g>
        ))}
      </defs>

      <g transform="scale(2)">
        {/* Sky */}
        <rect width="600" height="270" fill="url(#sd-sky)" />

        {/* Sun with glow */}
        <circle cx="512" cy="40" r="44" fill="#fff1a8" opacity="0.28" />
        <circle cx="512" cy="40" r="30" fill="#fff3b0" opacity="0.35" />
        <use href="#sd-h-sun" x={501} y={28} />

        {/* Clouds */}
        <g className="sd-cloud sd-cloud--1">
          <use href="#sd-h-cloud-a" x={46} y={30} />
        </g>
        <g className="sd-cloud sd-cloud--2">
          <use href="#sd-h-cloud-b" x={286} y={20} />
        </g>
        <g className="sd-cloud sd-cloud--3">
          <use href="#sd-h-cloud-b" x={150} y={58} transform="scale(1)" />
        </g>

        {/* Birds */}
        <g className="sd-birds">
          <path d="M 118 92 l 3 -3 l 3 3" fill="none" stroke="#3b2412" strokeWidth="1.1" />
          <path d="M 132 84 l 2.6 -2.6 l 2.6 2.6" fill="none" stroke="#3b2412" strokeWidth="1" />
          <path d="M 236 74 l 2.6 -2.6 l 2.6 2.6" fill="none" stroke="#3b2412" strokeWidth="1" />
        </g>

        {/* Hills */}
        <path d={FAR_RIDGE} fill="#98c885" />
        <path d={MID_RIDGE} fill="#6aab5b" />
        <path d={NEAR_RIDGE} fill="#529849" />

        {/* The farmhouse on the near hill, with chimney smoke */}
        <g>
          <rect x="438" y="168" width="7" height="22" fill="#7a4b2b" />
          <rect x="437" y="166" width="9" height="3" fill="#3b2412" />
          <g className="sd-smoke">
            <rect className="sd-smoke__puff sd-smoke__puff--1" x="440" y="161" width="3" height="3" fill="#f4fbff" />
            <rect className="sd-smoke__puff sd-smoke__puff--2" x="441" y="156" width="3.4" height="3.4" fill="#f4fbff" />
            <rect className="sd-smoke__puff sd-smoke__puff--3" x="439" y="151" width="3.8" height="3.8" fill="#f4fbff" />
          </g>
          <g transform="translate(410 180) scale(3)">
            <use href="#sd-h-house" />
          </g>
        </g>

        {/* Trees on the hills */}
        {SCENE_TREES.map((t) => (
          <use
            key={`${t.name}-${t.x}`}
            href={`#sd-h-${t.name}`}
            transform={`translate(${t.x} ${t.y}) scale(${t.s})`}
          />
        ))}

        {/* Fence + a chicken in the yard */}
        <use href="#sd-h-fence" transform="translate(250 212) scale(2)" />
        <g className="sd-chicken">
          <use href="#sd-h-chicken" transform="translate(288 214) scale(2)" />
        </g>
        <use href="#sd-h-sproutIcon" transform="translate(236 204) scale(1.4)" />

        {/* Foreground grass */}
        <path
          d="M 0 246 H 600 V 270 H 0 Z"
          fill="#529a47"
        />
        {SCENE_FLOWERS.map((f) => (
          <use
            key={`${f.name}-${f.x}`}
            href={`#sd-h-${f.name}`}
            transform={`translate(${f.x} ${f.y}) scale(1.6)`}
          />
        ))}
      </g>
    </svg>
  );
}

/* ---------------------------------------------------------------------------
   Valley backdrop — continues the hero meadow down behind the page panels
--------------------------------------------------------------------------- */

const VALLEY_SPRITE_NAMES = [
  "tree",
  "pine",
  "fence",
  "chicken",
  "pond",
  "flowersRed",
  "flowersYellow",
  "tuft",
  "sproutIcon",
] as const;

const VALLEY_TOP_BACK = steppedRidge(
  12,
  1200,
  170,
  (x) => 70 - 26 * Math.sin(x / 220 + 0.4) - 9 * Math.sin(x / 85 + 1.3),
);
const VALLEY_TOP_FRONT = steppedRidge(
  10,
  1200,
  130,
  (x) => 62 - 16 * Math.sin(x / 170 + 2.4) - 6 * Math.sin(x / 70),
);
const VALLEY_MID = steppedRidge(
  12,
  1200,
  220,
  (x) => 96 - 36 * Math.sin(x / 260 + 1.1) - 12 * Math.sin(x / 100 + 0.5),
);
const VALLEY_BOTTOM = steppedRidge(
  12,
  1200,
  160,
  (x) => 60 - 22 * Math.sin(x / 210 + 1.7) - 8 * Math.sin(x / 80 + 0.3),
);

/* Stepping-stone tile that repeats down the scroll walker's lane (44 × 72). */
const TRAIL_STONE = [
  "...kkkkkkkkkkkkkkkkkk...",
  "..khhhhhhhhhhhhhhhhhhk..",
  ".khhcccccccccccccccccck.",
  "khhhhhhhhhhhhhhhhhhhhhhk",
  "khhccccccccccccccccccmmk",
  "kmmmmmmmmmmmmmmmmmmmmmmk",
  ".kmmmmmmmmmmmmmmmmmmmmk.",
  "..kmmmmmmmmmmmmmmmmmmk..",
  "...kkkkkkkkkkkkkkkkkk...",
];
const TRAIL_COLORS: Record<string, string> = {
  k: "#4a341c",
  h: "#e0c08a",
  c: "#f0d8a8",
  m: "#bb9360",
};
type TrailRun = { x: number; y: number; w: number; h: number; fill: string };

function trailStoneRuns(ox: number, oy: number): TrailRun[] {
  const runs: TrailRun[] = [];
  TRAIL_STONE.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === ".") {
        x += 1;
        continue;
      }
      let w = 1;
      while (x + w < row.length && row[x + w] === ch) w += 1;
      runs.push({ x: ox + x, y: oy + y, w, h: 1, fill: TRAIL_COLORS[ch] });
      x += w;
    }
  });
  return runs;
}

const TRAIL_RUNS: TrailRun[] = [
  ...trailStoneRuns(12, 7),
  ...trailStoneRuns(7, 43),
  { x: 38, y: 30, w: 3, h: 2, fill: "#bb9360" },
  { x: 4, y: 31, w: 2, h: 2, fill: "#e0c08a" },
  { x: 36, y: 62, w: 2, h: 2, fill: "#bb9360" },
  { x: 5, y: 65, w: 3, h: 2, fill: "#8a6a3e" },
];

function spriteSize(name: string): { w: number; h: number } {
  let w = 0;
  let h = 0;
  for (const run of SPRITE_RUNS[name] ?? []) {
    w = Math.max(w, run.x + run.w);
    h = Math.max(h, run.y + 1);
  }
  return { w, h };
}

function ValleySprite({
  name,
  scale,
  className,
  style,
}: {
  name: string;
  scale: number;
  className?: string;
  style?: CSSProperties;
}) {
  const { w, h } = spriteSize(name);
  return (
    <svg
      className={`sd-valley__sprite${className ? ` ${className}` : ""}`}
      style={style}
      width={w * scale}
      height={h * scale}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      focusable="false"
    >
      <use href={`#sd-v-${name}`} />
    </svg>
  );
}

/** Small wildflowers along the very edges, visible even beside panels on phones. */
const VALLEY_EDGE_FLORA: {
  name: string;
  side: "left" | "right";
  top: string;
  scale: number;
}[] = [
  { name: "flowersRed", side: "left", top: "12%", scale: 2.2 },
  { name: "tuft", side: "right", top: "17%", scale: 2.4 },
  { name: "flowersYellow", side: "left", top: "33%", scale: 2.4 },
  { name: "tuft", side: "right", top: "40%", scale: 2.4 },
  { name: "flowersRed", side: "right", top: "58%", scale: 2.2 },
  { name: "tuft", side: "left", top: "64%", scale: 2.6 },
  { name: "flowersYellow", side: "left", top: "79%", scale: 2.2 },
  { name: "tuft", side: "right", top: "87%", scale: 2.6 },
];

/** Flowers in the strip between the hero and the first panel. */
const VALLEY_TOP_FLORA: {
  name: string;
  left: string;
  top: number;
  scale: number;
}[] = [
  { name: "flowersRed", left: "7%", top: 9, scale: 2.4 },
  { name: "tuft", left: "15%", top: 16, scale: 2.6 },
  { name: "flowersYellow", left: "24%", top: 7, scale: 2.2 },
  { name: "tuft", left: "34%", top: 14, scale: 2.4 },
  { name: "flowersRed", left: "44%", top: 6, scale: 2.2 },
  { name: "tuft", left: "54%", top: 15, scale: 2.4 },
  { name: "flowersYellow", left: "63%", top: 8, scale: 2.2 },
  { name: "tuft", left: "72%", top: 16, scale: 2.6 },
  { name: "flowersRed", left: "81%", top: 7, scale: 2.2 },
  { name: "tuft", left: "90%", top: 14, scale: 2.4 },
];

/** Foreground flowers in the strip just above the wooden footer. */
const VALLEY_BOTTOM_FLORA: {
  name: string;
  left: string;
  bottom: number;
  scale: number;
}[] = [
  { name: "tuft", left: "3%", bottom: 14, scale: 2.6 },
  { name: "flowersYellow", left: "9%", bottom: 10, scale: 2.4 },
  { name: "tuft", left: "18%", bottom: 20, scale: 2.4 },
  { name: "flowersRed", left: "27%", bottom: 12, scale: 2.2 },
  { name: "tuft", left: "38%", bottom: 18, scale: 2.4 },
  { name: "flowersYellow", left: "49%", bottom: 9, scale: 2.4 },
  { name: "tuft", left: "60%", bottom: 19, scale: 2.4 },
  { name: "flowersRed", left: "70%", bottom: 11, scale: 2.2 },
  { name: "tuft", left: "80%", bottom: 18, scale: 2.6 },
  { name: "flowersYellow", left: "89%", bottom: 10, scale: 2.2 },
  { name: "tuft", left: "95%", bottom: 16, scale: 2.4 },
];

function ValleyBackdrop() {
  return (
    <div className="sd-valley" aria-hidden="true">
      <svg className="sd-valley__defs" width="0" height="0" focusable="false">
        <defs>
          {VALLEY_SPRITE_NAMES.map((name) => (
            <g key={name} id={`sd-v-${name}`}>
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
            </g>
          ))}
        </defs>
      </svg>

      {/* Rolling meadow bands: a ridge under the hero, a hill mid-page, and a rise above the footer. */}
      <svg
        className="sd-valley__ridge sd-valley__ridge--top-back"
        viewBox="0 0 1200 170"
        preserveAspectRatio="none"
        focusable="false"
      >
        <path d={VALLEY_TOP_BACK} fill="#6aab5b" />
      </svg>
      <svg
        className="sd-valley__ridge sd-valley__ridge--top-front"
        viewBox="0 0 1200 130"
        preserveAspectRatio="none"
        focusable="false"
      >
        <path d={VALLEY_TOP_FRONT} fill="#529a47" />
      </svg>
      <svg
        className="sd-valley__ridge sd-valley__ridge--mid"
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        focusable="false"
      >
        <path d={VALLEY_MID} fill="#5da050" />
      </svg>
      <svg
        className="sd-valley__ridge sd-valley__ridge--bottom"
        viewBox="0 0 1200 160"
        preserveAspectRatio="none"
        focusable="false"
      >
        <path d={VALLEY_BOTTOM} fill="#4c9344" />
      </svg>

      {/* Stepping stones down the left meadow, for the little scroll walker. */}
      <div className="sd-valley__trail" aria-hidden="true">
        <svg
          className="sd-valley__trail-art"
          width="100%"
          height="100%"
          focusable="false"
        >
          <defs>
            <pattern
              id="sd-v-trail-tile"
              width="44"
              height="72"
              patternUnits="userSpaceOnUse"
            >
              {TRAIL_RUNS.map((run) => (
                <rect
                  key={`${run.x}-${run.y}`}
                  x={run.x}
                  y={run.y}
                  width={run.w}
                  height={run.h}
                  fill={run.fill}
                />
              ))}
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#sd-v-trail-tile)" />
        </svg>
      </div>

      {/* Pond in the right-hand meadow on wide screens. */}
      <ValleySprite
        name="pond"
        scale={4.4}
        className="sd-valley__wide sd-valley__gutter-ra"
        style={{ top: "46%" }}
      />
      <ValleySprite
        name="tuft"
        scale={2.8}
        className="sd-valley__wide sd-valley__gutter-ra"
        style={{ top: "52.5%" }}
      />

      {/* Left-hand meadow (desktop gutters). */}
      <ValleySprite
        name="tree"
        scale={3.6}
        className="sd-valley__side sd-valley__gutter-lb"
        style={{ top: "6%" }}
      />
      <ValleySprite
        name="pine"
        scale={3.4}
        className="sd-valley__side sd-valley__gutter-lb"
        style={{ top: "20%" }}
      />
      <ValleySprite
        name="flowersYellow"
        scale={2.6}
        className="sd-valley__side sd-valley__gutter-lb"
        style={{ top: "28.5%" }}
      />
      <ValleySprite
        name="tree"
        scale={3}
        className="sd-valley__side sd-valley__gutter-lb"
        style={{ top: "45%" }}
      />
      <ValleySprite
        name="tuft"
        scale={2.8}
        className="sd-valley__side sd-valley__gutter-lb"
        style={{ top: "54%" }}
      />
      <ValleySprite
        name="flowersRed"
        scale={2.4}
        className="sd-valley__side sd-valley__gutter-lb"
        style={{ top: "61%" }}
      />
      <ValleySprite
        name="tuft"
        scale={2.6}
        className="sd-valley__side sd-valley__gutter-lb"
        style={{ top: "69%" }}
      />

      {/* Right-hand meadow (desktop gutters). */}
      <ValleySprite
        name="pine"
        scale={3.6}
        className="sd-valley__side sd-valley__gutter-ra"
        style={{ top: "5%" }}
      />
      <ValleySprite
        name="tree"
        scale={3}
        className="sd-valley__side sd-valley__gutter-rb"
        style={{ top: "18%" }}
      />
      <ValleySprite
        name="tuft"
        scale={2.8}
        className="sd-valley__side sd-valley__gutter-rb"
        style={{ top: "24.5%" }}
      />
      <ValleySprite
        name="tree"
        scale={2.8}
        className="sd-valley__side sd-valley__gutter-rb"
        style={{ top: "69%" }}
      />
      <ValleySprite
        name="flowersRed"
        scale={2.4}
        className="sd-valley__side sd-valley__gutter-rb"
        style={{ top: "76%" }}
      />
      <ValleySprite
        name="flowersYellow"
        scale={2.6}
        className="sd-valley__side sd-valley__gutter-ra"
        style={{ top: "86%" }}
      />

      {/* Fence and a hopping chicken in the bottom-left corner of the meadow. */}
      <div className="sd-valley__yard sd-valley__side sd-valley__gutter-lb">
        <ValleySprite name="fence" scale={3} />
        <ValleySprite name="fence" scale={3} />
        <ValleySprite name="chicken" scale={2.4} className="sd-chicken" />
      </div>

      {VALLEY_EDGE_FLORA.map((f) => (
        <ValleySprite
          key={`${f.name}-${f.side}-${f.top}`}
          name={f.name}
          scale={f.scale}
          className={`sd-valley__edge sd-valley__edge--${f.side}`}
          style={{ top: f.top }}
        />
      ))}
      {VALLEY_TOP_FLORA.map((f) => (
        <ValleySprite
          key={`${f.name}-${f.left}`}
          name={f.name}
          scale={f.scale}
          style={{ left: f.left, top: f.top }}
        />
      ))}
      {VALLEY_BOTTOM_FLORA.map((f) => (
        <ValleySprite
          key={`${f.name}-${f.left}`}
          name={f.name}
          scale={f.scale}
          style={{ left: f.left, bottom: f.bottom }}
        />
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Page data
--------------------------------------------------------------------------- */

const NAV_LINKS = [
  { href: "#about", label: "About" },
  { href: "#writing", label: "Writing" },
  { href: "#contact", label: "Contact" },
];

/* ---------------------------------------------------------------------------
   The page
--------------------------------------------------------------------------- */

export default function StardewPortfolio() {
  const thoughts = [...getAllThoughts()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
  const { email, github, linkedin } = profile.links;
  const current = profile.experience[0];

  const facts = [
    { icon: "pickaxe", label: "Currently", value: `${current.role} · ${current.company}` },
    { icon: "star", label: "Focus", value: "RAG ingestion, hybrid retrieval, vector search and the backend around them." },
    { icon: "heart", label: "Open to", value: "Backend, AI and platform engineering roles." },
    { icon: "house", label: "Based in", value: profile.location },
  ];

  return (
    <div id="top" className="sd-page">
      <nav className="sd-nav" aria-label="Primary">
        <div className="sd-nav__inner">
          <a href="#top" className="sd-nav__brand">
            <Pix name="house" className="sd-nav__brand-icon" />
            Mainak Dey
          </a>
          <div className="sd-nav__links">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
          </div>
          <span className="sd-nav__side">
            <PortfolioMusicToggle />
            <Link
              href="/resume"
              className="sd-nav__cta sd-nav__cta--ghost"
              data-sfx="door"
            >
              Résumé
            </Link>
            <Link href="/" className="sd-nav__cta" data-sfx="menu">
              Desktop
            </Link>
          </span>
        </div>
      </nav>

      <header className="sd-hero">
        <div className="sd-hero__scene">
          <HeroScene />
        </div>
        <div className="sd-hero__content">
          <p className="sd-hero__eyebrow">A little farm of code · Bengaluru</p>
          <h1 className="sd-hero__title">Mainak Dey</h1>
          <p className="sd-hero__role">
            <span>{profile.role}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.location}</span>
          </p>
          <p className="sd-hero__tag">{profile.headline}</p>
          <div className="sd-hero__actions">
            <a href="#about" className="sd-btn sd-btn--gold" data-sfx="door">
              Read my story
            </a>
            <Link href="/resume" className="sd-btn" data-sfx="door">
              Résumé
            </Link>
            <Link href="/people" className="sd-btn" data-sfx="people">
              People
            </Link>
            <a
              href={github}
              target="_blank"
              rel="noreferrer"
              className="sd-btn"
              data-sfx="door"
            >
              GitHub
            </a>
          </div>
        </div>
        <a className="sd-hero__prompt" href="#about" aria-label="Scroll to about">
          <span aria-hidden="true">▼</span>
        </a>
      </header>

      <div className="sd-ground">
        <ValleyBackdrop />
        <ScrollWalker />
        <main className="sd-main">
          {/* ----- About: a Stardew dialogue box ------------------------------ */}
          <section id="about" className="sd-section sd-section--first" aria-labelledby="about-title">
            <h2 id="about-title" className="sr-only">
              About Mainak
            </h2>
            <div className="sd-about">
              <aside className="sd-portrait">
                <div className="sd-portrait__frame">
                  <div className="sd-portrait__art">
                    <Pix name="farmer" className="sd-portrait__pix" />
                  </div>
                </div>
                <p className="sd-portrait__name">Mainak</p>
                <p className="sd-portrait__role">{profile.role}</p>
                <div className="sd-hearts" aria-hidden="true">
                  <Pix name="heart" />
                  <Pix name="heart" />
                  <Pix name="heart" />
                  <Pix name="heart" />
                  <Pix name="heart" />
                </div>
              </aside>

              <div className="sd-dialogue sd-panel">
                <p className="sd-dialogue__name">Mainak</p>
                <p className="sd-dialogue__text">{profile.bio}</p>
                <p className="sd-dialogue__text">{profile.about}</p>
                <span className="sd-dialogue__arrow" aria-hidden="true">
                  ▼
                </span>
              </div>
            </div>

            <ul className="sd-facts">
              {facts.map((fact) => (
                <li key={fact.label} className="sd-fact sd-panel">
                  <span className="sd-fact__label">
                    <Pix name={fact.icon} className="sd-fact__icon" />
                    {fact.label}
                  </span>
                  <span className="sd-fact__value">{fact.value}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* ----- Writing: notes ------------------------------------------- */}
          <section id="writing" className="sd-section" aria-labelledby="writing-title">
            <div className="sd-head-wrap">
              <SectionHead id="writing-title" icon="quill" title="Writing" kicker="Notes & essays" />
            </div>
            <div className="sd-notes">
              {thoughts.map((thought) => (
                <article key={thought.slug} className="sd-note sd-panel">
                  <div className="sd-note__meta">
                    <span>{formatThoughtDate(thought.date)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{thought.readMinutes} min read</span>
                    <span className="sd-note__tags">
                      {thought.tags.map((tag) => (
                        <span key={tag} className="sd-chip">
                          {tag}
                        </span>
                      ))}
                    </span>
                  </div>
                  <h3>
                    <Link href={`/thoughts/${thought.slug}`}>{thought.title}</Link>
                  </h3>
                  <p className="sd-note__excerpt">{thought.excerpt}</p>
                  <Link href={`/thoughts/${thought.slug}`} className="sd-link">
                    Read the note →
                  </Link>
                </article>
              ))}
            </div>
            <div className="sd-more">
              <Link href="/thoughts" className="sd-link">
                All notes →
              </Link>
              <Link href="/working" className="sd-link">
                What I&apos;m working on →
              </Link>
            </div>
          </section>

          {/* ----- Contact: send a letter ------------------------------------ */}
          <section id="contact" className="sd-section" aria-labelledby="contact-title">
            <div className="sd-head-wrap">
              <SectionHead id="contact-title" icon="envelope" title="Contact" kicker="Send a letter" />
            </div>
            <div className="sd-contact sd-panel">
              <div className="sd-contact__text">
                <p>{profile.contactBlurb}</p>
                <a
                  href={`mailto:${email}`}
                  className="sd-contact__email"
                  data-sfx="bell"
                >
                  {email}
                </a>
              </div>
              <div className="sd-contact__actions">
                <a
                  href={`mailto:${email}`}
                  className="sd-btn sd-btn--gold"
                  data-sfx="bell"
                >
                  Email me
                </a>
                <Link href="/people" className="sd-btn" data-sfx="people">
                  People
                </Link>
                <a
                  href={github}
                  target="_blank"
                  rel="noreferrer"
                  className="sd-btn"
                  data-sfx="door"
                >
                  GitHub
                </a>
                <a
                  href={linkedin}
                  target="_blank"
                  rel="noreferrer"
                  className="sd-btn"
                  data-sfx="coins"
                >
                  LinkedIn <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          </section>
        </main>
      </div>

      <footer className="sd-foot">
        <div className="sd-foot__inner">
          <p className="sd-foot__note">
            <Pix name="heart" className="sd-foot__heart" />
            Thanks for visiting · © 2026 Mainak Dey · {profile.location}
          </p>
          <nav aria-label="More pages" className="sd-foot__nav">
            <Link href="/thoughts">Thoughts</Link>
            <Link href="/working">Working on</Link>
            <Link href="/people" data-sfx="people">
              People room
            </Link>
            <Link href="/resume" data-sfx="door">
              Résumé
            </Link>
            <Link href="/">Desktop</Link>
            <a href={github} target="_blank" rel="noreferrer" data-sfx="door">
              GitHub
            </a>
            <a href={linkedin} target="_blank" rel="noreferrer" data-sfx="coins">
              LinkedIn
            </a>
            <a href={`mailto:${email}`} data-sfx="bell">
              Email
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
