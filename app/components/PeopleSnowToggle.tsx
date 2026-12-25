"use client";

import { PEOPLE_DOCK_TILE } from "./PeopleDock";

interface PeopleSnowToggleProps {
  enabled: boolean;
  onToggle: () => void;
}

/**
 * Top-right snow mode toggle for the People space. It controls the holiday
 * scene as one unit: falling snow plus the Christmas tree lights. The icon
 * glows icy white while active.
 */
export default function PeopleSnowToggle({
  enabled,
  onToggle,
}: PeopleSnowToggleProps) {
  const label = enabled
    ? "Turn snow and Christmas tree lights off"
    : "Turn snow and Christmas tree lights on";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={enabled}
      title={enabled ? "Snow + tree lights: on" : "Snow + tree lights: off"}
      data-testid="people-snow-toggle"
      data-snow-on={enabled}
      className={PEOPLE_DOCK_TILE}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`size-[1.35rem] transition-[color,filter,transform] duration-200 sm:size-6 ${
          enabled
            ? "scale-110 text-white drop-shadow-[0_0_7px_rgba(191,229,255,0.95)]"
            : "scale-100 text-white/75 drop-shadow-[0_2px_5px_rgba(0,0,0,0.34)]"
        }`}
      >
        {[0, 60, 120].map((angle) => (
          <g key={angle} transform={`rotate(${angle} 12 12)`}>
            <path d="M12 2.6v18.8" />
            <path d="m12 6.1-2.3-1.9M12 6.1l2.3-1.9" />
            <path d="m12 17.9-2.3 1.9M12 17.9l2.3 1.9" />
          </g>
        ))}
        <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}
