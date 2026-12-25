"use client";

import { useEffect, useRef } from "react";

interface RoomAppHeaderProps {
  title: string;
  onClose: () => void;
}

/**
 * Shared full-screen header for apps opened inside the People space. Mirrors
 * the Chibi Editor's portal chrome: back control on the left, quiet app label
 * on the right, and initial focus moved to the back button.
 */
export default function RoomAppHeader({
  title,
  onClose,
}: RoomAppHeaderProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButtonRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <header className="relative flex shrink-0 items-center justify-between px-5 py-4 sm:px-10 sm:py-7">
      <button
        ref={closeButtonRef}
        type="button"
        onClick={onClose}
        className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/80 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
      >
        <span aria-hidden="true">←</span>
        Back to room
      </button>
      <span className="text-[11px] tracking-[0.28em] text-white/35 uppercase">
        {title}
      </span>
    </header>
  );
}
