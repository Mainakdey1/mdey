"use client";

import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

interface WindowProps {
  title: string;
  icon: ReactNode;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  active: boolean;
  minimized: boolean;
  /** Tron mode: dark teal/cyan title bar instead of the classic blue. */
  tron?: boolean;
  onFocus: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onMove: (x: number, y: number) => void;
  children: ReactNode;
}

interface DragState {
  pointerId: number;
  dx: number;
  dy: number;
}

export default function Window({
  title,
  icon,
  x,
  y,
  width,
  height,
  zIndex,
  active,
  minimized,
  tron = false,
  onFocus,
  onClose,
  onMinimize,
  onMove,
  children,
}: WindowProps) {
  const dragRef = useRef<DragState | null>(null);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // On small screens windows fill the viewport, so dragging is disabled.
    if (window.matchMedia("(max-width: 639px)").matches) return;

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort (e.g. synthetic pointer events).
    }
    dragRef.current = {
      pointerId: event.pointerId,
      dx: event.clientX - x,
      dy: event.clientY - y,
    };
    onFocus();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    // Keep at least part of the title bar on screen and above the taskbar.
    const minX = 96 - width;
    const maxX = window.innerWidth - 96;
    const maxY = window.innerHeight - 44 - 32;
    const nextX = Math.min(maxX, Math.max(minX, event.clientX - drag.dx));
    const nextY = Math.min(maxY, Math.max(0, event.clientY - drag.dy));
    onMove(Math.round(nextX), Math.round(nextY));
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      role="dialog"
      aria-label={title}
      onPointerDown={onFocus}
      style={{ left: x, top: y, width, height, zIndex }}
      className={`win-open absolute flex flex-col bg-[#c0c0c0] p-[3px] font-win text-black bevel-out max-sm:inset-x-0! max-sm:top-8! max-sm:bottom-12! max-sm:h-auto! max-sm:w-auto! ${
        minimized ? "hidden" : ""
      }`}
    >
      {/* Title bar */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={`flex h-7 shrink-0 touch-none items-center gap-1.5 px-1.5 select-none sm:cursor-move ${
          active
            ? tron
              ? "bg-gradient-to-r from-[#001b26] via-[#00536b] to-[#00a3c4] text-[#ecfeff]"
              : "bg-gradient-to-r from-[#000080] to-[#1084d0] text-white"
            : tron
              ? "bg-[#1d2d34] text-[#9fcfd8]"
              : "bg-[#808080] text-[#e6e3da]"
        }`}
      >
        <span className="shrink-0" aria-hidden="true">
          {icon}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-bold tracking-wide">
          {title}
        </span>

        <button
          type="button"
          aria-label={`Minimize ${title}`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onMinimize}
          className="flex size-[18px] shrink-0 items-center justify-center bg-[#c0c0c0] text-black bevel-out hover:bg-[#d4d0c8] focus-visible:outline-1 focus-visible:outline-black"
        >
          <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden="true">
            <path d="M1 8h8" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={`Close ${title}`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onClose}
          className="flex size-[18px] shrink-0 items-center justify-center bg-[#c0c0c0] text-black bevel-out hover:bg-[#d4d0c8] focus-visible:outline-1 focus-visible:outline-black"
        >
          <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden="true">
            <path
              d="M1.5 1.5l7 7M8.5 1.5l-7 7"
              stroke="currentColor"
              strokeWidth="1.6"
            />
          </svg>
        </button>
      </div>

      {/* Window body */}
      <div className="bevel-in relative mt-[3px] min-h-0 flex-1 overflow-hidden bg-[#0c0f0e]">
        {children}
      </div>
    </div>
  );
}
