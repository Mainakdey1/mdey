// Frontend-only placeholder data for the Working tiles' monthly consistency
// charts. Deterministic so SSR and hydration render the same calendar.
// Replace this module with the real consistency API when the backend lands.

export type WorkingTileId = "rag-architectures" | "system-design";

export interface ConsistencyDay {
  /** Empty string for out-of-month padding cells. */
  date: string;
  day: number | null;
  label: string;
  active: boolean;
  future: boolean;
  inMonth: boolean;
  /** LeetCode submission count when the day comes from a real calendar. */
  count?: number;
}

export interface WorkingConsistency {
  monthLabel: string;
  weekdays: string[];
  days: ConsistencyDay[];
  activeDays: number;
  elapsedDays: number;
  currentStreak: number;
  longestStreak: number;
}

const YEAR = 2026;
const MONTH_INDEX = 11; // December
const DAY_MS = 24 * 60 * 60 * 1000;
/** Fixed mock "today" so the calendar is stable across server and client. */
const MOCK_TODAY = Date.UTC(YEAR, MONTH_INDEX, 25);
const MONTHS = [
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
const SHORT_MONTHS = [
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
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** Tiny deterministic PRNG so dummy histories stay consistent between renders. */
function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMonthlyConsistency(options: {
  seed: number;
  weekdayRate: number;
  weekendRate: number;
  recentStreak: number;
}): WorkingConsistency {
  const random = mulberry32(options.seed);
  const firstOfMonth = Date.UTC(YEAR, MONTH_INDEX, 1);
  const firstWeekday = new Date(firstOfMonth).getUTCDay(); // 0 = Sunday
  const leadingBlanks = (firstWeekday + 6) % 7; // Monday = 0
  const daysInMonth = new Date(
    Date.UTC(YEAR, MONTH_INDEX + 1, 0),
  ).getUTCDate();
  const totalCells = Math.ceil((leadingBlanks + daysInMonth) / 7) * 7;
  const recentStreakStart = MOCK_TODAY - (options.recentStreak - 1) * DAY_MS;
  const dayBeforeRecentStreak = recentStreakStart - DAY_MS;

  const days: ConsistencyDay[] = [];
  let activeDays = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  for (let cell = 0; cell < totalCells; cell++) {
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

    const time = Date.UTC(YEAR, MONTH_INDEX, dayNumber);
    const date = new Date(time);
    const future = time > MOCK_TODAY;
    const weekday = (date.getUTCDay() + 6) % 7; // Monday = 0
    const isWeekend = weekday >= 5;
    const rate = isWeekend ? options.weekendRate : options.weekdayRate;
    let active = !future && random() < rate;

    // Shape a believable recent streak rather than leaving it to chance.
    if (!future) {
      if (time >= recentStreakStart) active = true;
      else if (time === dayBeforeRecentStreak) active = false;
    }

    if (active) {
      activeDays += 1;
      runningStreak += 1;
      longestStreak = Math.max(longestStreak, runningStreak);
    } else {
      runningStreak = 0;
    }

    days.push({
      date: date.toISOString().slice(0, 10),
      day: dayNumber,
      label: `${SHORT_MONTHS[MONTH_INDEX]} ${dayNumber}, ${YEAR}`,
      active,
      future,
      inMonth: true,
    });
  }

  // Current streak only counts days up to the mock "today".
  let currentStreak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    if (!day.inMonth || day.future) continue;
    if (!day.active) break;
    currentStreak += 1;
  }

  return {
    monthLabel: `${MONTHS[MONTH_INDEX]} ${YEAR}`,
    weekdays: WEEKDAYS,
    days,
    activeDays,
    elapsedDays: 25,
    currentStreak,
    longestStreak,
  };
}

export const DUMMY_WORKING_CONSISTENCY: Record<
  WorkingTileId,
  WorkingConsistency
> = {
  "rag-architectures": buildMonthlyConsistency({
    seed: 20261225,
    weekdayRate: 0.8,
    weekendRate: 0.25,
    recentStreak: 6,
  }),
  "system-design": buildMonthlyConsistency({
    seed: 1242026,
    weekdayRate: 0.64,
    weekendRate: 0.16,
    recentStreak: 3,
  }),
};

export interface LeetCodeActivityResponse {
  activity: WorkingConsistency;
  username: string;
  profileUrl: string;
  fetchedAt: string;
  stale: boolean;
  cacheStatus: "hit" | "miss" | "stale";
}
