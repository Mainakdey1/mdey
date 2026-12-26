import type { WorkingConsistency } from "../lib/working";

interface WorkingConsistencyChartProps {
  data: WorkingConsistency | null;
  /** Gradient classes matching the tile's accent. */
  accentClass: string;
  /** Classes applied to active calendar days. */
  activeCellClass: string;
  /** Chart heading; defaults to the consistency label. */
  label?: string;
  /** Small chip beside the heading, e.g. "Editing". */
  badge?: string | null;
  /** Tiny hint beside the month label; defaults to the week layout hint. */
  weekHint?: string;
  loading?: boolean;
  error?: boolean;
  /** Owner mode: in-month days up to today become toggle buttons. */
  editable?: boolean;
  /** True while a day toggle is being saved; disables day buttons. */
  busy?: boolean;
  /** Date key of the day currently being saved, if any. */
  pendingDate?: string | null;
  /** Called with (dateKey, nextActive) when an editable day is clicked. */
  onToggleDay?: (date: string, nextActive: boolean) => void;
}

/**
 * Compact monthly calendar chart for a Working tile. Renders real check-in or
 * LeetCode calendars; when `editable`, in-month non-future days are accessible
 * toggle buttons for the owner.
 */
export default function WorkingConsistencyChart({
  data,
  accentClass,
  activeCellClass,
  label = "Consistency",
  badge = null,
  weekHint = "Mon – Sun",
  loading = false,
  error = false,
  editable = false,
  busy = false,
  pendingDate = null,
  onToggleDay,
}: WorkingConsistencyChartProps) {
  const interactive = editable && Boolean(onToggleDay);
  const summary = data
    ? `${label} chart for ${data.monthLabel}: ${data.activeDays} active days out of ${data.elapsedDays} so far, current streak ${data.currentStreak} days, best streak ${data.longestStreak} days.`
    : `${label} chart is ${loading ? "loading" : "unavailable"}.`;

  return (
    <figure className="relative">
      <div className="border-t border-white/[0.09] pt-4">
        <div className="flex items-center justify-between gap-3">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-semibold tracking-[0.2em] text-white/45 uppercase">
            {label}
            {badge && (
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[8px] font-medium tracking-[0.12em] text-white/35 normal-case">
                {badge}
              </span>
            )}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.055] px-2.5 py-1 text-[10px] font-semibold text-white/80">
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full bg-gradient-to-br ${accentClass} ${
                data ? "" : "opacity-40"
              }`}
            />
            {data ? `${data.currentStreak} day streak` : "— streak"}
          </span>
        </div>

        {!data ? (
          <div
            role="status"
            aria-label={summary}
            className="mt-3 flex min-h-[156px] flex-col justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.018] px-3 py-4"
          >
            {error ? (
              <p className="text-center text-[11px] leading-relaxed text-white/40">
                Activity is unavailable right now.
                <br />
                Please check back in a moment.
              </p>
            ) : (
              <div
                aria-hidden="true"
                className="grid grid-cols-7 gap-1 motion-safe:animate-pulse"
              >
                {Array.from({ length: 7 }, (_, index) => (
                  <span
                    key={`weekday-skeleton-${index}`}
                    className="mx-auto mb-0.5 h-2 w-2 rounded-full bg-white/[0.06]"
                  />
                ))}
                {Array.from({ length: 35 }, (_, index) => (
                  <span
                    key={`day-skeleton-${index}`}
                    className="aspect-square rounded-[0.45rem] bg-white/[0.045]"
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-3 flex items-end gap-4">
            <div className="min-w-0 w-full max-w-[196px]">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium tracking-[0.14em] text-white/45 uppercase">
                  {data.monthLabel}
                </span>
                <span className="hidden text-[9px] text-white/25 min-[390px]:inline">
                  {weekHint}
                </span>
              </div>
              <div
                role={interactive ? "group" : "img"}
                aria-label={summary}
                className="grid grid-cols-7 gap-1"
              >
                {data.weekdays.map((weekday, index) => (
                  <span
                    key={`weekday-${index}`}
                    aria-hidden="true"
                    className="pb-0.5 text-center text-[9px] font-medium text-white/28"
                  >
                    {weekday}
                  </span>
                ))}
                {data.days.map((day, index) => {
                  if (!day.inMonth) {
                    return (
                      <span
                        key={`blank-${index}`}
                        aria-hidden="true"
                        className="aspect-square rounded-[0.45rem]"
                      />
                    );
                  }
                  const status = day.active
                    ? typeof day.count === "number"
                      ? `${day.count} submission${day.count === 1 ? "" : "s"}`
                      : "active"
                    : day.future
                      ? "upcoming"
                      : typeof day.count === "number"
                        ? "no submissions"
                        : "no check-in";
                  const cellTone = day.active
                    ? `border-transparent ${activeCellClass}`
                    : day.future
                      ? "border-dashed border-white/[0.07] bg-white/[0.015] text-white/15"
                      : "border-white/[0.05] bg-white/[0.055] text-white/35";

                  if (interactive && !day.future) {
                    const isPending = pendingDate === day.date;
                    const nextAction = day.active ? "unmark" : "mark done";
                    return (
                      <button
                        key={day.date}
                        type="button"
                        aria-pressed={day.active}
                        aria-busy={isPending || undefined}
                        aria-label={`${day.label} — ${
                          day.active ? "done" : "not done"
                        }. ${
                          busy
                            ? "Saving…"
                            : `Click to ${nextAction}.`
                        }`}
                        title={`${day.label} · ${
                          day.active ? "done" : "not done"
                        } — click to ${nextAction}`}
                        disabled={busy}
                        onClick={() => onToggleDay?.(day.date, !day.active)}
                        className={`relative flex aspect-square cursor-pointer items-center justify-center rounded-[0.45rem] border p-0 text-[10px] font-semibold tabular-nums transition duration-150 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80 disabled:cursor-wait disabled:opacity-70 motion-reduce:transition-none ${
                          day.active
                            ? cellTone
                            : "border-white/20 bg-white/[0.04] text-white/55 hover:border-white/50 hover:bg-white/10"
                        } ${isPending ? "ring-2 ring-white/60" : ""}`}
                      >
                        {day.day}
                        {day.active && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-px right-[3px] text-[7px] leading-none font-bold"
                          >
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  }

                  return (
                    <span
                      key={day.date}
                      aria-hidden="true"
                      title={`${day.label} · ${status}`}
                      className={`flex aspect-square items-center justify-center rounded-[0.45rem] border text-[10px] font-semibold tabular-nums transition-colors duration-200 ${cellTone}`}
                    >
                      {day.day}
                    </span>
                  );
                })}
              </div>
            </div>

            <dl className="flex min-w-0 flex-1 flex-col items-end gap-2.5 text-right">
              <div>
                <dt className="text-[9px] font-medium tracking-[0.16em] text-white/35 uppercase">
                  Active
                </dt>
                <dd className="mt-1 text-lg leading-none font-semibold text-white">
                  {data.activeDays}
                  <span className="ml-1 text-[11px] font-medium text-white/40">
                    / {data.elapsedDays}d
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-[9px] font-medium tracking-[0.16em] text-white/35 uppercase">
                  Best streak
                </dt>
                <dd className="mt-1 text-lg leading-none font-semibold text-white">
                  {data.longestStreak}
                  <span className="ml-1 text-[11px] font-medium text-white/40">
                    days
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </figure>
  );
}
