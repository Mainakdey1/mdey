"use client";

import { useOnlinePresence } from "./OnlinePresence";

/**
 * The public owner-presence indicator: a neon-tube sign in the bottom-left of
 * the People room that reads "I AM ONLINE" / "I AM OFFLINE".
 *
 * Modelled on a classic OPEN / WELCOME storefront sign, with the big word
 * down: a tilted ring of warm amber arcs and flank ticks wraps two rising
 * lines of lit glass, the ring broken where the status word crosses it. Both
 * words are drawn in the same hollow outline block style, every letter a
 * closed contour of glass tubing: "I AM" sits small and tight at the top (hot
 * pink), the larger status word below (electric cyan) breaks out past the
 * ring at both ends. Every tube is a coloured stroke carrying a white-hot
 * core, lit by
 * three blurred passes — a tight glow, a halo and a wide bloom — so the sign
 * throws light onto the dark room. Offline keeps the same geometry with the
 * tubes switched off to unlit glass.
 *
 * The artwork lives in one inline SVG on an 873 x 704 canvas. Glyph paths are
 * authored with the cap at y = -100 and the baseline at y = 0, then placed with
 * a shared italic skew, so the three groups have their own local stroke widths
 * and blur sigmas (see the --*-w / stdDeviation values below and in
 * globals.css). It only renders once the room has entered (mounted by
 * PeopleRoom) and hides itself until the presence API has answered, so a
 * missing database never invents a status.
 */

type Glyph = {
  /** Offset along the baseline, in glyph units (cap height = 100). */
  x: number;
  /** Outline path data; the tube traces it as a closed contour. */
  d: string;
};

/** "I AM" — outline block capitals: the tube traces each letter's contour. */
const LEAD_GLYPHS: Glyph[] = [
  { x: 0, d: "M 0 -100 H 18 V 0 H 0 Z" },
  {
    x: 44,
    d:
      "M 0 0 L 28 -100 H 50 L 78 0 H 63.6 L 58 -20 H 20 L 14.4 0 Z " +
      "M 23.9 -34 L 39 -87.9 L 54.1 -34 Z",
  },
  {
    x: 132,
    d:
      "M 0 0 V -100 H 18 L 47 -55 L 76 -100 H 94 V 0 H 79.6 V -73 " +
      "L 53.5 -34 H 40.5 L 14.4 -73 V 0 Z",
  },
];

/** Bold outline "O": outer and inner oval contours. */
const ROUND_O: Glyph = {
  x: 0,
  d:
    "M 42 -100 C 65.2 -100 84 -77.6 84 -50 C 84 -22.4 65.2 0 42 0 " +
    "C 18.8 0 0 -22.4 0 -50 C 0 -77.6 18.8 -100 42 -100 Z " +
    "M 42 -85.6 C 57.24 -85.6 69.6 -69.66 69.6 -50 C 69.6 -30.34 57.24 -14.4 42 -14.4 " +
    "C 26.76 -14.4 14.4 -30.34 14.4 -50 C 14.4 -69.66 26.76 -85.6 42 -85.6 Z",
};

const GLYPH_N_D =
  "M 0 0 V -100 H 15.5 L 57.6 -31 V -100 H 72 V 0 H 56.5 L 14.4 -69 V 0 Z";

const GLYPH_E_D =
  "M 0 0 V -100 H 62 V -85.6 H 14.4 V -57.2 H 52 V -42.8 H 14.4 V -14.4 H 62 V 0 Z";

const GLYPH_F_D =
  "M 0 0 V -100 H 58 V -85.6 H 14.4 V -57.2 H 48 V -42.8 H 14.4 V 0 Z";

/** "ONLINE" — same hollow outline block capitals as "I AM". */
const ONLINE_GLYPHS: Glyph[] = [
  ROUND_O,
  { x: 96, d: GLYPH_N_D },
  { x: 180, d: "M 0 -100 H 14.4 V -14.4 H 58 V 0 H 0 Z" },
  { x: 250, d: "M 0 -100 H 18 V 0 H 0 Z" },
  { x: 280, d: GLYPH_N_D },
  { x: 364, d: GLYPH_E_D },
];

/** "OFFLINE" — same outline style and proportions as ONLINE. */
const OFFLINE_GLYPHS: Glyph[] = [
  ROUND_O,
  { x: 92, d: GLYPH_F_D },
  { x: 158, d: GLYPH_F_D },
  { x: 224, d: "M 0 -100 H 14.4 V -14.4 H 58 V 0 H 0 Z" },
  { x: 290, d: "M 0 -100 H 18 V 0 H 0 Z" },
  { x: 316, d: GLYPH_N_D },
  { x: 396, d: GLYPH_E_D },
];

/**
 * Amber ring around the words: top arc, right tick, bottom arc, left tick —
 * four arcs of one circle (centre 350,322 · radius 330) in the tilted frame.
 * The gaps sit where the big status word crosses the ring at both ends; the
 * small "I AM" sits clear inside the top of the ring.
 */
const RING_PATH =
  "M 97.2 109.9 A 330 330 0 0 1 602.8 109.9 " +
  "M 656 198.4 A 330 330 0 0 1 675.9 270.4 " +
  "M 610 525.2 A 330 330 0 0 1 90 525.2 " +
  "M 23.2 276.1 A 330 330 0 0 1 41.9 203.7";

/**
 * Blur passes per group. Filter regions are sized generously because the
 * default region (10% around the bounding box) clips the wide bloom. Sigmas
 * are in each group's own units: the ring is drawn 1:1, "I AM" at 1.16x and
 * the status word at 1.7x. Both words share one glyph-space style, so their
 * filter sigmas are the same in glyph units.
 */
const BLUR_FILTERS = [
  { id: "arcs-bloom", x: "-30%", y: "-30%", width: "160%", height: "160%", sigma: 37 },
  { id: "arcs-halo", x: "-30%", y: "-30%", width: "160%", height: "160%", sigma: 19 },
  { id: "arcs-glow", x: "-30%", y: "-30%", width: "160%", height: "160%", sigma: 8 },
  { id: "lead-bloom", x: "-60%", y: "-120%", width: "220%", height: "340%", sigma: 24.1 },
  { id: "lead-halo", x: "-60%", y: "-120%", width: "220%", height: "340%", sigma: 12.1 },
  { id: "lead-glow", x: "-60%", y: "-120%", width: "220%", height: "340%", sigma: 5.17 },
  { id: "state-bloom", x: "-50%", y: "-120%", width: "200%", height: "340%", sigma: 24.1 },
  { id: "state-halo", x: "-50%", y: "-120%", width: "200%", height: "340%", sigma: 12.1 },
  { id: "state-glow", x: "-50%", y: "-120%", width: "200%", height: "340%", sigma: 5.17 },
];

/** Stacked passes that make one tube look lit: glow passes, tube, core. */
const TUBE_LAYERS = ["bloom", "halo", "glow", "tube", "core"] as const;

function GlyphDefs({ id, glyphs }: { id: string; glyphs: Glyph[] }) {
  return (
    <g id={id}>
      {glyphs.map((glyph) => (
        <g key={glyph.x} transform={`translate(${glyph.x} 0)`}>
          <path d={glyph.d} />
        </g>
      ))}
    </g>
  );
}

function TubeLayers({ id }: { id: string }) {
  return (
    <>
      {TUBE_LAYERS.map((layer) => (
        <use
          key={layer}
          href={`#${id}`}
          className={`owner-neon-sign__${layer}`}
        />
      ))}
    </>
  );
}

export default function OwnerNeonSign() {
  const { ownerOnline } = useOnlinePresence();
  if (ownerOnline === null) return null;

  const online = ownerOnline;
  const stateGlyphs = online ? ONLINE_GLYPHS : OFFLINE_GLYPHS;

  return (
    <div
      role="status"
      aria-live="polite"
      data-state={online ? "online" : "offline"}
      className="owner-neon-sign"
    >
      <span className="sr-only">
        Mainak is {online ? "online" : "offline"}
      </span>
      <svg
        className="owner-neon-sign__svg"
        viewBox="0 0 873 704"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <path id="owner-neon-ring" d={RING_PATH} />
          {BLUR_FILTERS.map((filter) => (
            <filter
              key={filter.id}
              id={`owner-neon-${filter.id}`}
              x={filter.x}
              y={filter.y}
              width={filter.width}
              height={filter.height}
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur stdDeviation={filter.sigma} />
            </filter>
          ))}
          <GlyphDefs id="owner-neon-iam" glyphs={LEAD_GLYPHS} />
          <GlyphDefs id="owner-neon-word" glyphs={stateGlyphs} />
        </defs>

        {/* The whole sign leans up to the right, as on a tilted storefront. */}
        <g
          className="owner-neon-sign__art"
          transform="translate(72.5 30) rotate(-10 350 322)"
        >
          <g className="owner-neon-sign__arcs">
            <TubeLayers id="owner-neon-ring" />
          </g>
          <g className="owner-neon-sign__lead">
            <g transform="translate(207.65 272) scale(1.16) skewX(-11)">
              <TubeLayers id="owner-neon-iam" />
            </g>
          </g>
          <g className="owner-neon-sign__state">
            <g
              transform={`translate(${online ? "-28.62" : "-55.82"} 487) scale(1.7) skewX(-11)`}
            >
              <TubeLayers id="owner-neon-word" />
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}
