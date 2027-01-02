import type { Metadata } from "next";
import Link from "next/link";
import PrintButton from "../components/PrintButton";
import { Pix, SectionHead } from "../components/StardewBits";
import {
  EducationBlock,
  ExperienceBlock,
  ProjectsBlock,
  ToolboxBlock,
} from "../components/ResumeBlocks";
import { profile } from "../lib/content";

const TITLE = "Résumé — Mainak Dey";
const DESCRIPTION =
  "The résumé of Mainak Dey, an applied AI engineer in Bengaluru: experience, projects, toolbox and education. Printable or save it as a PDF.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/resume" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/resume",
    siteName: "Mainak Dey",
    type: "profile",
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

export default function ResumePage() {
  const { email, github, linkedin } = profile.links;

  return (
    <div className="sd-page sd-resume-page">
      <nav className="sd-nav sd-no-print" aria-label="Primary">
        <div className="sd-nav__inner">
          <Link href="/portfolio" className="sd-nav__brand">
            <Pix name="house" className="sd-nav__brand-icon" />
            Mainak Dey
          </Link>
          <div className="sd-nav__links">
            <Link href="/portfolio">Portfolio</Link>
            <Link href="/thoughts">Thoughts</Link>
            <Link href="/working">Working on</Link>
            <Link href="/people">People room</Link>
          </div>
          <span className="sd-nav__side">
            <Link href="/" className="sd-nav__cta">
              Desktop
            </Link>
          </span>
        </div>
      </nav>

      <header className="sd-resume-hero">
        <div className="sd-resume-hero__inner">
          <div className="sd-resume-hero__main">
            <p className="sd-resume-hero__eyebrow">Résumé · {profile.location}</p>
            <h1 className="sd-resume-hero__title">Mainak Dey</h1>
            <p className="sd-resume-hero__role">
              {profile.role} — {profile.headline}
            </p>
            <p className="sd-resume-hero__contact">
              <a href={`mailto:${email}`}>{email}</a>
              <span aria-hidden="true">·</span>
              <a href={github} target="_blank" rel="noreferrer">
                GitHub
              </a>
              <span aria-hidden="true">·</span>
              <a href={linkedin} target="_blank" rel="noreferrer">
                LinkedIn <span aria-hidden="true">↗</span>
              </a>
              <span aria-hidden="true">·</span>
              <Link href="/portfolio">Portfolio</Link>
            </p>
          </div>
          <div className="sd-resume-hero__actions sd-no-print">
            <PrintButton>Print / Save PDF</PrintButton>
            <Link href="/portfolio" className="sd-btn">
              ← Portfolio
            </Link>
          </div>
        </div>
      </header>

      <main className="sd-main sd-resume-main">
        <section className="sd-section" aria-labelledby="experience-title">
          <div className="sd-head-wrap">
            <SectionHead
              id="experience-title"
              icon="book"
              title="Experience"
              kicker="Where I've worked"
            />
          </div>
          <ExperienceBlock />
        </section>

        <section className="sd-section" aria-labelledby="projects-title">
          <div className="sd-head-wrap">
            <SectionHead
              id="projects-title"
              icon="star"
              title="Projects"
              kicker="Things I've built"
            />
          </div>
          <ProjectsBlock />
        </section>

        <section className="sd-section" aria-labelledby="toolbox-title">
          <div className="sd-head-wrap">
            <SectionHead
              id="toolbox-title"
              icon="pickaxe"
              title="Toolbox"
              kicker="What I work with"
            />
          </div>
          <ToolboxBlock />
        </section>

        <section className="sd-section" aria-labelledby="education-title">
          <div className="sd-head-wrap">
            <SectionHead
              id="education-title"
              icon="medal"
              title="Education"
              kicker="Foundations"
            />
          </div>
          <EducationBlock />
        </section>

        <section className="sd-section sd-no-print" aria-labelledby="contact-title">
          <div className="sd-head-wrap">
            <SectionHead
              id="contact-title"
              icon="envelope"
              title="Contact"
              kicker="Say hello"
            />
          </div>
          <div className="sd-contact sd-panel">
            <div className="sd-contact__text">
              <p>{profile.contactBlurb}</p>
              <a href={`mailto:${email}`} className="sd-contact__email">
                {email}
              </a>
            </div>
            <div className="sd-contact__actions sd-no-print">
              <a href={`mailto:${email}`} className="sd-btn sd-btn--gold">
                Email me
              </a>
              <a href={github} target="_blank" rel="noreferrer" className="sd-btn">
                GitHub
              </a>
              <a href={linkedin} target="_blank" rel="noreferrer" className="sd-btn">
                LinkedIn <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="sd-foot sd-no-print">
        <div className="sd-foot__inner">
          <p className="sd-foot__note">
            <Pix name="heart" className="sd-foot__heart" />
            Thanks for reading · © 2026 Mainak Dey · {profile.location}
          </p>
          <nav aria-label="More pages" className="sd-foot__nav">
            <Link href="/portfolio">Portfolio</Link>
            <Link href="/thoughts">Thoughts</Link>
            <Link href="/working">Working on</Link>
            <Link href="/people">People room</Link>
            <Link href="/">Desktop</Link>
            <a href={github} target="_blank" rel="noreferrer">
              GitHub
            </a>
            <a href={linkedin} target="_blank" rel="noreferrer">
              LinkedIn
            </a>
            <a href={`mailto:${email}`}>Email</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
