"use client";

import { createContext, useContext, type ReactNode } from "react";

export type IconName =
  | "chat"
  | "projects"
  | "about"
  | "contact"
  | "settings"
  | "people"
  | "shutdown"
  | "computer";

export type IconPackId = "pixel" | "classic";

const IconPackContext = createContext<IconPackId>("pixel");

export function IconPackProvider({
  pack,
  children,
}: {
  pack: IconPackId;
  children: ReactNode;
}) {
  return (
    <IconPackContext.Provider value={pack}>{children}</IconPackContext.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Classic — colorful outlined icons                                          */
/* -------------------------------------------------------------------------- */

const CLASSIC_ICONS: Record<IconName, ReactNode> = {
  chat: (
    <>
      <path
        d="M4 5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5V16H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"
        fill="#ffd866"
        stroke="#1a1a1a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="8.5" cy="10.5" r="1.2" fill="#1a1a1a" />
      <circle cx="12" cy="10.5" r="1.2" fill="#1a1a1a" />
      <circle cx="15.5" cy="10.5" r="1.2" fill="#1a1a1a" />
    </>
  ),
  projects: (
    <>
      <path
        d="M2.5 6.5a1 1 0 0 1 1-1h5.6l2 2.2h9.4a1 1 0 0 1 1 1v9.8a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V6.5Z"
        fill="#f4b942"
        stroke="#1a1a1a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M2.5 9.8h19" stroke="#1a1a1a" strokeWidth="1.2" />
    </>
  ),
  about: (
    <>
      <circle
        cx="12"
        cy="8.5"
        r="3.6"
        fill="#f7c59f"
        stroke="#1a1a1a"
        strokeWidth="1.5"
      />
      <path
        d="M4.5 20c.7-3.9 3.7-6 7.5-6s6.8 2.1 7.5 6"
        fill="#4f8ef7"
        stroke="#1a1a1a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </>
  ),
  contact: (
    <>
      <rect
        x="2.5"
        y="5.5"
        width="19"
        height="13"
        rx="1.5"
        fill="#f5f1e8"
        stroke="#1a1a1a"
        strokeWidth="1.5"
      />
      <path
        d="m3.2 7 8.8 6 8.8-6"
        fill="none"
        stroke="#1a1a1a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </>
  ),
  settings: (
    <>
      <path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        fill="#d8d4ca"
        stroke="#1a1a1a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle
        cx="12"
        cy="12"
        r="3"
        fill="#8a8a8a"
        stroke="#1a1a1a"
        strokeWidth="1.5"
      />
    </>
  ),
  people: (
    <>
      <circle
        cx="16"
        cy="9"
        r="2.7"
        fill="#e3ab7d"
        stroke="#1a1a1a"
        strokeWidth="1.5"
      />
      <path
        d="M14.4 14.4c3.1 0 5.5 1.7 6.1 5.1"
        fill="#2f9e9e"
        stroke="#1a1a1a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle
        cx="9"
        cy="8"
        r="3.3"
        fill="#f7c59f"
        stroke="#1a1a1a"
        strokeWidth="1.5"
      />
      <path
        d="M2.4 19.6c.6-3.5 3.1-5.4 6.6-5.4s6 1.9 6.6 5.4"
        fill="#4f8ef7"
        stroke="#1a1a1a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </>
  ),
  shutdown: (
    <>
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="3"
        fill="#e2574c"
        stroke="#1a1a1a"
        strokeWidth="1.5"
      />
      <path d="M12 7v5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M8.7 9.2a4.8 4.8 0 1 0 6.6 0"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  computer: (
    <>
      <rect
        x="2.5"
        y="4"
        width="19"
        height="12.5"
        rx="1.5"
        fill="#f5f1e8"
        stroke="#1a1a1a"
        strokeWidth="1.5"
      />
      <rect x="4.3" y="5.8" width="15.4" height="8.9" fill="#008080" />
      <path
        d="M9 20h6M12 16.5V20"
        stroke="#1a1a1a"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </>
  ),
};

/* -------------------------------------------------------------------------- */
/* Pixel Art — 12×12 pixel maps rendered as crisp SVG rects                   */
/* -------------------------------------------------------------------------- */

const PIXEL_PALETTE: Record<string, string> = {
  k: "#1a1a1a",
  y: "#ffd75e",
  s: "#f7c59f",
  b: "#4f8ef7",
  w: "#f5f1e8",
  g: "#c9c6bd",
  r: "#e2574c",
  c: "#2f9e9e",
};

const PIXEL_MAPS: Record<IconName, string[]> = {
  chat: [
    "............",
    ".kkkkkkkkkk.",
    "kyyyyyyyyyyk",
    "kykyykyykyyk",
    "kyyyyyyyyyyk",
    "kyyyyyyyyyyk",
    ".kkkkkkkkkk.",
    "....kyyk....",
    "...kyyk.....",
    "...kkk......",
    "............",
    "............",
  ],
  projects: [
    "............",
    ".kkkk.......",
    "kyyyykk.....",
    "kyyyykkkkkk.",
    "kyyyyyyyyyyk",
    "kyyyyyyyyyyk",
    "kyyyyyyyyyyk",
    "kyyyyyyyyyyk",
    "kyyyyyyyyyyk",
    ".kkkkkkkkkk.",
    "............",
    "............",
  ],
  about: [
    "............",
    "....kkkk....",
    "...kssssk...",
    "...kssssk...",
    "...kssssk...",
    "...kssssk...",
    "....kkkk....",
    "..kkbbbbkk..",
    ".kbbbbbbbbk.",
    ".kbbbbbbbbk.",
    ".kbbbbbbbbk.",
    "..kkkkkkkk..",
  ],
  contact: [
    "............",
    "............",
    ".kkkkkkkkkk.",
    "kwwwwwwwwwwk",
    "kwkwwwwwwkwk",
    "kwwkwwwwkwwk",
    "kwwwkwwkwwwk",
    "kwwwwkkwwwwk",
    "kwwwwwwwwwwk",
    ".kkkkkkkkkk.",
    "............",
    "............",
  ],
  settings: [
    "....kkkk....",
    "...kggggk...",
    "..kkggggkk..",
    ".kgggkkgggk.",
    ".kgggk.kggk.",
    ".kgggk.kggk.",
    ".kgggkkgggk.",
    "..kkggggkk..",
    "...kggggk...",
    "....kkkk....",
    "............",
    "............",
  ],
  people: [
    "............",
    "..kkk..kkk..",
    ".ksssk.ksssk",
    ".ksssk.ksssk",
    "..kkk..kkk..",
    ".kbbbk.kbbbk",
    "kbbbbbkbbbbk",
    "kbbbbbkbbbbk",
    "kbbbbbkbbbbk",
    ".kkkkk.kkkkk",
    "............",
    "............",
  ],
  shutdown: [
    ".kkkkkkkkkk.",
    "krrrrrrrrrrk",
    "krrrrwwrrrrk",
    "krrrrwwrrrrk",
    "krrrrwwrrrrk",
    "krwwrrrrwwrk",
    "krwrrrrrrwrk",
    "krwrrrrrrwrk",
    "krwwrrrrwwrk",
    "krrwwwwwwrrk",
    ".kkkkkkkkkk.",
    "............",
  ],
  computer: [
    ".kkkkkkkkkk.",
    "kggggggggggk",
    "kgccccccccgk",
    "kgccccccccgk",
    "kgccccccccgk",
    "kgccccccccgk",
    "kgccccccccgk",
    "kggggggggggk",
    ".kkkkkkkkkk.",
    "....kggk....",
    "...kggggk...",
    "..kkkkkkkk..",
  ],
};

function PixelRects({ rows }: { rows: string[] }) {
  return (
    <>
      {rows.flatMap((row, y) =>
        [...row].map((char, x) => {
          const fill = PIXEL_PALETTE[char];
          if (!fill) return null;
          return (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width="1"
              height="1"
              fill={fill}
            />
          );
        }),
      )}
    </>
  );
}

interface IconProps {
  name: IconName;
  className?: string;
  /** Force a specific pack (used for previews in Settings). */
  pack?: IconPackId;
}

export function AppIcon({ name, className = "size-6", pack }: IconProps) {
  const activePack = useContext(IconPackContext);
  const resolvedPack = pack ?? activePack;

  if (resolvedPack === "pixel") {
    return (
      <svg
        viewBox="0 0 12 12"
        shapeRendering="crispEdges"
        className={className}
        aria-hidden="true"
        focusable="false"
      >
        <PixelRects rows={PIXEL_MAPS[name]} />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {CLASSIC_ICONS[name]}
    </svg>
  );
}

/** Four-square window glyph for the Start button. */
export function StartGlyph() {
  return (
    <span
      aria-hidden="true"
      className="grid size-3.5 shrink-0 grid-cols-2 gap-px"
    >
      <span className="bg-[#f25022]" />
      <span className="bg-[#7fba00]" />
      <span className="bg-[#00a4ef]" />
      <span className="bg-[#ffb900]" />
    </span>
  );
}
