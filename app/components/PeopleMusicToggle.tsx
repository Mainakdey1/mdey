"use client";

import { PEOPLE_DOCK_TILE } from "./PeopleDock";

interface PeopleMusicToggleProps {
  playing: boolean;
  ready: boolean;
  onToggle: () => void;
}

/**
 * Top-right RGB neon equalizer icon for the People space. It echoes the
 * outlined neon bar look of a sound-wave wall sign, drawn in a red → green →
 * blue neon gradient with a tube-like glow. While YouTube is playing each
 * bar bounces up and down from the shared baseline; paused, they rest still.
 */
export default function PeopleMusicToggle({
  playing,
  ready,
  onToggle,
}: PeopleMusicToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!ready}
      aria-label={playing ? "Pause music" : "Play music"}
      aria-pressed={playing}
      title={
        !ready
          ? "Music is tuning in…"
          : playing
            ? "Pause music"
            : "Play music"
      }
      data-testid="people-music-neon-toggle"
      data-playing={playing}
      className={`${PEOPLE_DOCK_TILE} group disabled:cursor-wait`}
    >
      <svg
        viewBox="0 0 76 46"
        aria-hidden="true"
        className={`neon-music-svg h-5 w-7 overflow-visible sm:h-6 sm:w-8 ${
          playing ? "is-playing" : ""
        }`}
      >
        <defs>
          <linearGradient
            id="mdey-neon-eq-rgb"
            x1="2"
            y1="23"
            x2="74"
            y2="23"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#ff2f6d" />
            <stop offset="0.25" stopColor="#ff5fd8" />
            <stop offset="0.5" stopColor="#57ff9a" />
            <stop offset="0.75" stopColor="#3fd4ff" />
            <stop offset="1" stopColor="#6f6bff" />
          </linearGradient>
          <filter
            id="mdey-neon-eq-glow"
            x="-30%"
            y="-30%"
            width="160%"
            height="160%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur stdDeviation="1.3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g filter="url(#mdey-neon-eq-glow)">
          {/* Eight hollow neon equalizer bars, heights taken from the
              reference sound-wave sign. Each rect scales from the baseline. */}
          <g
            fill="url(#mdey-neon-eq-rgb)"
            fillOpacity="0.08"
            stroke="url(#mdey-neon-eq-rgb)"
            strokeWidth="1.35"
          >
            <rect
              className="neon-eq-bar neon-eq-1"
              x="1.3"
              y="20"
              width="6.2"
              height="22"
              rx="1.6"
              vectorEffect="non-scaling-stroke"
            />
            <rect
              className="neon-eq-bar neon-eq-2"
              x="10.9"
              y="37"
              width="6.2"
              height="5"
              rx="1.6"
              vectorEffect="non-scaling-stroke"
            />
            <rect
              className="neon-eq-bar neon-eq-3"
              x="20.5"
              y="9"
              width="6.2"
              height="33"
              rx="1.6"
              vectorEffect="non-scaling-stroke"
            />
            <rect
              className="neon-eq-bar neon-eq-4"
              x="30.1"
              y="27"
              width="6.2"
              height="15"
              rx="1.6"
              vectorEffect="non-scaling-stroke"
            />
            <rect
              className="neon-eq-bar neon-eq-5"
              x="39.7"
              y="14"
              width="6.2"
              height="28"
              rx="1.6"
              vectorEffect="non-scaling-stroke"
            />
            <rect
              className="neon-eq-bar neon-eq-6"
              x="49.3"
              y="10"
              width="6.2"
              height="32"
              rx="1.6"
              vectorEffect="non-scaling-stroke"
            />
            <rect
              className="neon-eq-bar neon-eq-7"
              x="58.9"
              y="31"
              width="6.2"
              height="11"
              rx="1.6"
              vectorEffect="non-scaling-stroke"
            />
            <rect
              className="neon-eq-bar neon-eq-8"
              x="68.5"
              y="20"
              width="6.2"
              height="22"
              rx="1.6"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        </g>
      </svg>
    </button>
  );
}
