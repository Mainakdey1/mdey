import type { Metadata } from "next";
import Link from "next/link";
import { profile } from "../lib/content";
import { formatThoughtDate, getAllThoughts } from "../lib/thoughts";
import { DEFAULT_WALLPAPER, WALLPAPERS } from "../lib/desktop";
import { SITE_URL } from "../lib/site";

const TITLE = "Mainak Dey — Applied AI Engineer";
const DESCRIPTION =
  "The portfolio of Mainak Dey, an applied AI engineer in Bengaluru building RAG ingestion pipelines, hybrid vector search systems and backend services.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/portfolio" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/portfolio",
    siteName: "Mainak Dey",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

const PERSON_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: profile.name,
  jobTitle: profile.role,
  url: `${SITE_URL}/portfolio`,
  email: `mailto:${profile.links.email}`,
  address: {
    "@type": "PostalAddress",
    addressLocality: "Bengaluru",
    addressCountry: "IN",
  },
  sameAs: [profile.links.github, profile.links.linkedin],
  knowsAbout: profile.skills.flatMap((group) => group.items),
};

const NAV_LINKS = [
  { href: "#experience", label: "Experience" },
  { href: "#projects", label: "Projects" },
  { href: "#toolbox", label: "Toolbox" },
  { href: "#writing", label: "Writing" },
  { href: "#contact", label: "Contact" },
];

const WINDOW_BUTTON =
  "flex size-[18px] shrink-0 items-center justify-center bg-[#c0c0c0] text-black bevel-out";

const MENU_ITEM =
  "px-2 py-1 leading-none hover:bg-[#000080] hover:text-white focus-visible:bg-[#000080] focus-visible:text-white focus-visible:outline-none";

const BEVEL_BUTTON =
  "bevel-out inline-flex items-center gap-2 bg-[#c0c0c0] px-4 py-2.5 font-win text-[13px] font-bold text-black transition-colors hover:bg-[#d4d0c8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#000080]";

const PRIMARY_BUTTON =
  "bevel-out inline-flex items-center gap-2 bg-[#000080] px-4 py-2.5 font-win text-[13px] font-bold text-white transition-colors hover:bg-[#0000a8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#000080]";

/** Tiny pixel document icon for the window title bar. */
function DocGlyph() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-4 shrink-0"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path fill="#c0c0c0" d="M3 1h7l3 3v11H3z" />
      <path fill="#ffffff" d="M4 2h5v3h3v9H4z" />
      <path fill="#808080" d="M9 2h1v1h1v1h1v1h-3z" />
      <path fill="#000080" d="M6 7h5v1H6zM6 9h5v1H6zM6 11h3v1H6z" />
    </svg>
  );
}

/** Tiny pixel monitor icon for desktop links. */
function MonitorGlyph({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`${className} shrink-0`}
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <rect x="1" y="2" width="14" height="9" fill="#c0c0c0" />
      <rect x="1" y="2" width="14" height="1" fill="#ffffff" />
      <rect x="2" y="3" width="12" height="7" fill="#000080" />
      <rect x="3" y="4" width="4" height="1" fill="#1084d0" />
      <rect x="6" y="11" width="4" height="2" fill="#808080" />
      <rect x="4" y="13" width="8" height="1" fill="#c0c0c0" />
    </svg>
  );
}

function SectionHeading({
  number,
  id,
  title,
  kicker,
}: {
  number: string;
  id: string;
  title: string;
  kicker?: string;
}) {
  return (
    <div className="flex items-baseline gap-3">
      <span
        aria-hidden="true"
        className="font-mono text-[11px] font-semibold text-gray-400"
      >
        {number}
      </span>
      <h2
        id={id}
        className="font-win text-[22px] leading-tight font-bold tracking-tight text-[#111] sm:text-2xl"
      >
        {title}
      </h2>
      <span aria-hidden="true" className="h-px flex-1 bg-black/10" />
      {kicker ? (
        <span className="hidden font-mono text-[10px] tracking-[0.16em] text-gray-400 uppercase md:block">
          {kicker}
        </span>
      ) : null}
    </div>
  );
}

export default function Home() {
  const wallpaper =
    WALLPAPERS.find((item) => item.id === DEFAULT_WALLPAPER) ?? WALLPAPERS[0];
  const thoughts = [...getAllThoughts()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
  const { email, github, linkedin } = profile.links;
  const current = profile.experience[0];

  return (
    <div className="relative min-h-dvh overflow-x-hidden font-win text-black">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(PERSON_JSON_LD).replace(/</g, "\\u003c"),
        }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0"
        style={{ background: wallpaper.background }}
      />

      <a
        href="#main"
        className="bevel-out sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[999] focus:bg-[#c0c0c0] focus:px-3 focus:py-1.5 focus:font-win focus:text-sm focus:font-bold focus:text-black"
      >
        Skip to content
      </a>

      <div className="relative z-10 mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-10">
        <div className="bevel-out bg-[#c0c0c0] p-[3px]">
          {/* Window title bar */}
          <header className="flex h-8 items-center gap-2 bg-gradient-to-r from-[#000080] to-[#1084d0] px-2 text-white">
            <DocGlyph />
            <span className="min-w-0 flex-1 truncate text-xs font-bold tracking-wide sm:text-[13px]">
              README.txt — Mainak Dey
            </span>
            <span
              className="flex shrink-0 items-center gap-1"
              aria-hidden="true"
            >
              <span className={WINDOW_BUTTON}>
                <svg viewBox="0 0 10 10" className="size-2.5">
                  <path d="M1 8h8" stroke="currentColor" strokeWidth="1.6" />
                </svg>
              </span>
              <span className={WINDOW_BUTTON}>
                <svg viewBox="0 0 10 10" className="size-2.5">
                  <rect
                    x="1.2"
                    y="1.2"
                    width="7.6"
                    height="7.6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                </svg>
              </span>
              <span className={WINDOW_BUTTON}>
                <svg viewBox="0 0 10 10" className="size-2.5">
                  <path
                    d="M1.5 1.5l7 7M8.5 1.5l-7 7"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                </svg>
              </span>
            </span>
          </header>

          {/* Menu bar */}
          <nav
            aria-label="Primary"
            className="flex flex-wrap items-center gap-x-0.5 gap-y-0.5 px-1 py-1 text-[12px] sm:text-[13px]"
          >
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href} className={MENU_ITEM}>
                {link.label}
              </a>
            ))}
            <span
              aria-hidden="true"
              className="mx-1 hidden h-4 w-px bg-[#808080] shadow-[1px_0_0_#fff] sm:block"
            />
            <a
              href={github}
              target="_blank"
              rel="noreferrer"
              className={`${MENU_ITEM} hidden sm:inline-block`}
            >
              GitHub <span aria-hidden="true">↗</span>
            </a>
            <a
              href={linkedin}
              target="_blank"
              rel="noreferrer"
              className={`${MENU_ITEM} hidden sm:inline-block`}
            >
              LinkedIn <span aria-hidden="true">↗</span>
            </a>
            <a
              href={`mailto:${email}`}
              className={`${MENU_ITEM} hidden md:inline-block`}
            >
              Email
            </a>
            <Link
              href="/"
              className={`${MENU_ITEM} ml-auto flex items-center gap-1.5`}
            >
              <MonitorGlyph className="size-3.5" />
              Desktop
            </Link>
          </nav>

          {/* Paper */}
          <main
            id="main"
            className="bevel-in bg-[#faf9f6] p-5 font-sans text-[#222] sm:p-8 lg:p-12"
          >
            {/* Hero */}
            <section
              aria-labelledby="hero-title"
              className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_272px] lg:items-start lg:gap-10"
            >
              <div>
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#000080] uppercase">
                  {profile.role} · {profile.location}
                </p>
                <h1
                  id="hero-title"
                  className="mt-2.5 text-[42px] leading-[1.02] font-bold tracking-[-0.03em] text-[#0f0f0f] sm:text-6xl"
                >
                  {profile.name}
                </h1>
                <p className="mt-4 max-w-xl text-lg leading-snug font-semibold tracking-tight text-[#111] sm:text-xl">
                  {profile.headline}
                </p>
                <p className="mt-4 max-w-2xl text-[15px] leading-7 text-gray-700">
                  {profile.bio}
                </p>
                <p className="mt-3 max-w-2xl text-[15px] leading-7 text-gray-600">
                  {profile.about}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-2.5">
                  <Link href="/" className={PRIMARY_BUTTON}>
                    <MonitorGlyph />
                    Enter the desktop version{" "}
                    <span aria-hidden="true">→</span>
                  </Link>
                  <a href={`mailto:${email}`} className={BEVEL_BUTTON}>
                    Email me
                  </a>
                  <a
                    href={github}
                    target="_blank"
                    rel="noreferrer"
                    className={BEVEL_BUTTON}
                  >
                    GitHub <span aria-hidden="true">↗</span>
                  </a>
                  <a
                    href={linkedin}
                    target="_blank"
                    rel="noreferrer"
                    className={BEVEL_BUTTON}
                  >
                    LinkedIn <span aria-hidden="true">↗</span>
                  </a>
                </div>
                <p className="mt-4 max-w-2xl text-xs leading-relaxed text-gray-500">
                  The desktop version opens a Windows 95 desktop with a
                  terminal chat, project windows, display settings and the 3D
                  people room.
                </p>
              </div>

              {/* At a glance */}
              <aside
                aria-label="At a glance"
                className="w-full max-w-md lg:w-[272px] lg:max-w-none"
              >
                <div className="bevel-out bg-[#c0c0c0] p-[3px]">
                  <p className="flex items-center gap-1.5 bg-gradient-to-r from-[#000080] to-[#1084d0] px-2 py-1.5 text-[11px] font-bold tracking-wide text-white">
                    <span
                      aria-hidden="true"
                      className="inline-block size-2 bg-[#1f9d55]"
                    />
                    At a glance
                  </p>
                  <dl className="bevel-in mt-[3px] divide-y divide-black/10 bg-[#faf9f6] px-3 text-[12px]">
                    <div className="py-3">
                      <dt className="font-mono text-[10px] font-semibold tracking-[0.16em] text-gray-500 uppercase">
                        Currently
                      </dt>
                      <dd className="mt-1 font-semibold text-[#222]">
                        {current.role}
                      </dd>
                      <dd className="text-gray-600">{current.company}</dd>
                    </div>
                    <div className="py-3">
                      <dt className="font-mono text-[10px] font-semibold tracking-[0.16em] text-gray-500 uppercase">
                        Focus
                      </dt>
                      <dd className="mt-1 leading-relaxed text-gray-700">
                        RAG ingestion, hybrid retrieval, vector search and the
                        backend around them.
                      </dd>
                    </div>
                    <div className="py-3">
                      <dt className="font-mono text-[10px] font-semibold tracking-[0.16em] text-gray-500 uppercase">
                        Open to
                      </dt>
                      <dd className="mt-1 leading-relaxed text-gray-700">
                        Backend, AI and platform engineering roles.
                      </dd>
                    </div>
                    <div className="py-3">
                      <dt className="font-mono text-[10px] font-semibold tracking-[0.16em] text-gray-500 uppercase">
                        Based in
                      </dt>
                      <dd className="mt-1 text-gray-700">
                        {profile.location}
                      </dd>
                    </div>
                  </dl>
                </div>
              </aside>
            </section>

            <div className="mt-14 space-y-14">
              {/* Experience */}
              <section
                id="experience"
                aria-labelledby="experience-title"
                className="scroll-mt-6"
              >
                <SectionHeading
                  number="01"
                  id="experience-title"
                  title="Experience"
                  kicker="Where I've worked"
                />
                <ol className="mt-6 space-y-8">
                  {profile.experience.map((job) => (
                    <li
                      key={`${job.company}-${job.period}`}
                      className="grid gap-2 sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-6"
                    >
                      <div className="font-mono text-[11px] leading-5 text-gray-500 sm:pt-0.5">
                        <p className="font-semibold text-gray-600">
                          {job.period}
                        </p>
                        <p>{job.location}</p>
                      </div>
                      <div className="border-l-2 border-black/10 pl-4 sm:pl-5">
                        <h3 className="text-base font-bold text-[#111]">
                          {job.role}
                        </h3>
                        <p className="text-sm font-semibold text-[#000080]">
                          {job.company}
                        </p>
                        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-gray-700">
                          {job.bullets.map((bullet) => (
                            <li
                              key={bullet}
                              className="relative pl-3.5 before:absolute before:top-[0.62em] before:left-0 before:size-1 before:rounded-full before:bg-gray-400"
                            >
                              {bullet}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              {/* Projects */}
              <section
                id="projects"
                aria-labelledby="projects-title"
                className="scroll-mt-6"
              >
                <SectionHeading
                  number="02"
                  id="projects-title"
                  title="Projects"
                  kicker="Things I've built"
                />
                <div className="mt-6 grid gap-5">
                  {profile.projects.map((project) => (
                    <article
                      key={project.title}
                      className="bevel-out bg-[#c0c0c0] p-[3px]"
                    >
                      <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#000080] to-[#1084d0] px-2 py-1 text-white">
                        <h3 className="font-win text-xs font-bold tracking-wide">
                          {project.title}.exe
                        </h3>
                        <span className="shrink-0 font-mono text-[10px] text-white/80">
                          {project.period}
                        </span>
                      </div>
                      <div className="bevel-in mt-[3px] bg-[#faf9f6] p-4 sm:p-5">
                        <p className="text-sm leading-relaxed text-gray-700">
                          {project.description}
                        </p>
                        {project.tags.length > 0 && (
                          <ul className="mt-3 flex flex-wrap gap-1.5">
                            {project.tags.map((tag) => (
                              <li
                                key={tag}
                                className="border border-black/10 bg-white/70 px-2 py-0.5 font-mono text-[11px] text-gray-700"
                              >
                                {tag}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              {/* Toolbox */}
              <section
                id="toolbox"
                aria-labelledby="toolbox-title"
                className="scroll-mt-6"
              >
                <SectionHeading
                  number="03"
                  id="toolbox-title"
                  title="Toolbox"
                  kicker="What I work with"
                />
                <dl className="mt-6 divide-y divide-black/10 border-y border-black/10">
                  {profile.skills.map((group) => (
                    <div
                      key={group.label}
                      className="grid gap-2 py-3 sm:grid-cols-[130px_minmax(0,1fr)] sm:gap-4"
                    >
                      <dt className="pt-1 font-mono text-[11px] font-semibold tracking-wider text-gray-500 uppercase">
                        {group.label}
                      </dt>
                      <dd className="flex flex-wrap gap-1.5">
                        {group.items.map((item) => (
                          <span
                            key={item}
                            className="border border-black/10 bg-white/70 px-2 py-0.5 font-mono text-[11px] text-gray-700"
                          >
                            {item}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* Education */}
              <section
                id="education"
                aria-labelledby="education-title"
                className="scroll-mt-6"
              >
                <SectionHeading
                  number="04"
                  id="education-title"
                  title="Education"
                  kicker="Foundations"
                />
                <ul className="mt-6 divide-y divide-black/10 border-y border-black/10">
                  {profile.education.map((entry) => (
                    <li
                      key={entry.school}
                      className="grid gap-1 py-4 sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-6"
                    >
                      <p className="font-mono text-[11px] leading-5 text-gray-500 sm:pt-0.5">
                        {entry.year}
                      </p>
                      <div>
                        <p className="text-sm font-bold text-[#111]">
                          {entry.credential} · {entry.school}
                        </p>
                        <p className="mt-0.5 text-[13px] text-gray-600">
                          {entry.location} · {entry.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-[13px] leading-relaxed text-gray-600">
                  <span className="font-semibold text-gray-700">
                    Achievement:
                  </span>{" "}
                  {profile.achievements.join(" ")}
                </p>
              </section>

              {/* Writing */}
              <section
                id="writing"
                aria-labelledby="writing-title"
                className="scroll-mt-6"
              >
                <SectionHeading
                  number="05"
                  id="writing-title"
                  title="Writing"
                  kicker="Notes & essays"
                />
                <div className="mt-6 space-y-4">
                  {thoughts.map((thought) => (
                    <article
                      key={thought.slug}
                      className="border border-black/10 bg-white/70 p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-gray-500">
                        <span>{formatThoughtDate(thought.date)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{thought.readMinutes} min read</span>
                        <span className="ml-auto flex flex-wrap gap-1.5">
                          {thought.tags.map((tag) => (
                            <span
                              key={tag}
                              className="border border-black/10 bg-[#faf9f6] px-1.5 py-0.5 font-mono text-[10px] text-gray-600"
                            >
                              {tag}
                            </span>
                          ))}
                        </span>
                      </div>
                      <h3 className="mt-2.5 text-lg font-bold tracking-tight text-[#111]">
                        <Link
                          href={`/thoughts/${thought.slug}`}
                          className="underline decoration-transparent underline-offset-4 hover:decoration-black/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#000080]"
                        >
                          {thought.title}
                        </Link>
                      </h3>
                      <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-gray-700">
                        {thought.excerpt}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 font-win text-[12px] font-bold">
                        <Link
                          href={`/thoughts/${thought.slug}`}
                          className="text-[#000080] hover:underline"
                        >
                          Read the note →
                        </Link>
                        <Link
                          href="/thoughts"
                          className="text-gray-600 hover:text-[#000080] hover:underline"
                        >
                          All notes →
                        </Link>
                        <Link
                          href="/working"
                          className="text-gray-600 hover:text-[#000080] hover:underline"
                        >
                          What I&apos;m working on →
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              {/* Contact */}
              <section
                id="contact"
                aria-labelledby="contact-title"
                className="scroll-mt-6"
              >
                <SectionHeading
                  number="06"
                  id="contact-title"
                  title="Contact"
                  kicker="Say hello"
                />
                <div className="mt-6 grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <div>
                    <p className="max-w-xl text-[15px] leading-7 text-gray-700">
                      {profile.contactBlurb}
                    </p>
                    <a
                      href={`mailto:${email}`}
                      className="mt-3 inline-block font-mono text-base font-semibold text-[#000080] underline decoration-black/20 underline-offset-4 hover:decoration-[#000080] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#000080] sm:text-lg"
                    >
                      {email}
                    </a>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <a
                      href={github}
                      target="_blank"
                      rel="noreferrer"
                      className={BEVEL_BUTTON}
                    >
                      GitHub <span aria-hidden="true">↗</span>
                    </a>
                    <a
                      href={linkedin}
                      target="_blank"
                      rel="noreferrer"
                      className={BEVEL_BUTTON}
                    >
                      LinkedIn <span aria-hidden="true">↗</span>
                    </a>
                  </div>
                </div>
              </section>
            </div>

            {/* Footer */}
            <footer className="mt-14 border-t border-black/10 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
                <p>© 2026 Mainak Dey · {profile.location}</p>
                <nav
                  aria-label="More pages"
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 font-win text-[12px] font-bold text-gray-600"
                >
                  <Link
                    href="/thoughts"
                    className="hover:text-[#000080] hover:underline"
                  >
                    Thoughts
                  </Link>
                  <Link
                    href="/working"
                    className="hover:text-[#000080] hover:underline"
                  >
                    Working on
                  </Link>
                  <Link
                    href="/people"
                    className="hover:text-[#000080] hover:underline"
                  >
                    People room
                  </Link>
                  <Link
                    href="/"
                    className="hover:text-[#000080] hover:underline"
                  >
                    Desktop
                  </Link>
                  <a
                    href={github}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#000080] hover:underline"
                  >
                    GitHub
                  </a>
                  <a
                    href={linkedin}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#000080] hover:underline"
                  >
                    LinkedIn
                  </a>
                  <a
                    href={`mailto:${email}`}
                    className="hover:text-[#000080] hover:underline"
                  >
                    Email
                  </a>
                </nav>
              </div>
            </footer>
          </main>

          {/* Status bar */}
          <div className="mt-[3px] flex items-center gap-1 px-1 pb-0.5 text-[11px] leading-none text-[#222]">
            <span className="bevel-thin-in min-w-0 flex-1 truncate px-2 py-1.5">
              {profile.role} · RAG, vector search &amp; backend services
            </span>
            <span className="bevel-thin-in hidden shrink-0 px-2 py-1.5 sm:block">
              {profile.location}
            </span>
            <span className="bevel-thin-in hidden shrink-0 px-2 py-1.5 md:block">
              mdeyOS 95
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
