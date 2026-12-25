// Server-side LeetCode submission calendar fetcher for the Working tab.
// Uses LeetCode's undocumented public GraphQL endpoint. Responses are cached
// aggressively in memory and at the route/CDN layer, with stale fallback so a
// LeetCode hiccup never blanks the activity chart.

import type {
  ConsistencyDay,
  LeetCodeActivityResponse,
  WorkingConsistency,
} from "./working";

const LEETCODE_USERNAME =
  process.env.LEETCODE_USERNAME?.trim() || "magic_ron";
const LEETCODE_GRAPHQL_URL = "https://leetcode.com/graphql";

/** Successful responses are reused for six hours. */
export const LEETCODE_CACHE_SECONDS = 6 * 60 * 60;
const CACHE_TTL_MS = LEETCODE_CACHE_SECONDS * 1000;
/** If LeetCode fails, keep serving the last good response for up to a week. */
const STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const CALENDAR_QUERY = `
  query userProfileCalendar($username: String!, $year: Int) {
    matchedUser(username: $username) {
      username
      userCalendar(year: $year) {
        activeYears
        streak
        totalActiveDays
        submissionCalendar
      }
    }
  }
`;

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

interface CalendarQueryResponse {
  data?: {
    matchedUser?: {
      username?: string;
      userCalendar?: {
        submissionCalendar?: string;
      } | null;
    } | null;
  };
  errors?: { message?: string }[];
}

type FreshPayload = Omit<LeetCodeActivityResponse, "stale" | "cacheStatus">;

let cacheEntry: { payload: FreshPayload; storedAt: number } | null = null;
let inflight: Promise<FreshPayload> | null = null;

/** Today's year/month/day in the owner's timezone (Asia/Kolkata). */
function istDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: pick("year"), monthIndex: pick("month") - 1, day: pick("day") };
}

function parseSubmissionCounts(raw: string | undefined) {
  if (!raw) return new Map<string, number>();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const days = new Map<string, number>();
    for (const [timestamp, value] of Object.entries(parsed)) {
      const seconds = Number(timestamp);
      const count = Number(value);
      if (!Number.isFinite(seconds) || !Number.isFinite(count)) continue;
      const date = new Date(seconds * 1000).toISOString().slice(0, 10);
      days.set(date, (days.get(date) ?? 0) + count);
    }
    return days;
  } catch {
    return new Map<string, number>();
  }
}

function buildMonthActivity(
  countsByDate: Map<string, number>,
  year: number,
  monthIndex: number,
  todayDay: number,
): WorkingConsistency {
  const firstOfMonth = Date.UTC(year, monthIndex, 1);
  const firstWeekday = new Date(firstOfMonth).getUTCDay(); // 0 = Sunday
  const leadingBlanks = (firstWeekday + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((leadingBlanks + daysInMonth) / 7) * 7;
  const monthKey = String(monthIndex + 1).padStart(2, "0");

  const days: ConsistencyDay[] = [];
  let activeDays = 0;
  let runningStreak = 0;
  let longestStreak = 0;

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

    const dateKey = `${year}-${monthKey}-${String(dayNumber).padStart(2, "0")}`;
    const future = dayNumber > todayDay;
    const count = future ? 0 : (countsByDate.get(dateKey) ?? 0);
    const active = count > 0;

    if (active) {
      activeDays += 1;
      runningStreak += 1;
      longestStreak = Math.max(longestStreak, runningStreak);
    } else {
      runningStreak = 0;
    }

    days.push({
      date: dateKey,
      day: dayNumber,
      label: `${SHORT_MONTHS[monthIndex]} ${dayNumber}, ${year}`,
      active,
      future,
      inMonth: true,
      count,
    });
  }

  // Keep a streak alive through today if yesterday was active; today can
  // still be extended until the day ends.
  const dayByNumber = new Map(
    days
      .filter((day) => day.inMonth && day.day !== null)
      .map((day) => [day.day as number, day]),
  );
  let currentStreak = 0;
  let cursor = dayByNumber.get(todayDay)?.active ? todayDay : todayDay - 1;
  while (cursor >= 1 && dayByNumber.get(cursor)?.active) {
    currentStreak += 1;
    cursor -= 1;
  }

  return {
    monthLabel: `${MONTHS[monthIndex]} ${year}`,
    weekdays: WEEKDAYS,
    days,
    activeDays,
    elapsedDays: todayDay,
    currentStreak,
    longestStreak,
  };
}

async function fetchLeetCodeActivity(): Promise<FreshPayload> {
  const today = istDateParts();
  const response = await fetch(LEETCODE_GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Referer: "https://leetcode.com/",
      "User-Agent": "mdey-portfolio-leetcode-activity/1.0",
    },
    body: JSON.stringify({
      query: CALENDAR_QUERY,
      variables: { username: LEETCODE_USERNAME, year: today.year },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });

  if (!response.ok) {
    throw new Error(`LeetCode GraphQL responded with ${response.status}`);
  }

  const payload = (await response.json()) as CalendarQueryResponse;
  if (payload.errors?.length) {
    throw new Error(payload.errors[0]?.message || "LeetCode GraphQL error");
  }
  const matchedUser = payload.data?.matchedUser;
  if (!matchedUser?.userCalendar) {
    throw new Error("LeetCode user or calendar not found");
  }

  const username = matchedUser.username || LEETCODE_USERNAME;
  const counts = parseSubmissionCounts(
    matchedUser.userCalendar.submissionCalendar,
  );
  const activity = buildMonthActivity(
    counts,
    today.year,
    today.monthIndex,
    today.day,
  );

  return {
    activity,
    username,
    profileUrl: `https://leetcode.com/u/${encodeURIComponent(username)}/`,
    fetchedAt: new Date().toISOString(),
  };
}

/** Public cached LeetCode monthly submission activity. */
export async function getLeetCodeActivity(): Promise<LeetCodeActivityResponse> {
  const now = Date.now();
  if (cacheEntry && now - cacheEntry.storedAt < CACHE_TTL_MS) {
    return { ...cacheEntry.payload, stale: false, cacheStatus: "hit" };
  }

  try {
    if (!inflight) {
      inflight = fetchLeetCodeActivity().finally(() => {
        inflight = null;
      });
    }
    const payload = await inflight;
    cacheEntry = { payload, storedAt: Date.now() };
    return { ...payload, stale: false, cacheStatus: "miss" };
  } catch (error) {
    console.error("LeetCode activity fetch failed:", error);
    if (cacheEntry && Date.now() - cacheEntry.storedAt < STALE_TTL_MS) {
      return { ...cacheEntry.payload, stale: true, cacheStatus: "stale" };
    }
    throw error;
  }
}
