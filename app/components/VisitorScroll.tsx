"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import Image from "next/image";

interface VisitorScrollProps {
  /** Visitors on the public site right now (null until known). */
  online: number | null;
  /** Unique browsers ever recorded (null until known). */
  totalVisitors: number | null;
  notesCount: number;
}

const LEDGER_OPENED = "December 2026";
const CLOSE_MS = 580;

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * One thick wound-paper roll sitting at the top or bottom of the unfurled
 * ledger. Two caps with visible spiral layers, little knobs poking out of
 * the ends and a lit cylinder between them — matching the aged parchment
 * sheet in the middle.
 */
function ScrollRoll({ variant }: { variant: "top" | "bottom" }) {
  const id = `vsr-${variant}`;
  return (
    <svg
      viewBox="0 0 560 84"
      className="visitor-scroll-roll-svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6f4a24" />
          <stop offset="0.1" stopColor="#b98a51" />
          <stop offset="0.26" stopColor="#e9c187" />
          <stop offset="0.42" stopColor="#f6dcae" />
          <stop offset="0.58" stopColor="#d6a668" />
          <stop offset="0.8" stopColor="#936437" />
          <stop offset="1" stopColor="#4f3218" />
        </linearGradient>
        <radialGradient id={`${id}-cap`} cx="38%" cy="32%" r="78%">
          <stop offset="0" stopColor="#f6ddb0" />
          <stop offset="0.45" stopColor="#d2a163" />
          <stop offset="0.82" stopColor="#8f6233" />
          <stop offset="1" stopColor="#5c3a1b" />
        </radialGradient>
        <linearGradient id={`${id}-knob`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8d6438" />
          <stop offset="0.5" stopColor="#4f3218" />
          <stop offset="1" stopColor="#2a180a" />
        </linearGradient>
        <linearGradient id={`${id}-endshade`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2c1808" stopOpacity="0.6" />
          <stop offset="0.09" stopColor="#2c1808" stopOpacity="0" />
          <stop offset="0.91" stopColor="#2c1808" stopOpacity="0" />
          <stop offset="1" stopColor="#2c1808" stopOpacity="0.6" />
        </linearGradient>
      </defs>

      {/* knobs poking out past each roll end */}
      <ellipse cx="10" cy="42" rx="8" ry="9.5" fill={`url(#${id}-knob)`} />
      <ellipse cx="550" cy="42" rx="8" ry="9.5" fill={`url(#${id}-knob)`} />

      {/* wound cylinder */}
      <path
        d="M36 19 C 90 15 170 21 280 18 C 390 15 470 21 524 19 L 522 65 C 470 69 390 63 280 66 C 170 69 90 63 38 65 Z"
        fill={`url(#${id}-body)`}
      />
      {/* paper layers wrapping the cylinder */}
      <path
        d="M44 31 C 120 28 210 33 280 31 C 360 29 440 33 520 30"
        fill="none"
        stroke="#fff0d0"
        strokeOpacity="0.3"
        strokeWidth="1.6"
      />
      <path
        d="M44 50 C 130 54 200 48 282 51 C 360 54 440 49 520 52"
        fill="none"
        stroke="#5c3a1c"
        strokeOpacity="0.34"
        strokeWidth="1.6"
      />
      <path
        d="M40 58 C 120 61 210 56 282 59 C 370 61 450 57 522 60"
        fill="none"
        stroke="#4a2d14"
        strokeOpacity="0.3"
        strokeWidth="1.4"
      />
      <ellipse
        cx="190"
        cy="28"
        rx="120"
        ry="4"
        fill="#fff3d4"
        opacity="0.16"
      />
      <path
        d="M36 19 C 90 15 170 21 280 18 C 390 15 470 21 524 19 L 522 65 C 470 69 390 63 280 66 C 170 69 90 63 38 65 Z"
        fill={`url(#${id}-endshade)`}
      />

      {/* left spiral end */}
      <ellipse
        cx="34"
        cy="42"
        rx="23"
        ry="31"
        fill={`url(#${id}-cap)`}
        stroke="#5a3819"
        strokeWidth="1.6"
      />
      <g transform="rotate(-8 34 42)" fill="none">
        <ellipse
          cx="34"
          cy="42"
          rx="18"
          ry="25"
          stroke="#6b4622"
          strokeOpacity="0.6"
          strokeWidth="1.4"
        />
        <ellipse
          cx="34"
          cy="42"
          rx="13"
          ry="18.5"
          stroke="#f7e2b8"
          strokeOpacity="0.4"
          strokeWidth="1.2"
        />
        <ellipse
          cx="34"
          cy="42"
          rx="8"
          ry="12"
          stroke="#6b4622"
          strokeOpacity="0.65"
          strokeWidth="1.3"
        />
        <ellipse
          cx="34"
          cy="42"
          rx="3.6"
          ry="6"
          fill="#4e3016"
          fillOpacity="0.8"
          stroke="#f1d6a4"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
      </g>

      {/* right spiral end */}
      <g transform="translate(560 0) scale(-1 1)">
        <ellipse
          cx="34"
          cy="42"
          rx="23"
          ry="31"
          fill={`url(#${id}-cap)`}
          stroke="#5a3819"
          strokeWidth="1.6"
        />
        <g transform="rotate(-8 34 42)" fill="none">
          <ellipse
            cx="34"
            cy="42"
            rx="18"
            ry="25"
            stroke="#6b4622"
            strokeOpacity="0.6"
            strokeWidth="1.4"
          />
          <ellipse
            cx="34"
            cy="42"
            rx="13"
            ry="18.5"
            stroke="#f7e2b8"
            strokeOpacity="0.4"
            strokeWidth="1.2"
          />
          <ellipse
            cx="34"
            cy="42"
            rx="8"
            ry="12"
            stroke="#6b4622"
            strokeOpacity="0.65"
            strokeWidth="1.3"
          />
          <ellipse
            cx="34"
            cy="42"
            rx="3.6"
            ry="6"
            fill="#4e3016"
            fillOpacity="0.8"
            stroke="#f1d6a4"
            strokeOpacity="0.35"
            strokeWidth="1"
          />
        </g>
      </g>
    </svg>
  );
}

/**
 * The Ledger of Wanderers: an ancient rolled parchment tucked into the
 * top-left of the People room. Clicking it unfurls between two thick paper
 * rolls and lists live site figures (wanderers here now, all-time recorded
 * visitors) plus a few quiet facts about the site. Purely fed by the
 * existing presence context; no extra API calls.
 */
export default function VisitorScroll({
  online,
  totalVisitors,
  notesCount,
}: VisitorScrollProps) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [closing, setClosing] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sealRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const openScroll = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
      setClosing(false);
      setShown(true);
      return;
    }
    setClosing(false);
    setOpen(true);
  }, []);

  const closeScroll = useCallback(() => {
    if (closeTimerRef.current !== null) return;
    // Under reduced motion the roll-up is skipped entirely, so don't hold the
    // dialog on screen for the animation duration.
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setShown(false);
      setClosing(false);
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    setShown(false);
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
      setClosing(false);
      triggerRef.current?.focus();
    }, CLOSE_MS);
  }, []);

  // Kick off the unfurl one frame after mounting so the CSS transition runs.
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  // Publish the rendered sheet height as a CSS variable so the unroll can
  // animate its clip height in pixels. The bottom roll sits in normal flow
  // after the clip, so it stays glued to the paper's visible bottom edge for
  // the whole animation (animating grid `fr` rows lets the two drift apart).
  useLayoutEffect(() => {
    if (!open) return;
    const frame = frameRef.current;
    const sheet = sheetRef.current;
    if (!frame || !sheet) return;
    const sync = () => {
      // The opening frame is scaled (0.965 -> 1), so divide out that transform
      // to publish the sheet's true layout height rather than its painted one.
      const rect = sheet.getBoundingClientRect();
      const scale =
        frame.offsetWidth > 0
          ? frame.getBoundingClientRect().width / frame.offsetWidth
          : 1;
      const height = scale > 0 ? rect.height / scale : rect.height;
      frame.style.setProperty("--visitor-scroll-sheet-h", `${height}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(sheet);
    return () => {
      observer.disconnect();
      frame.style.removeProperty("--visitor-scroll-sheet-h");
    };
  }, [open]);

  // Focus the wax-seal close button and wire Esc while the ledger is open.
  useEffect(() => {
    if (!open) return;
    sealRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Keep this Escape from also reaching the room's global handler,
        // which would otherwise leave the People space behind the closing scroll.
        event.preventDefault();
        event.stopPropagation();
        closeScroll();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, closeScroll]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    },
    [],
  );

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const root = dialogRef.current;
    if (!root) return;
    const focusable = Array.from(
      root.querySelectorAll<HTMLElement>(
        "button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])",
      ),
    ).filter((el) => el.getClientRects().length > 0);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const inside = active instanceof Node && root.contains(active);
    if (event.shiftKey) {
      if (!inside || active === first) {
        event.preventDefault();
        last.focus();
      }
    } else if (!inside || active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const hasCounts = online !== null && totalVisitors !== null;
  const triggerTitle = hasCounts
    ? `${online} online now · ${totalVisitors} visitors all time — open the ledger`
    : "Open the visitors' ledger";
  const triggerLabel = hasCounts
    ? `Open the visitors' ledger — ${online} online now, ${totalVisitors} visitors all time`
    : "Open the visitors' ledger";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={openScroll}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="visitor-scroll-dialog"
        aria-label={triggerLabel}
        title={triggerTitle}
        data-testid="people-online-count"
        className="visitor-scroll-trigger"
      >
        <span className="visitor-scroll-idle" aria-hidden="true">
          <Image
            src="/images/scroll-icon.webp"
            alt=""
            width={360}
            height={338}
            draggable={false}
            loading="eager"
            className="visitor-scroll-icon"
            aria-hidden="true"
          />
        </span>
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className={`visitor-scroll-layer${shown ? " is-open" : ""}`}
              data-closing={closing ? "true" : undefined}
            >
              <div
                className="visitor-scroll-backdrop"
                aria-hidden="true"
                onClick={closeScroll}
              />
              <div className="visitor-scroll-stage">
                <div
                  ref={(node) => {
                    dialogRef.current = node;
                    frameRef.current = node;
                  }}
                  id="visitor-scroll-dialog"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="visitor-scroll-title"
                  data-testid="visitor-scroll-dialog"
                  className={`visitor-scroll-frame${shown ? " is-open" : ""}`}
                  onKeyDown={onDialogKeyDown}
                >
                  <div
                    className="visitor-scroll-roll visitor-scroll-roll--top"
                    aria-hidden="true"
                  >
                    <ScrollRoll variant="top" />
                  </div>
                  <div className="visitor-scroll-unroll">
                    <div className="visitor-scroll-unroll-inner">
                      <div ref={sheetRef} className="visitor-scroll-sheet">
                        <div className="visitor-scroll-paper">
                          <header className="visitor-scroll-head">
                            <p className="visitor-scroll-kicker">
                              <span aria-hidden="true">✦</span> mdeyOS{" "}
                              <span aria-hidden="true">✦</span>
                            </p>
                            <h2
                              id="visitor-scroll-title"
                              className="visitor-scroll-title"
                            >
                              The Ledger of Wanderers
                            </h2>
                            <div
                              className="visitor-scroll-rule"
                              aria-hidden="true"
                            >
                              <span>❦</span>
                            </div>
                          </header>

                          <div className="visitor-scroll-stats">
                            <div className="visitor-scroll-stat">
                              <span className="visitor-scroll-stat-label">
                                Here now
                              </span>
                              <span className="visitor-scroll-stat-value visitor-scroll-stat-value--online">
                                {online !== null && (
                                  <span
                                    className="visitor-scroll-live-dot"
                                    aria-hidden="true"
                                  />
                                )}
                                {online ?? "—"}
                              </span>
                              <span className="visitor-scroll-stat-note">
                                wandering right now
                              </span>
                            </div>
                            <span
                              className="visitor-scroll-divider"
                              aria-hidden="true"
                            />
                            <div className="visitor-scroll-stat">
                              <span className="visitor-scroll-stat-label">
                                Recorded
                              </span>
                              <span className="visitor-scroll-stat-value">
                                {totalVisitors ?? "—"}
                              </span>
                              <span className="visitor-scroll-stat-note">
                                since the first snow
                              </span>
                            </div>
                          </div>

                          <div
                            className="visitor-scroll-rule visitor-scroll-rule--small"
                            aria-hidden="true"
                          >
                            <span>❧</span>
                          </div>

                          <ul className="visitor-scroll-meta">
                            <li>
                              Ledger opened <strong>{LEDGER_OPENED}</strong>
                            </li>
                            <li>
                              <strong>
                                {countLabel(notesCount, "note", "notes")}
                              </strong>{" "}
                              in the archive
                            </li>
                          </ul>

                          <footer className="visitor-scroll-foot">
                            <p className="visitor-scroll-signoff">
                              kept by Mainak Dey · Bengaluru
                            </p>
                            <button
                              type="button"
                              className="visitor-scroll-rollup"
                              onClick={closeScroll}
                            >
                              roll it up
                            </button>
                          </footer>

                          <button
                            ref={sealRef}
                            type="button"
                            className="visitor-scroll-seal"
                            onClick={closeScroll}
                            aria-label="Roll up the ledger"
                            title="Roll up the ledger"
                          >
                            <svg
                              viewBox="0 0 72 72"
                              aria-hidden="true"
                              focusable="false"
                            >
                              <defs>
                                <radialGradient
                                  id="vsd-wax"
                                  cx="36%"
                                  cy="32%"
                                  r="78%"
                                >
                                  <stop offset="0" stopColor="#ef8c6d" />
                                  <stop offset="0.42" stopColor="#c44737" />
                                  <stop offset="0.8" stopColor="#8f2b22" />
                                  <stop offset="1" stopColor="#641913" />
                                </radialGradient>
                              </defs>
                              <path
                                d="M36 4c6-2 10 1 14 3 5 0 9 3 10 8 3 4 5 8 4 13 2 5-1 9-3 13 0 5-4 9-9 10-4 3-8 5-13 4-5 2-9-1-13-3-5 0-9-3-10-8-3-4-5-8-4-13-2-5 1-9 3-13 0-5 4-9 9-10 4-3 8-5 12-4z"
                                fill="url(#vsd-wax)"
                              />
                              <circle
                                cx="36"
                                cy="36"
                                r="22.5"
                                fill="none"
                                stroke="#f5c7a4"
                                strokeOpacity="0.45"
                                strokeWidth="1.2"
                                strokeDasharray="1.6 3"
                              />
                              <circle cx="36" cy="32.5" r="4.2" fill="#f8d9a6" />
                              <path
                                d="M22 43.5 30 37.5 35 41.2 41.5 34.5 50 43.5"
                                fill="none"
                                stroke="#f8d9a6"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              <path
                                d="M25 47.5h22"
                                fill="none"
                                stroke="#f8d9a6"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                                opacity="0.85"
                              />
                              <ellipse
                                cx="28"
                                cy="20"
                                rx="9"
                                ry="4"
                                fill="#ffffff"
                                opacity="0.16"
                                transform="rotate(-24 28 20)"
                              />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div
                    className="visitor-scroll-roll visitor-scroll-roll--bottom"
                    aria-hidden="true"
                  >
                    <ScrollRoll variant="bottom" />
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
