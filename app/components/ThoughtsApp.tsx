"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import RoomAppHeader from "./RoomAppHeader";

interface ThoughtsAppProps {
  /** Present when opened inside the People space portal instead of a route. */
  onClose?: () => void;
  /** Origin geometry for the People portal expansion transition. */
  overlayStyle?: CSSProperties;
  /** True while the portal is collapsing back to the My thoughts icon. */
  closing?: boolean;
}

/** Shared My thoughts app body for both the standalone route and People overlay. */
export default function ThoughtsApp({
  onClose,
  overlayStyle,
  closing = false,
}: ThoughtsAppProps) {
  const overlay = Boolean(onClose);

  const card = (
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
        {!overlay && (
          <Link
            href="/people"
            className="rounded-full border border-white/35 bg-white/10 px-5 py-2.5 text-sm font-medium text-white/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md transition hover:border-white/60 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            ← Back to the People space
          </Link>
        )}
        <Link
          href="/"
          className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white/65 transition hover:border-white/35 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
        >
          Home desktop
        </Link>
      </div>
    </section>
  );

  const backdrop = (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_55%_at_46%_30%,rgba(94,234,212,0.16),transparent_70%),radial-gradient(45%_45%_at_76%_74%,rgba(167,139,250,0.16),transparent_72%),radial-gradient(40%_40%_at_16%_82%,rgba(255,103,221,0.1),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14] [background-image:radial-gradient(rgba(255,255,255,0.5)_1px,transparent_1.2px)] [background-size:22px_22px] [mask-image:radial-gradient(65%_65%_at_50%_45%,black,transparent)]"
      />
    </>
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
        } fixed inset-0 z-[950] flex flex-col overflow-y-auto bg-[#0b0e14] font-sans text-white`}
      >
        {backdrop}
        <RoomAppHeader title="My thoughts" onClose={onClose} />
        <div className="relative flex flex-1 items-center justify-center px-5 py-8 pb-16 sm:px-10">
          {card}
        </div>
      </div>
    );
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#0b0e14] px-5 py-16 font-sans text-white">
      {backdrop}
      {card}
    </main>
  );
}
