"use client";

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
      className="group relative flex h-10 w-[3.5rem] shrink-0 items-center justify-center rounded-2xl bg-[#080b11]/35 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06),0_8px_24px_rgba(0,0,0,0.3)] backdrop-blur-md transition hover:scale-[1.03] hover:bg-[#080b11]/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-wait disabled:opacity-45 sm:h-12 sm:w-[5.25rem]"
    >
      <svg
        viewBox="0 0 76 46"
        aria-hidden="true"
        className={`neon-music-svg h-8 w-[3.25rem] overflow-visible sm:h-[2.9rem] sm:w-[4.8rem] ${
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
