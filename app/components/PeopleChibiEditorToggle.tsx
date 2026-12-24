"use client";

import { useId } from "react";

interface PeopleChibiEditorToggleProps {
  /** True when this browser already owns a chibi in the room. */
  hasChibi: boolean;
  disabled: boolean;
  onClick: () => void;
}

/** Neon-outlined chibi face + paintbrush illustration. */
function ChibiEditorGlyph({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={`${uid}-hair`}
          x1="10"
          y1="10"
          x2="28"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#ff5fd8" />
          <stop offset="1" stopColor="#8a6bff" />
        </linearGradient>
        <linearGradient
          id={`${uid}-outfit`}
          x1="11"
          y1="28"
          x2="27"
          y2="34"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#57ff9a" />
          <stop offset="1" stopColor="#3fd4ff" />
        </linearGradient>
        <linearGradient
          id={`${uid}-pencil`}
          x1="27"
          y1="15"
          x2="32"
          y2="29"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#ffe76a" />
          <stop offset="1" stopColor="#ff9f68" />
        </linearGradient>
        <filter
          id={`${uid}-glow`}
          x="-30%"
          y="-30%"
          width="160%"
          height="160%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="0.55" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g filter={`url(#${uid}-glow)`}>
        {/* Tiny shoulders / outfit */}
        <path
          d="M11.5 33.2c.6-3.2 3.4-5.1 7.5-5.1s6.9 1.9 7.5 5.1Z"
          fill={`url(#${uid}-outfit)`}
          stroke="#ffffff"
          strokeOpacity="0.7"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        {/* Oversized chibi head */}
        <rect
          x="9.5"
          y="11.5"
          width="18"
          height="16"
          rx="5"
          fill="#ffe0c2"
          stroke="#ffffff"
          strokeOpacity="0.8"
          strokeWidth="0.9"
        />
        {/* Hair cap with a little fringe */}
        <path
          d="M9.8 17.4c0-4.2 3.4-6.8 8.7-6.8s8.7 2.6 8.7 6.8c-1.8-.4-3-1.3-4-2.4-1.4 1.5-3.3 2.2-5.6 2.2-1.7 0-3.2-.3-4.4-1-.7.6-1.7 1-3.4 1.2Z"
          fill={`url(#${uid}-hair)`}
          stroke="#ffffff"
          strokeOpacity="0.65"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
        {/* Big sparkly eyes */}
        <circle cx="15.4" cy="21.7" r="1.45" fill="#11151d" />
        <circle cx="22.6" cy="21.7" r="1.45" fill="#11151d" />
        <circle cx="15.9" cy="21.2" r="0.45" fill="#ffffff" />
        <circle cx="23.1" cy="21.2" r="0.45" fill="#ffffff" />
        {/* Blush and smile */}
        <circle cx="12.9" cy="24.1" r="1.05" fill="#ff8fb1" opacity="0.75" />
        <circle cx="25.1" cy="24.1" r="1.05" fill="#ff8fb1" opacity="0.75" />
        <path
          d="M18.4 24.4c.5.6 1.3.7 2 0"
          fill="none"
          stroke="#11151d"
          strokeWidth="0.8"
          strokeLinecap="round"
        />
        {/* Paintbrush for customising */}
        <g transform="rotate(35 29 25)">
          <rect
            x="27.3"
            y="15.2"
            width="3.6"
            height="12.6"
            rx="1.3"
            fill={`url(#${uid}-pencil)`}
            stroke="#ffffff"
            strokeOpacity="0.75"
            strokeWidth="0.75"
          />
          <path
            d="M27.6 28 29.1 31.6l1.5-3.6Z"
            fill="#ffe0c2"
            stroke="#ffffff"
            strokeOpacity="0.6"
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
        </g>
        {/* Sparkles */}
        <path
          d="m10.2 6.9.85 1.9 1.9.85-1.9.85-.85 1.9-.85-1.9-1.9-.85 1.9-.85Z"
          fill="#fff3c4"
        />
        <circle cx="32.3" cy="8.4" r="1.15" fill="#5cf4ff" />
      </g>
    </svg>
  );
}

/**
 * Chibi Editor icon card for the bottom dock. Icon-only frosted glass tile
 * matching the chat and music icons; the hover label identifies it. A soft
 * green dot marks a visitor who already has a chibi.
 */
export default function PeopleChibiEditorToggle({
  hasChibi,
  disabled,
  onClick,
}: PeopleChibiEditorToggleProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={
        hasChibi ? "Open your chibi editor" : "Create your chibi with the editor"
      }
      data-testid="people-chibi-editor"
      data-has-chibi={hasChibi}
      className="people-glass-icon block size-[5.5rem] shrink-0 overflow-hidden rounded-[1.625rem] p-0 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80 disabled:cursor-not-allowed disabled:opacity-45 md:size-[8.25rem] md:rounded-[2.25rem]"
    >
      <span className="people-icon-picture bg-[radial-gradient(circle_at_50%_38%,rgba(255,103,221,0.42),rgba(94,64,168,0.58)_52%,rgba(14,10,30,0.86)_84%)]">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25 [background-image:radial-gradient(rgba(255,255,255,0.75)_1px,transparent_1.2px)] [background-size:9px_9px]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-5 -left-4 size-16 rounded-full bg-[#ff5fd8]/30 blur-xl"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 -bottom-5 size-16 rounded-full bg-[#57ff9a]/25 blur-xl"
        />
        <ChibiEditorGlyph className="relative size-12 drop-shadow-[0_3px_6px_rgba(0,0,0,0.4)] md:size-[4.5rem]" />
      </span>
      {hasChibi && (
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 size-1.5 rounded-full md:top-2.5 md:right-2.5 bg-[#57ff9a] shadow-[0_0_6px_#57ff9a]"
        />
      )}
    </button>
  );
}
