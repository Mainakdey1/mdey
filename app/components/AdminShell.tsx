"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import AdminOwnerPresenceControl from "./AdminOwnerPresenceControl";

interface AdminShellProps {
  adminEmail: string;
  children: ReactNode;
}

/** Chrome around the authenticated admin pages, plus sign out. */
const NAV_ITEMS = [
  { href: "/admin", label: "Check-ins" },
  { href: "/admin/visitors", label: "Visitors" },
] as const;

export default function AdminShell({ adminEmail, children }: AdminShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/auth/logout", {
        method: "POST",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Couldn't sign out.");
      router.replace("/admin/login");
      router.refresh();
    } catch (signOutError) {
      setError(
        signOutError instanceof Error
          ? signOutError.message
          : "Couldn't sign out.",
      );
      setSigningOut(false);
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#0b0e14] font-sans text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_40%_at_50%_0%,rgba(92,244,255,0.1),transparent_70%),radial-gradient(35%_35%_at_90%_80%,rgba(255,103,221,0.07),transparent_72%)]"
      />
      <header className="relative border-b border-white/10 bg-[#080c14]/70 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-lg border border-white/20 bg-gradient-to-br from-[#5cf4ff] to-[#7c8cff] text-[10px] font-bold text-[#06101c] shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]"
            >
              OS
            </span>
            <div>
              <p className="text-sm leading-tight font-semibold tracking-tight">
                mdey admin
              </p>
              <p className="text-[9px] font-semibold tracking-[0.2em] text-white/35 uppercase">
                Admin console
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <nav
              aria-label="Admin sections"
              className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1"
            >
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/admin"
                    ? pathname === "/admin"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-full px-3 py-1.5 font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 ${
                      active
                        ? "bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                        : "text-white/50 hover:text-white/85"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <span className="hidden max-w-48 truncate text-white/45 lg:inline">
              {adminEmail}
            </span>
            <Link
              href="/"
              className="rounded-full px-2.5 py-1.5 text-white/45 transition hover:text-white/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
            >
              View site
            </Link>
            <button
              type="button"
              onClick={() => {
                void handleSignOut();
              }}
              disabled={signingOut}
              className="rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 font-medium text-white/80 transition hover:border-white/40 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-wait disabled:opacity-60"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
        <AdminOwnerPresenceControl />
        {error && (
          <p
            role="alert"
            className="mx-auto w-full max-w-5xl px-5 pb-3 text-xs text-[#ffb4ad]"
          >
            {error}
          </p>
        )}
      </header>

      <main className="relative mx-auto w-full max-w-5xl px-5 py-8 sm:py-10">
        {children}
      </main>
    </div>
  );
}
