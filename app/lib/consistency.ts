// Pure month-calendar and streak helpers shared by the LeetCode activity tile
// (UTC day buckets) and the Working check-in tiles (Asia/Kolkata days). No
// server-only imports, so route handlers and client components can both build
// the same calendars.

import type { ConsistencyDay, WorkingConsistency } from "./working";

export interface DateParts {
  year: number;
  /** 0 = January … 11 = December. */
  monthIndex: number;
  day: number;
}

export interface MonthConsistencyOptions {
  year: number;
  monthIndex: number;
  /** The current date, used for future flags, elapsed days and streaks. */
  today: DateParts;
  /** Submission counts keyed by date; a count > 0 marks the day active. */
  counts?: ReadonlyMap<string, number>;
  /** Check-in tiles: dates that are marked done. */
  marked?: ReadonlySet<string>;
}

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
export const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

const pad2 = (value: number) => String(value).padStart(2, "0");

export function dateKeyFromParts(
  year: number,
  monthIndex: number,
  day: number,
): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export function monthKeyFromParts(year: number, monthIndex: number): string {
  return `${year}-${pad2(monthIndex + 1)}`;
}

export function monthLabelFor(year: number, monthIndex: number): string {
  return `${MONTH_NAMES[monthIndex]} ${year}`;
}

/** Parse a valid `YYYY-MM-DD` date key; returns null for impossible dates. */
export function partsFromDateKey(value: string): DateParts | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, monthIndex: month - 1, day };
}

/** Today's year/month/day in the owner's timezone (Asia/Kolkata). */
export function istToday(now = new Date()): DateParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: pick("year"), monthIndex: pick("month") - 1, day: pick("day") };
}

/** Today's year/month/day in UTC — LeetCode buckets its calendar by UTC day. */
export function utcToday(now = new Date()): DateParts {
  return {
    year: now.getUTCFullYear(),
    monthIndex: now.getUTCMonth(),
    day: now.getUTCDate(),
  };
}

function compareMonthToToday(
  year: number,
  monthIndex: number,
  today: DateParts,
): number {
  if (year !== today.year) return year < today.year ? -1 : 1;
  if (monthIndex !== today.monthIndex) {
    return monthIndex < today.monthIndex ? -1 : 1;
  }
  return 0;
}

/**
 * Build one month's consistency calendar. Days after `today` are marked
 * future, have no activity/count, and never count toward streaks. Current and
 * longest streaks are scoped to the displayed month, matching the LeetCode
 * tile. A streak stays alive through today when yesterday is active; today can
 * still extend it until the day ends.
 */
export function buildMonthConsistency({
  year,
  monthIndex,
  today,
  counts,
  marked,
}: MonthConsistencyOptions): WorkingConsistency {
  const todayKey = dateKeyFromParts(today.year, today.monthIndex, today.day);
  const monthPosition = compareMonthToToday(year, monthIndex, today);
  const firstOfMonth = Date.UTC(year, monthIndex, 1);
  const firstWeekday = new Date(firstOfMonth).getUTCDay(); // 0 = Sunday
  const leadingBlanks = (firstWeekday + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((leadingBlanks + daysInMonth) / 7) * 7;

  const days: ConsistencyDay[] = [];
  let activeDays = 0;
  let runningStreak = 0;
  let longestStreak = 0;

  for (let cell = 0; cell < totalCells; cell += 1) {
    const dayNumber = cell - leadingBlanks + 1;
    if (dayNumber < 1 || dayNumber > daysInMonth) {
      days.push({
        date: "",
        day: null,
        label: "",
        active: false,
        future: false,
        inMonth: false,
      });
      continue;
    }

    const dateKey = dateKeyFromParts(year, monthIndex, dayNumber);
    const future = dateKey > todayKey;
    let active = false;
    let count: number | undefined;
    if (!future) {
      if (counts) {
        count = counts.get(dateKey) ?? 0;
        active = count > 0;
      } else if (marked) {
        active = marked.has(dateKey);
      }
    } else if (counts) {
      count = 0;
    }

    if (active) {
      activeDays += 1;
      runningStreak += 1;
      longestStreak = Math.max(longestStreak, runningStreak);
    } else {
      runningStreak = 0;
    }

    const day: ConsistencyDay = {
      date: dateKey,
      day: dayNumber,
      label: `${SHORT_MONTH_NAMES[monthIndex]} ${dayNumber}, ${year}`,
      active,
      future,
      inMonth: true,
    };
    if (count !== undefined) day.count = count;
    days.push(day);
  }

  const dayByNumber = new Map<number, ConsistencyDay>();
  for (const day of days) {
    if (day.inMonth && day.day !== null) dayByNumber.set(day.day, day);
  }

  let currentStreak = 0;
  if (monthPosition <= 0) {
    let cursor =
      monthPosition === 0
        ? dayByNumber.get(today.day)?.active
          ? today.day
          : today.day - 1
        : daysInMonth;
    while (cursor >= 1 && dayByNumber.get(cursor)?.active) {
      currentStreak += 1;
      cursor -= 1;
    }
  }

  const elapsedDays =
    monthPosition === 0
      ? Math.min(today.day, daysInMonth)
      : monthPosition < 0
        ? daysInMonth
        : 0;

  return {
    monthLabel: monthLabelFor(year, monthIndex),
    weekdays: WEEKDAYS,
    days,
    activeDays,
    elapsedDays,
    currentStreak,
    longestStreak,
  };
}
