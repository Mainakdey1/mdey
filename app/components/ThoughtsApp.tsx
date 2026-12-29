"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type UIEvent,
} from "react";
import {
  formatThoughtDate,
  getAllThoughts,
  getThought,
} from "../lib/thoughts";
import RoomAppHeader from "./RoomAppHeader";
import { AudioSpeakerGlyph, useSiteAudio } from "./SiteAudio";
import ThoughtsLandscape from "./ThoughtsLandscape";
import ThoughtsReader from "./ThoughtsReader";

interface ThoughtsAppProps {
  /** Present when opened inside the People space portal instead of a route. */
  onClose?: () => void;
  /** Origin geometry for the People portal expansion transition. */
  overlayStyle?: CSSProperties;
  /** True while the portal is collapsing back to the My thoughts icon. */
  closing?: boolean;
  /** Article slug for the standalone /thoughts/[slug] route. */
  initialSlug?: string;
}

function ThoughtCardArt({ index }: { index: number }) {
  const skyId = `thoughts-card-sky-${index}`;
  const glowId = `thoughts-card-glow-${index}`;
  return (
    <svg
      viewBox="0 0 200 200"
      preserveAspectRatio="xMidYMid slice"
      className="thoughts-card-art-svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2f666c" />
          <stop offset="56%" stopColor="#6fa69e" />
          <stop offset="100%" stopColor="#d7e9dd" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fdf6cf" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#fdf6cf" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="200" height="200" fill={`url(#${skyId})`} />
      <circle cx="128" cy="88" r="58" fill={`url(#${glowId})`} />
      <circle cx="128" cy="88" r="14" fill="#fbf4cc" />
      <path
        d="M0 134 L38 112 L72 128 L108 94 L142 122 L170 106 L200 126 L200 200 L0 200 Z"
        fill="#9cc5b7"
        opacity="0.85"
      />
      <path
        d="M0 154 L40 132 L76 150 L112 122 L150 148 L176 136 L200 150 L200 200 L0 200 Z"
        fill="#5f9993"
      />
      <path
        d="M0 178 C44 164 88 178 132 168 C162 160 184 172 200 166 L200 200 L0 200 Z"
        fill="#1d4644"
      />
      <g fill="#173b3a">
        <path d="M22 200 C24 184 30 174 36 164 C34 178 32 190 32 200 Z" />
        <path d="M34 200 C36 182 42 172 50 160 C46 176 42 188 42 200 Z" />
        <path d="M164 200 C166 184 172 176 178 166 C176 180 174 190 174 200 Z" />
        <path d="M174 200 C176 186 182 178 190 170 C186 182 182 192 182 200 Z" />
      </g>
    </svg>
  );
}

/**
 * Shared My thoughts app for /thoughts, /thoughts/[slug] and the People-room
 * overlay. A misty dawn valley (CSS/SVG only) wraps a quiet field-notes index
 * and an editorial reader.
 */
export default function ThoughtsApp({
  onClose,
  overlayStyle,
  closing = false,
  initialSlug,
}: ThoughtsAppProps) {
  const overlay = Boolean(onClose);
  const siteAudio = useSiteAudio();
  const thoughts = getAllThoughts();
  const initial = initialSlug
    ? (getThought(initialSlug)?.slug ?? null)
    : null;
  const [activeSlug, setActiveSlug] = useState<string | null>(initial);
  const activeThought = activeSlug ? getThought(activeSlug) : null;
  const scrollRef = useRef<HTMLDivElement>(null);

  // Reset scroll position and depth when moving between index and reader.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
    el.style.setProperty("--tscroll", "0");
  }, [activeSlug]);

  // Keep the document title in sync for client-side standalone navigation.
  useEffect(() => {
    if (overlay) return;
    const thought = activeSlug ? getThought(activeSlug) : null;
    document.title = thought
      ? `${thought.title} — My thoughts — Mainak Dey`
      : "My thoughts — Mainak Dey";
  }, [activeSlug, overlay]);

  // Browser Back/Forward on standalone: mirror /thoughts and /thoughts/[slug].
  useEffect(() => {
    if (overlay) return;
    const onPopState = () => {
      const segments = window.location.pathname.split("/").filter(Boolean);
      const slug = segments[1] ? decodeURIComponent(segments[1]) : null;
      setActiveSlug(slug && getThought(slug) ? slug : null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [overlay]);

  const openThought = (slug: string) => {
    setActiveSlug(slug);
    if (!overlay) {
      window.history.pushState({ thoughtsPost: slug }, "", `/thoughts/${slug}`);
    }
  };

  const closeThought = () => {
    if (overlay) {
      setActiveSlug(null);
      return;
    }
    // If we pushed this article from the index, let Back undo it cleanly;
    // otherwise (direct deep link) replace the current entry with /thoughts.
    if (window.history.state && window.history.state.thoughtsPost) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, "", "/thoughts");
    setActiveSlug(null);
  };

  const handleOpenClick = (
    event: ReactMouseEvent<HTMLAnchorElement>,
    slug: string,
  ) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    openThought(slug);
  };

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const hero = el.querySelector<HTMLElement>(".thoughts-hero");
    const span = Math.max(1, (hero?.offsetHeight ?? window.innerHeight) * 0.72);
    const progress = Math.min(1, Math.max(0, el.scrollTop / span));
    el.style.setProperty("--tscroll", progress.toFixed(3));
  };

  const scrollToNotes = () => {
    const el = scrollRef.current;
    if (!el) return;
    const notes = el.querySelector<HTMLElement>("#thoughts-notes");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    notes?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  };

  const indexView = (
    <div key="index" className="thoughts-index">
      <section className="thoughts-hero" aria-labelledby="thoughts-title">
        <ThoughtsLandscape />
        <div className="thoughts-hero-mist" aria-hidden="true" />
        <div className="thoughts-hero-copy">
          <p className="thoughts-kicker">
            <span className="thoughts-kicker-dot" aria-hidden="true" />
            Notes &amp; essays
          </p>
          <h1 id="thoughts-title" className="thoughts-title">
            My thoughts
          </h1>
          <p className="thoughts-subtitle">
            Notes, essays &amp; half-formed ideas — tended slowly.
          </p>
        </div>
        <button
          type="button"
          className="thoughts-scroll-cue"
          onClick={scrollToNotes}
          aria-label="Scroll to field notes"
        >
          <span>Walk down</span>
          <span className="thoughts-scroll-track" aria-hidden="true">
            <span className="thoughts-scroll-dot" />
          </span>
        </button>
      </section>

      <section
        id="thoughts-notes"
        className="thoughts-field"
        aria-labelledby="thoughts-notes-title"
      >
        <div className="thoughts-field-inner">
          <div className="thoughts-field-head">
            <div>
              <p className="thoughts-eyebrow">Field notes</p>
              <h2 id="thoughts-notes-title" className="thoughts-h2">
                Small things I&apos;m thinking through.
              </h2>
            </div>
            <p className="thoughts-count">
              {String(thoughts.length).padStart(2, "0")}{" "}
              {thoughts.length === 1 ? "note" : "notes"} · tended slowly
            </p>
          </div>

          <div className="thoughts-card-list">
            {thoughts.map((thought, index) => (
              <article key={thought.slug} className="thoughts-card-wrap">
                <Link
                  href={`/thoughts/${thought.slug}`}
                  prefetch={false}
                  className="thoughts-card"
                  onClick={(event) => handleOpenClick(event, thought.slug)}
                >
                  <div className="thoughts-card-art" aria-hidden="true">
                    <ThoughtCardArt index={index} />
                  </div>
                  <div className="thoughts-card-body">
                    <div className="thoughts-card-top">
                      <div className="thoughts-tag-row">
                        {thought.tags.map((tag) => (
                          <span key={tag} className="thoughts-tag">
                            {tag}
                          </span>
                        ))}
                      </div>
                      <span className="thoughts-card-date">
                        {formatThoughtDate(thought.date)}
                      </span>
                    </div>
                    <h3 className="thoughts-card-title">{thought.title}</h3>
                    <p className="thoughts-card-excerpt">{thought.excerpt}</p>
                    <div className="thoughts-card-foot">
                      <span>{thought.readMinutes} min read</span>
                      <span className="thoughts-card-cta">
                        Read note <span aria-hidden="true">→</span>
                      </span>
                    </div>
                  </div>
                </Link>
              </article>
            ))}
            <p className="thoughts-more">
              More notes will grow here — slowly, when something is worth
              writing down.
            </p>
          </div>
        </div>
      </section>

      <footer className="thoughts-footer">
        <div className="thoughts-footer-inner">
          <p className="thoughts-footer-signoff">
            Written slowly by Mainak Dey · Bengaluru
          </p>
          <div className="thoughts-footer-links">
            {!overlay && (
              <>
                <Link href="/people" className="thoughts-button">
                  <span aria-hidden="true">←</span> Back to the People space
                </Link>
                <Link
                  href="/"
                  className="thoughts-button thoughts-button--ghost"
                >
                  Home desktop
                </Link>
              </>
            )}
            {overlay && (
              <span className="thoughts-footer-hint">
                Close this window to return to the room.
              </span>
            )}
          </div>
        </div>
      </footer>
    </div>
  );

  const view = activeThought ? (
    <ThoughtsReader
      key={activeThought.slug}
      thought={activeThought}
      onBack={closeThought}
      isOverlay={overlay}
    />
  ) : (
    indexView
  );

  const page = (
    <div className="thoughts-page">
      {overlay ? (
        <div className="thoughts-overlay-header">
          <RoomAppHeader title="My thoughts" onClose={onClose!} />
        </div>
      ) : (
        <nav className="thoughts-topbar" aria-label="Thoughts navigation">
          <Link href="/" className="thoughts-brand">
            <span className="thoughts-brand-mark" aria-hidden="true" />
            Mainak Dey
          </Link>
          <div className="thoughts-topbar-actions">
            {siteAudio.unlocked && (
              <button
                type="button"
                onClick={siteAudio.toggleMute}
                className="thoughts-topbar-chip"
                data-muted={siteAudio.muted}
                data-testid="thoughts-mute-toggle"
                aria-label={
                  siteAudio.muted
                    ? "Unmute audio across the site"
                    : "Mute audio across the site"
                }
                aria-pressed={siteAudio.muted}
                title={
                  siteAudio.muted
                    ? "Site audio muted — click to unmute everything"
                    : "Mute all site audio (soundtrack, music player, room sounds)"
                }
              >
                <AudioSpeakerGlyph muted={siteAudio.muted} />
              </button>
            )}
            <Link href="/people" className="thoughts-topbar-link">
              People room <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </nav>
      )}
      {view}
    </div>
  );

  const scroller = (
    <div
      ref={scrollRef}
      className="thoughts-scroll"
      onScroll={handleScroll}
      tabIndex={-1}
    >
      {page}
    </div>
  );

  if (onClose) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="My thoughts"
        style={overlayStyle}
        className={`${
          closing ? "room-app-leave" : "room-app-enter"
        } thoughts-root thoughts-root--overlay fixed inset-0 z-[950] overflow-hidden`}
      >
        {scroller}
      </div>
    );
  }

  return <main className="thoughts-root">{scroller}</main>;
}
