"use client";

import { PEOPLE_DOCK_TILE } from "./PeopleDock";
import { AudioSpeakerGlyph } from "./SiteAudio";

interface PeopleMuteToggleProps {
  /** Site-wide mute state. */
  muted: boolean;
  onToggle: () => void;
}

const LABEL_ON = "Mute audio across the site";
const LABEL_OFF = "Unmute audio across the site";

/**
 * Top-right site-wide mute toggle for the People space. It silences the
 * background soundtrack, the YouTube music player and the room chimes
 * without changing what is playing. Waves = audible, crossed speaker = muted.
 */
export default function PeopleMuteToggle({
  muted,
  onToggle,
}: PeopleMuteToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={muted ? LABEL_OFF : LABEL_ON}
      aria-pressed={muted}
      title={
        muted
          ? "Site audio muted — click to unmute everything"
          : "Mute all site audio (soundtrack, music player, room sounds)"
      }
      data-testid="people-mute-toggle"
      data-muted={muted}
      className={PEOPLE_DOCK_TILE}
    >
      <AudioSpeakerGlyph
        muted={muted}
        className={`size-[1.35rem] transition-[color,filter,transform] duration-200 sm:size-6 ${
          muted
            ? "scale-100 text-white/70 drop-shadow-[0_2px_5px_rgba(0,0,0,0.34)]"
            : "scale-105 text-white drop-shadow-[0_0_7px_rgba(248,233,180,0.85)]"
        }`}
      />
    </button>
  );
}
