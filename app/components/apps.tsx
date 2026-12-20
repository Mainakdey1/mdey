"use client";

import { useState, type ReactNode } from "react";
import { AppIcon, type IconName, type IconPackId } from "./Icon";
import { profile } from "../lib/content";
import { ICON_PACKS, WALLPAPERS } from "../lib/desktop";

const EYEBROW =
  "mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-gray-500";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className={`${EYEBROW} mb-3`}>{title}</h3>
      {children}
    </section>
  );
}

export function ProjectsApp() {
  return (
    <div className="h-full overflow-y-auto bg-[#faf9f6] p-6 font-sans text-[#222] win95-scroll">
      <p className={EYEBROW}>Selected projects</p>
      <h2 className="mb-6 text-2xl font-bold tracking-tight">
        Things I&apos;ve built
      </h2>

      <div className="space-y-5">
        {profile.projects.map((project) => (
          <article
            key={project.title}
            className="border border-black/10 bg-white/70 p-4"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="font-semibold">{project.title}</h3>
              <span className="shrink-0 font-mono text-[11px] text-gray-400">
                {project.period}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-gray-600">
              {project.description}
            </p>
            {project.tags.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {project.tags.map((tag) => (
                  <li
                    key={tag}
                    className="border border-black/10 bg-[#faf9f6] px-2 py-0.5 font-mono text-[11px] text-gray-600"
                  >
                    {tag}
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

export function AboutApp() {
  return (
    <div className="h-full overflow-y-auto bg-[#faf9f6] p-6 font-sans text-[#222] win95-scroll">
      <p className={EYEBROW}>
        {profile.role} · {profile.location}
      </p>
      <h2 className="mb-4 text-2xl font-bold tracking-tight">
        {profile.headline}
      </h2>
      <p className="text-[15px] leading-relaxed text-gray-700">{profile.bio}</p>
      <p className="mt-3 text-[15px] leading-relaxed text-gray-700">
        {profile.about}
      </p>

      <Section title="Experience">
        <ol className="space-y-5">
          {profile.experience.map((job) => (
            <li
              key={`${job.company}-${job.period}`}
              className="border-l-2 border-black/10 pl-3.5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <h4 className="text-sm font-semibold">
                  {job.role} · {job.company}
                </h4>
                <span className="shrink-0 font-mono text-[11px] text-gray-400">
                  {job.period}
                </span>
              </div>
              <p className="text-[11px] uppercase tracking-wide text-gray-500">
                {job.location}
              </p>
              <ul className="mt-1.5 space-y-1 text-[13px] leading-relaxed text-gray-700">
                {job.bullets.map((bullet) => (
                  <li
                    key={bullet}
                    className="relative pl-3 before:absolute before:top-[0.6em] before:left-0 before:size-1 before:rounded-full before:bg-gray-400"
                  >
                    {bullet}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Education">
        <ul className="space-y-3">
          {profile.education.map((entry) => (
            <li
              key={entry.school}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {entry.credential} · {entry.school}
                </p>
                <p className="text-[13px] text-gray-600">{entry.location}</p>
              </div>
              <p className="text-right font-mono text-[11px] leading-relaxed text-gray-400">
                {entry.year}
                <br />
                {entry.detail}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Toolbox">
        <dl className="space-y-2.5">
          {profile.skills.map((group) => (
            <div key={group.label}>
              <dt className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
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
      </Section>

      <Section title="Achievements">
        <ul className="space-y-1 text-[13px] leading-relaxed text-gray-700">
          {profile.achievements.map((achievement) => (
            <li
              key={achievement}
              className="relative pl-3 before:absolute before:top-[0.6em] before:left-0 before:size-1 before:rounded-full before:bg-gray-400"
            >
              {achievement}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

/** "https://www.github.com/x/" -> "github.com/x" */
function prettyUrl(url: string) {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

export function ContactApp() {
  const { email, github, linkedin } = profile.links;

  return (
    <div className="h-full overflow-y-auto bg-[#faf9f6] p-6 font-sans text-[#222] win95-scroll">
      <p className={EYEBROW}>Contact</p>
      <h2 className="mb-3 text-2xl font-bold tracking-tight">Say hello</h2>
      <p className="text-[15px] leading-relaxed text-gray-700">
        {profile.contactBlurb}
      </p>

      <a
        href={`mailto:${email}`}
        className="mt-6 flex items-center justify-between gap-3 border border-black/10 bg-white/70 px-4 py-3 text-sm transition-colors hover:border-black/30 hover:bg-white"
      >
        <span className="font-mono text-[13px]">{email}</span>
        <span aria-hidden="true" className="text-gray-400">
          &rarr;
        </span>
      </a>

      <dl className="mt-5 space-y-3 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-gray-500">GitHub</dt>
          <dd>
            <a
              href={github}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-black/20 underline-offset-4 hover:decoration-black"
            >
              {prettyUrl(github)}
            </a>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-gray-500">LinkedIn</dt>
          <dd>
            <a
              href={linkedin}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-black/20 underline-offset-4 hover:decoration-black"
            >
              {prettyUrl(linkedin)}
            </a>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-gray-500">Based in</dt>
          <dd className="text-right">{profile.location}</dd>
        </div>
      </dl>
    </div>
  );
}

interface SettingsAppProps {
  wallpaper: string;
  onWallpaperChange: (id: string) => void;
  iconPack: IconPackId;
  onIconPackChange: (id: IconPackId) => void;
}

const ICON_PREVIEW: IconName[] = [
  "chat",
  "projects",
  "about",
  "contact",
  "settings",
  "shutdown",
];

type SettingsTab = "background" | "icons";

export function SettingsApp({
  wallpaper,
  onWallpaperChange,
  iconPack,
  onIconPackChange,
}: SettingsAppProps) {
  const [tab, setTab] = useState<SettingsTab>("background");

  return (
    <div className="flex h-full flex-col bg-[#c0c0c0] p-4 font-win text-black">
      {/* Property sheet tabs */}
      <div
        role="tablist"
        aria-label="Display properties"
        className="relative z-10 flex gap-1 pl-1"
      >
        <button
          type="button"
          role="tab"
          id="settings-tab-background"
          aria-selected={tab === "background"}
          aria-controls="settings-panel"
          onClick={() => setTab("background")}
          className={`px-3.5 py-1.5 text-xs focus-visible:outline-1 focus-visible:outline-black ${
            tab === "background"
              ? "bevel-out bg-[#c0c0c0] font-bold"
              : "bg-[#b7b3a8] hover:bg-[#cbc7bc]"
          }`}
        >
          Background
        </button>
        <button
          type="button"
          role="tab"
          id="settings-tab-icons"
          aria-selected={tab === "icons"}
          aria-controls="settings-panel"
          onClick={() => setTab("icons")}
          className={`px-3.5 py-1.5 text-xs focus-visible:outline-1 focus-visible:outline-black ${
            tab === "icons"
              ? "bevel-out bg-[#c0c0c0] font-bold"
              : "bg-[#b7b3a8] hover:bg-[#cbc7bc]"
          }`}
        >
          Icons
        </button>
      </div>

      <div
        id="settings-panel"
        role="tabpanel"
        aria-labelledby={`settings-tab-${tab}`}
        className="bevel-out -mt-px min-h-0 flex-1 overflow-y-auto bg-[#c0c0c0] p-4 win95-scroll"
      >
        {tab === "background" ? (
          <>
            <p className="mb-3 text-xs text-[#333]">
              Choose a desktop wallpaper — gradients and illustrated scenes.
              Your choice is saved in this browser.
            </p>

            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {WALLPAPERS.map((item) => {
                const selected = item.id === wallpaper;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onWallpaperChange(item.id)}
                      aria-pressed={selected}
                      className={`group flex w-full flex-col items-center gap-1.5 p-1.5 text-[11px] focus-visible:outline-1 focus-visible:outline-black ${
                        selected
                          ? "bevel-in bg-[#b9b9b9] font-bold"
                          : "hover:bg-[#d4d0c8]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        style={{ background: item.background }}
                        className="block h-14 w-full border border-black/30"
                      />
                      <span className="text-center leading-tight">
                        {item.name}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <>
            <p className="mb-3 text-xs text-[#333]">
              Choose an icon style for the desktop, window titles, Start menu
              and taskbar. Your choice is saved in this browser.
            </p>

            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ICON_PACKS.map((pack) => {
                const selected = pack.id === iconPack;
                return (
                  <li key={pack.id}>
                    <button
                      type="button"
                      onClick={() => onIconPackChange(pack.id)}
                      aria-pressed={selected}
                      className={`flex w-full flex-col items-stretch gap-2 p-2.5 text-left focus-visible:outline-1 focus-visible:outline-black ${
                        selected
                          ? "bevel-in bg-[#b9b9b9]"
                          : "bevel-thin-out bg-[#c0c0c0] hover:bg-[#d4d0c8]"
                      }`}
                    >
                      <span
                        className={`flex items-center justify-between gap-1 border px-3 py-2.5 ${
                          pack.id === "tron"
                            ? "border-cyan-400/40 bg-[#03131b]"
                            : "border-black/10 bg-[#faf9f6]"
                        }`}
                      >
                        {ICON_PREVIEW.map((icon) => (
                          <AppIcon
                            key={icon}
                            name={icon}
                            pack={pack.id}
                            className="size-6"
                          />
                        ))}
                      </span>
                      <span
                        className={`text-xs ${selected ? "font-bold" : ""}`}
                      >
                        {pack.name}
                      </span>
                      <span className="text-[11px] leading-snug text-[#444]">
                        {pack.description}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <p className="mt-5 text-[11px] text-[#444]">
          Tip: drag windows by their title bar, minimize them to the taskbar,
          and shut down from the Start menu.
        </p>
      </div>
    </div>
  );
}
