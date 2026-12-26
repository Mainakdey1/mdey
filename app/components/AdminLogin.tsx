"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

/** Email + password form for the owner-only admin panel. */
export default function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ email, password }),
      });
      let payload: { error?: string; ok?: boolean } = {};
      try {
        payload = (await response.json()) as { error?: string; ok?: boolean };
      } catch {
        // Non-JSON error body; fall through to the generic message.
      }
      if (!response.ok || !payload.ok) {
        setError(payload.error || "Couldn't sign in. Please try again.");
        setSubmitting(false);
        return;
      }
      // Re-render the request-time /admin layout with the new session cookie.
      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#080c14] px-5 py-12 font-sans text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_50%_at_50%_30%,rgba(92,244,255,0.12),transparent_70%),radial-gradient(40%_40%_at_80%_78%,rgba(124,140,255,0.12),transparent_72%)]"
      />
      <main className="relative w-full max-w-sm">
        <div className="rounded-[1.5rem] border border-white/15 bg-white/[0.055] p-7 shadow-[0_24px_70px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-2xl">
          <p className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.22em] text-white/40 uppercase">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-gradient-to-br from-[#5cf4ff] to-[#7c8cff]"
            />
            mdey admin
          </p>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">
            Sign in
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-white/50">
            Owner-only control panel for the Working page check-ins.
          </p>

          {/* Explicit POST action so credentials can never fall back to a GET
              query string if this form is submitted before hydration. With JS
              active, onSubmit handles the JSON request instead. */}
          <form
            method="post"
            action="/api/admin/auth/login"
            onSubmit={(event) => void handleSubmit(event)}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-medium text-white/65"
              >
                Email
              </label>
              <input
                id="admin-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={submitting}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-lg border border-white/15 bg-black/35 px-3 py-2.5 text-sm text-white placeholder-white/25 outline-none transition focus:border-[#7ce7ff]/70 disabled:opacity-60"
              />
            </div>
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-medium text-white/65"
              >
                Password
              </label>
              <input
                id="admin-password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
                className="mt-1.5 w-full rounded-lg border border-white/15 bg-black/35 px-3 py-2.5 text-sm text-white outline-none transition focus:border-[#7ce7ff]/70 disabled:opacity-60"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs leading-relaxed text-red-200"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full border border-white/30 bg-white px-4 py-2.5 text-sm font-semibold text-[#0b0e14] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-wait disabled:opacity-60"
            >
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className="mt-5 text-center text-[11px] text-white/30">
            <Link href="/" className="transition hover:text-white/70">
              ← Back to the site
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
