"use client";

import { useCallback, useRef, useState } from "react";
import {
  VISIT_RANGES,
  visitRangeLabel,
  type VisitRange,
  type VisitStats,
} from "../lib/tracking";

const numberFormat = new Intl.NumberFormat("en-IN");
const dateTimeFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

function formatNumber(value: number): string {
  return numberFormat.format(value);
}

function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "—";
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 1) return "<1s";
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${dateTimeFormat.format(date)} IST`;
}

function countryFlag(code: string | null): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return "🌐";
  return String.fromCodePoint(
    ...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65),
  );
}

function countryName(code: string | null): string {
  if (!code) return "Unknown";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

const CARD_CLASS =
  "rounded-2xl border border-white/10 bg-white/[0.035] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]";
const SECTION_CLASS =
  "rounded-[1.35rem] border border-white/12 bg-white/[0.035] p-5 shadow-[0_18px_44px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.05)]";

function ListRow({
  label,
  meta,
  views,
  visitors,
}: {
  label: React.ReactNode;
  meta?: React.ReactNode;
  views: number;
  visitors: number;
}) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <span className="min-w-0 truncate text-xs text-white/80">{label}</span>
      <span className="shrink-0 text-right text-[10px] whitespace-nowrap text-white/40">
        {meta}
        <span className="text-white/70">{formatNumber(views)}</span> views
        <span className="mx-1 text-white/20">·</span>
        <span className="text-white/70">{formatNumber(visitors)}</span>{" "}
        {visitors === 1 ? "browser" : "browsers"}
      </span>
    </li>
  );
}

interface AdminVisitorsPanelProps {
  initial: VisitStats | null;
}

/**
 * Admin traffic dashboard: first-party, anonymous page-view stats for the
 * public site. Range switches hit /api/admin/visitors (session-protected).
 */
export default function AdminVisitorsPanel({ initial }: AdminVisitorsPanelProps) {
  const [range, setRange] = useState<VisitRange>(initial?.range ?? "7d");
  const [stats, setStats] = useState<VisitStats | null>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initial ? null : "Visitor stats are unavailable right now.",
  );
  const requestRef = useRef(0);

  const load = useCallback(async (next: VisitRange) => {
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/visitors?range=${next}`, {
        cache: "no-store",
      });
      const data = (await response.json().catch(() => null)) as
        | VisitStats
        | { error?: string }
        | null;
      if (request !== requestRef.current) return;
      if (
        !response.ok ||
        !data ||
        !("totals" in data) ||
        !("ledger" in data)
      ) {
        setError(
          (data && "error" in data && data.error) ||
            "Couldn't load visitor stats right now.",
        );
        return;
      }
      setStats(data);
    } catch {
      if (request === requestRef.current) {
        setError("Couldn't load visitor stats right now.");
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, []);

  const selectRange = (next: VisitRange) => {
    if (next === range && stats) return;
    setRange(next);
    void load(next);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.22em] text-white/40 uppercase">
            Admin · Traffic
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Site visits
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/50">
            Anonymous, first-party page views across the public site. No raw
            IPs, User-Agents or precise locations are stored.
          </p>
        </div>

        <div
          role="group"
          aria-label="Date range"
          className="flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1"
        >
          {VISIT_RANGES.map((option) => {
            const active = option === range;
            return (
              <button
                key={option}
                type="button"
                onClick={() => selectRange(option)}
                aria-pressed={active}
                disabled={loading}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-wait ${
                  active
                    ? "bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                    : "text-white/50 hover:text-white/85"
                }`}
              >
                {visitRangeLabel(option)}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ff8a7a]/30 bg-[#ff8a7a]/[0.07] px-4 py-3 text-xs text-[#ffc4bd]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load(range)}
            disabled={loading}
            className="rounded-full border border-white/20 px-3 py-1 font-medium text-white/85 transition hover:border-white/40 hover:bg-white/10 disabled:cursor-wait"
          >
            {loading ? "Retrying…" : "Retry"}
          </button>
        </div>
      )}

      {!stats && !error && (
        <p className="mt-6 text-sm text-white/45">Loading visitor stats…</p>
      )}

      {stats && (
        <>
          <section
            aria-label="Summary"
            className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className={CARD_CLASS}>
              <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.18em] text-white/45 uppercase">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-emerald-300/90"
                />
                Online now
              </p>
              <p className="mt-2 text-3xl leading-none font-semibold tracking-tight tabular-nums">
                {formatNumber(stats.ledger.online)}
              </p>
              <p className="mt-2 text-[11px] text-white/40">last 45 seconds</p>
            </div>
            <div className={CARD_CLASS}>
              <p className="text-[10px] font-semibold tracking-[0.18em] text-white/45 uppercase">
                Unique browsers
              </p>
              <p className="mt-2 text-3xl leading-none font-semibold tracking-tight tabular-nums">
                {formatNumber(stats.totals.visitors)}
              </p>
              <p className="mt-2 text-[11px] text-white/40">
                {visitRangeLabel(stats.range)}
              </p>
            </div>
            <div className={CARD_CLASS}>
              <p className="text-[10px] font-semibold tracking-[0.18em] text-white/45 uppercase">
                Visits
              </p>
              <p className="mt-2 text-3xl leading-none font-semibold tracking-tight tabular-nums">
                {formatNumber(stats.totals.visits)}
              </p>
              <p className="mt-2 text-[11px] text-white/40">
                sessions with a page view
              </p>
            </div>
            <div className={CARD_CLASS}>
              <p className="text-[10px] font-semibold tracking-[0.18em] text-white/45 uppercase">
                Page views
              </p>
              <p className="mt-2 text-3xl leading-none font-semibold tracking-tight tabular-nums">
                {formatNumber(stats.totals.pageviews)}
              </p>
              <p className="mt-2 text-[11px] text-white/40">
                avg time on page {formatDuration(stats.totals.avgDwellMs)}
              </p>
            </div>
          </section>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl border border-white/10 bg-white/[0.025] px-4 py-3 text-[11px] text-white/50">
            <span>
              Today (IST):{" "}
              <strong className="font-semibold text-white/85">
                {formatNumber(stats.today.visitors)}
              </strong>{" "}
              {stats.today.visitors === 1 ? "browser" : "browsers"} ·{" "}
              <strong className="font-semibold text-white/85">
                {formatNumber(stats.today.pageviews)}
              </strong>{" "}
              page views
            </span>
            <span>
              All-time ledger:{" "}
              <strong className="font-semibold text-white/85">
                {formatNumber(stats.ledger.uniqueBrowsers)}
              </strong>{" "}
              unique browsers
            </span>
            {loading && <span className="text-white/35">Updating…</span>}
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-3">
            <section className={SECTION_CLASS} aria-labelledby="visitors-top-pages">
              <h2
                id="visitors-top-pages"
                className="text-sm font-semibold tracking-tight text-white/90"
              >
                Top pages
              </h2>
              {stats.topPages.length === 0 ? (
                <p className="mt-3 text-xs text-white/40">
                  No page views in this range yet.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-white/5">
                  {stats.topPages.map((page) => (
                    <ListRow
                      key={page.path}
                      label={
                        <span className="font-mono text-[11px]" title={page.path}>
                          {page.path}
                        </span>
                      }
                      views={page.pageviews}
                      visitors={page.visitors}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className={SECTION_CLASS} aria-labelledby="visitors-top-sources">
              <h2
                id="visitors-top-sources"
                className="text-sm font-semibold tracking-tight text-white/90"
              >
                Where they came from
              </h2>
              {stats.topReferrers.length === 0 ? (
                <p className="mt-3 text-xs text-white/40">
                  No referrers in this range yet.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-white/5">
                  {stats.topReferrers.map((source) => (
                    <ListRow
                      key={source.referrerHost ?? "direct"}
                      label={
                        source.referrerHost ? (
                          source.referrerHost
                        ) : (
                          <span className="text-white/55">Direct / none</span>
                        )
                      }
                      views={source.pageviews}
                      visitors={source.visitors}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className={SECTION_CLASS} aria-labelledby="visitors-top-countries">
              <h2
                id="visitors-top-countries"
                className="text-sm font-semibold tracking-tight text-white/90"
              >
                Countries
              </h2>
              {stats.topCountries.length === 0 ? (
                <p className="mt-3 text-xs text-white/40">
                  No country data in this range yet.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-white/5">
                  {stats.topCountries.map((row) => (
                    <ListRow
                      key={row.country ?? "unknown"}
                      label={
                        <span className="inline-flex items-center gap-2">
                          <span aria-hidden="true">
                            {countryFlag(row.country)}
                          </span>
                          <span>{countryName(row.country)}</span>
                          {row.country && (
                            <span className="font-mono text-[10px] text-white/35">
                              {row.country}
                            </span>
                          )}
                        </span>
                      }
                      views={row.pageviews}
                      visitors={row.visitors}
                    />
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section
            className={`${SECTION_CLASS} mt-5`}
            aria-labelledby="visitors-recent"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="visitors-recent"
                className="text-sm font-semibold tracking-tight text-white/90"
              >
                Recent visits
              </h2>
              <p className="text-[11px] text-white/35">
                latest {stats.recent.length} page views in this range
              </p>
            </div>

            {stats.recent.length === 0 ? (
              <p className="mt-3 text-xs text-white/40">
                No page views recorded in this range yet. Browse a public page
                and it will show up here.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] tracking-[0.14em] text-white/35 uppercase">
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        When
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Visitor
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Page
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Source
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Location
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Device
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        On page
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {stats.recent.map((visit) => (
                      <tr key={visit.id} className="text-white/70">
                        <td className="py-2.5 pr-4 text-[11px] whitespace-nowrap text-white/55">
                          {formatWhen(visit.createdAt)}
                        </td>
                        <td className="py-2.5 pr-4">
                          <span
                            className="font-mono text-[11px] text-white/75"
                            title="Short hash of the anonymous browser id"
                          >
                            {visit.visitor || "—"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4">
                          <span
                            className="block max-w-[200px] truncate font-mono text-[11px] text-white/80"
                            title={visit.path}
                          >
                            {visit.path}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-[11px] whitespace-nowrap text-white/60">
                          {visit.referrerHost ?? "Direct"}
                        </td>
                        <td className="py-2.5 pr-4 text-[11px] whitespace-nowrap">
                          <span title={countryName(visit.country)}>
                            <span aria-hidden="true">
                              {countryFlag(visit.country)}
                            </span>{" "}
                            {visit.country ?? "Unknown"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-[11px] whitespace-nowrap text-white/60">
                          {[visit.browser, visit.os, visit.device]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </td>
                        <td className="py-2.5 text-right text-[11px] whitespace-nowrap tabular-nums text-white/65">
                          {formatDuration(visit.dwellMs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <p className="mt-4 text-[11px] leading-relaxed text-white/30">
            Page-view rows are pruned after 12 months. Visitor and session ids
            are SHA-256 hashes of random browser tokens; only the external
            referrer host, coarse country (ISO-2 from the CDN header) and
            UA-derived browser / OS / device class are kept.
          </p>
        </>
      )}
    </div>
  );
}
