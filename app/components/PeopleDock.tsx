"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type CSSProperties,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Vector3 } from "three";
import type { World } from "../lib/room/world";
import { chime } from "../lib/room/sound";

export interface PeopleDockItem {
  key: string;
  /** Small iOS-style label shown above the icon on hover / keyboard focus. */
  label?: string;
  /** Scale added at the pointer (icons magnify when hovered). */
  growth?: number;
  /** Play the shared home click when the pointer enters this item. */
  hoverSound?: boolean;
  /** World-space anchor the icon is projected from each frame (desktop). */
  anchor?: { x: number; y: number; z: number };
  className?: string;
  content: ReactNode;
}

/** Shared beveled glass tile used by the top-corner icon buttons. */
export const PEOPLE_DOCK_TILE =
  "people-glass-icon flex size-9 shrink-0 items-center justify-center rounded-[0.95rem] p-0 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80 transition-transform duration-150 ease-out hover:scale-[1.28] focus-visible:scale-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 sm:size-10 sm:rounded-[1.05rem]";

const DEFAULT_GROWTH = 0.3;
const ICON_INFLUENCE = 46;
const LIFT_PER_SCALE = 14;
const FOCUS_SCALE = 1.28;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function setSlotScale(slot: HTMLDivElement | null, scale: number) {
  if (!slot) return;
  slot.style.setProperty("--dock-scale", scale.toFixed(3));
  slot.style.setProperty(
    "--dock-lift",
    `${(-(scale - 1) * LIFT_PER_SCALE).toFixed(1)}px`,
  );
}

function resetSlot(slot: HTMLDivElement | null) {
  if (!slot) return;
  slot.style.removeProperty("--dock-scale");
  slot.style.removeProperty("--dock-lift");
}

/**
 * Oval orbit of glass icons surrounding the People scene. Hovering an icon
 * magnifies it (with a gentle falloff to its nearest neighbours) and lifts it
 * slightly; keyboard focus grows the focused item. Touch and reduced-motion
 * users keep a static ring. Each icon flips in sequentially once Mainak lands.
 */
export default function PeopleDock({
  items,
  getWorld,
}: {
  items: PeopleDockItem[];
  getWorld?: () => World | null;
}) {
  const orbitRef = useRef<HTMLElement | null>(null);
  const slotsRef = useRef<Array<HTMLDivElement | null>>([]);
  const itemsRef = useRef<Array<HTMLDivElement | null>>([]);

  // Project each world anchor through the live camera every frame so the
  // icons are tied to the 3D room (they orbit and shift with the camera).
  // Narrow screens use the responsive CSS oval layout instead.
  useEffect(() => {
    let raf = 0;
    const point = new Vector3();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const world = getWorld?.();
      const orbit = orbitRef.current;
      if (!world || !orbit) return;
      const width = orbit.clientWidth;
      const height = orbit.clientHeight;
      if (width < 1 || height < 1) return;
      if (width < 768) {
        slotsRef.current.forEach((slot) => {
          if (!slot) return;
          slot.style.removeProperty("left");
          slot.style.removeProperty("top");
          slot.style.visibility = "";
        });
        return;
      }
      const camera = world.camera;
      slotsRef.current.forEach((slot, index) => {
        if (!slot) return;
        const anchor = items[index]?.anchor;
        if (!anchor) return;
        point.set(anchor.x, anchor.y, anchor.z).project(camera);
        if (point.z > 1) {
          slot.style.visibility = "hidden";
          return;
        }
        slot.style.visibility = "";
        slot.style.left = `${((point.x * 0.5 + 0.5) * width).toFixed(1)}px`;
        slot.style.top = `${((-point.y * 0.5 + 0.5) * height).toFixed(1)}px`;
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [getWorld, items]);

  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === "touch" || prefersReducedMotion()) return;
      const orbit = orbitRef.current;
      if (!orbit) return;
      const rect = orbit.getBoundingClientRect();
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;
      slotsRef.current.forEach((slot, index) => {
        if (!slot) return;
        // offsetLeft/offsetTop are the CSS left/top coordinates; the slot's
        // translate(-50%, -50%) makes those its visual centre.
        const dx = pointerX - slot.offsetLeft;
        const dy = pointerY - slot.offsetTop;
        const distance = Math.hypot(dx, dy);
        const growth = items[index]?.growth ?? DEFAULT_GROWTH;
        const scale =
          1 +
          growth *
            Math.exp(
              -(distance * distance) / (2 * ICON_INFLUENCE * ICON_INFLUENCE),
            );
        if (slot.contains(document.activeElement)) return;
        setSlotScale(itemsRef.current[index], scale);
      });
    },
    [items],
  );

  const resetAll = useCallback(() => {
    itemsRef.current.forEach(resetSlot);
  }, []);

  const handleFocus = useCallback(
    (event: FocusEvent<HTMLDivElement>, index: number) => {
      if (prefersReducedMotion()) return;
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        const growth = items[index]?.growth ?? DEFAULT_GROWTH;
        setSlotScale(
          itemsRef.current[index],
          growth <= 0.1 ? 1 + growth : Math.max(FOCUS_SCALE, 1 + growth * 0.7),
        );
      }
    },
    [items],
  );

  const handleBlur = useCallback(
    (event: FocusEvent<HTMLDivElement>, index: number) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        resetSlot(itemsRef.current[index]);
      }
    },
    [],
  );

  return (
    <nav
      ref={orbitRef}
      aria-label="People space controls"
      data-testid="people-dock"
      onPointerMove={handlePointerMove}
      onPointerLeave={resetAll}
      onPointerCancel={resetAll}
      onBlur={resetAll}
      className="people-orbit"
    >
      {items.map((item, index) => (
        <div
          key={item.key}
          ref={(element) => {
            slotsRef.current[index] = element;
          }}
          onFocus={(event) => handleFocus(event, index)}
          onBlur={(event) => handleBlur(event, index)}
          onPointerEnter={(event) => {
            if (event.pointerType !== "touch" && item.hoverSound) {
              chime.playHover();
            }
          }}
          onPointerLeave={resetAll}
          className={`people-orbit-slot flex items-center justify-center people-orbit-${item.key} ${item.className ?? ""}`}
        >
          <div
            style={{ "--flip-delay": `${index * 120}ms` } as CSSProperties}
            className="people-dock-slot"
          >
            <div className="group relative flex flex-col items-center">
              {item.label && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-[0.85rem] border border-white/45 bg-white/20 px-3 py-1 text-[11px] leading-none font-semibold tracking-[0.01em] whitespace-nowrap text-white opacity-0 shadow-[0_8px_22px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.4)] backdrop-blur-2xl transition-all duration-150 group-hover:-translate-y-0.5 group-hover:opacity-100 group-focus-within:opacity-100"
                >
                  {item.label}
                </span>
              )}
              <div
                ref={(element) => {
                  itemsRef.current[index] = element;
                }}
                className="people-dock-item"
              >
                {item.content}
              </div>
            </div>
          </div>
        </div>
      ))}
    </nav>
  );
}
