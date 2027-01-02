"use client";

import { useEffect, useRef } from "react";
import { SPRITE_RUNS } from "./StardewBits";

/**
 * Tiny straw-hatted farmer who walks down (and back up) the stepping-stone
 * lane in the valley as the page scrolls. The path is progress-based: page
 * scroll maps onto the lane from just below the hero to just above the footer.
 *
 * Position is written straight to the element's transform once per animation
 * frame, so scrolling never triggers React renders. The walk cycle is a CSS
 * steps loop switched on only while the walker is actually moving; when idle
 * the standing frame is shown. Hidden by CSS below 1200px and when the visitor
 * prefers reduced motion, and the media queries are mirrored here so the
 * animation stays idle while hidden.
 */

const FRAMES = ["walker0", "walker1", "walker2", "walker3"] as const;
const SCALE = 2.5;
const LANE_TOP = 58;
const LANE_BOTTOM = 44;
const IDLE_DELAY_MS = 130;

const WALKER_BOUNDS = SPRITE_RUNS[FRAMES[0]].reduce(
  (acc, run) => ({
    w: Math.max(acc.w, run.x + run.w),
    h: Math.max(acc.h, run.y + 1),
  }),
  { w: 0, h: 0 },
);

export default function ScrollWalker() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    const ground = el?.closest<HTMLElement>(".sd-ground");
    if (!el || !ground) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const wide = window.matchMedia("(min-width: 1200px)");
    let raf = 0;
    let idleTimer: number | null = null;
    let lastY = Number.NaN;
    let lastScroll = window.scrollY;

    const stopWalking = () => {
      el.classList.remove("is-walking", "is-up");
      idleTimer = null;
    };

    const update = () => {
      raf = 0;
      if (reduced.matches || !wide.matches) {
        el.classList.remove("is-ready", "is-walking", "is-up");
        if (idleTimer !== null) {
          window.clearTimeout(idleTimer);
          idleTimer = null;
        }
        return;
      }

      const scrollY = window.scrollY;
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const progress =
        maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;
      const walkerH = el.offsetHeight || WALKER_BOUNDS.h * SCALE;
      const endY = Math.max(LANE_TOP, ground.offsetHeight - LANE_BOTTOM - walkerH);
      const y = LANE_TOP + progress * (endY - LANE_TOP);

      el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      el.classList.add("is-ready");

      const moved = !Number.isNaN(lastY) && Math.abs(y - lastY) > 0.3;
      if (moved) {
        el.classList.add("is-walking");
        el.classList.toggle("is-up", scrollY < lastScroll);
        if (idleTimer !== null) window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(stopWalking, IDLE_DELAY_MS);
      } else if (!Number.isNaN(lastY) && idleTimer === null) {
        // Scrolling against the top/bottom clamp: the walker cannot advance.
        el.classList.remove("is-walking", "is-up");
      }
      lastY = y;
      lastScroll = scrollY;
    };

    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(update);
    };
    const onVisibility = () => {
      if (!document.hidden) schedule();
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("visibilitychange", onVisibility);
    reduced.addEventListener?.("change", schedule);
    wide.addEventListener?.("change", schedule);
    // Content-height changes (fonts, wrapped copy, resized panels) shift the
    // end of the lane without a scroll or window resize.
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(schedule)
        : null;
    resizeObserver?.observe(ground);
    if (document.body) resizeObserver?.observe(document.body);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      resizeObserver?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.removeEventListener?.("change", schedule);
      wide.removeEventListener?.("change", schedule);
    };
  }, []);

  return (
    <div ref={ref} className="sd-walker" aria-hidden="true">
      <svg
        className="sd-walker__art"
        width={WALKER_BOUNDS.w * SCALE}
        height={WALKER_BOUNDS.h * SCALE}
        viewBox={`0 0 ${WALKER_BOUNDS.w} ${WALKER_BOUNDS.h}`}
        focusable="false"
      >
        {FRAMES.map((name, i) => (
          <g key={name} className={`sd-walker__frame sd-walker__frame--${i}`}>
            {SPRITE_RUNS[name].map((run) => (
              <rect
                key={`${run.x}-${run.y}`}
                x={run.x + 0.04}
                y={run.y + 0.04}
                width={run.w - 0.08}
                height={0.92}
                fill={run.fill}
              />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
