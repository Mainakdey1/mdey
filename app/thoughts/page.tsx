import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "My thoughts — Mainak Dey",
  description:
    "Notes, essays and half-formed thoughts from Mainak Dey. Page coming soon.",
};

export default function ThoughtsPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#0b0e14] px-5 py-16 font-sans text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_55%_at_46%_30%,rgba(94,234,212,0.16),transparent_70%),radial-gradient(45%_45%_at_76%_74%,rgba(167,139,250,0.16),transparent_72%),radial-gradient(40%_40%_at_16%_82%,rgba(255,103,221,0.1),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14] [background-image:radial-gradient(rgba(255,255,255,0.5)_1px,transparent_1.2px)] [background-size:22px_22px] [mask-image:radial-gradient(65%_65%_at_50%_45%,black,transparent)]"
      />

      <section className="relative w-full max-w-xl rounded-[2.25rem] border border-white/20 bg-white/[0.06] p-8 text-center shadow-[0_30px_90px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.4)] backdrop-blur-2xl sm:p-12">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
        />

        <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.18em] text-white/80 uppercase">
          <span aria-hidden="true" className="size-2 rounded-full bg-[#5eead4]" />
          Placeholder app
        </div>

        <h1 className="mt-6 text-3xl leading-tight font-semibold tracking-tight text-white sm:text-5xl">
          My{" "}
          <span className="bg-gradient-to-r from-[#5eead4] via-[#93c5fd] to-[#c4b5fd] bg-clip-text text-transparent">
            thoughts
          </span>
        </h1>

        <p className="mx-auto mt-5 max-w-md text-sm leading-relaxed text-white/65 sm:text-base">
          Still gathering my thoughts here. Notes, essays and half-formed ideas
          will live on this page soon — for now it is a placeholder.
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
