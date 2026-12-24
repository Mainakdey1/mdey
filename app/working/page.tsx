import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "What I'm working on rn — Mainak Dey",
  description:
    "A live look at what Mainak Dey is building right now. Page coming soon.",
};

export default function WorkingPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#0b0e14] px-5 py-16 font-sans text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_55%_at_50%_28%,rgba(92,244,255,0.16),transparent_70%),radial-gradient(45%_45%_at_78%_76%,rgba(255,103,221,0.14),transparent_72%),radial-gradient(40%_40%_at_16%_82%,rgba(87,255,154,0.1),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.16] [background-image:linear-gradient(rgba(255,255,255,0.35)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.35)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(65%_65%_at_50%_45%,black,transparent)]"
      />

      <section className="relative w-full max-w-xl rounded-[2.25rem] border border-white/20 bg-white/[0.06] p-8 text-center shadow-[0_30px_90px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.4)] backdrop-blur-2xl sm:p-12">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
        />

        <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.18em] text-white/80 uppercase">
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#57ff9a] opacity-60 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-[#57ff9a]" />
          </span>
          Under construction
        </div>

        <h1 className="mt-6 text-3xl leading-tight font-semibold tracking-tight text-white sm:text-5xl">
          What I&apos;m working on{" "}
          <span className="bg-gradient-to-r from-[#5cf4ff] via-[#b184ff] to-[#ff67dd] bg-clip-text text-transparent">
            rn
          </span>
        </h1>

        <p className="mx-auto mt-5 max-w-md text-sm leading-relaxed text-white/65 sm:text-base">
          A live look at the projects, experiments, and half-finished ideas on
          my desk right now. This page is being built — check back soon.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/people"
            className="rounded-full border border-white/35 bg-white/10 px-5 py-2.5 text-sm font-medium text-white/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md transition hover:border-white/60 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            ← Back to the People space
          </Link>
          <Link
            href="/"
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white/65 transition hover:border-white/35 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            Home desktop
          </Link>
        </div>
      </section>
    </main>
  );
}
