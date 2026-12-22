/**
 * Pure plan for the daily Showcase replay: today's snapshot rows and the
 * activity pair that keeps the Insights "Stand" date on real days.
 * No DB. History is never returned: only the Berlin day passed in.
 */

import type { ShowcaseClose } from "./showcase-live-marks";
import { SHOWCASE_CLOCK } from "./showcase-tenant-config";
import { SHOWCASE_HORIZON_SPEND_CENTS } from "./showcase-tenant-plan-horizon";
import { sid } from "./showcase-tenant-plan-math";
import {
  replayShowcaseSnapshots,
  SHOWCASE_MAX_DAILY_JUMP_PCT,
  showcaseHouseholdDaily,
} from "./showcase-tenant-replay";
import type {
  ShowcaseBooking,
  ShowcasePlan,
  ShowcaseSnapshot,
} from "./showcase-tenant-types";

export type ShowcaseDailySkipReason =
  | "not_after_clock"
  | "no_prices"
  | "tape_jump";

export type ShowcaseDailyPlan =
  | { status: "skipped"; reason: ShowcaseDailySkipReason }
  | { status: "ready"; snapshots: ShowcaseSnapshot[] };

/** Berlin calendar date. */
export function showcaseBerlinToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
  }).format(now);
}

function previousDay(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Replay on stored closes, keep only `today`. The run needs the full range to
 * hold quantities and cash, but only today's rows leave this function, so a
 * scheduled run can never refill a past hole.
 */
export function planShowcaseDailySnapshots(input: {
  plan: Pick<ShowcasePlan, "accounts" | "holdings" | "logbook" | "bookings">;
  closes: ReadonlyMap<string, readonly ShowcaseClose[]>;
  today: string;
}): ShowcaseDailyPlan {
  const { plan, closes, today } = input;
  if (today <= SHOWCASE_CLOCK) {
    return { status: "skipped", reason: "not_after_clock" };
  }
  let barCount = 0;
  for (const bars of closes.values()) barCount += bars.length;
  if (barCount === 0) return { status: "skipped", reason: "no_prices" };
  const all = replayShowcaseSnapshots({
    accounts: plan.accounts,
    holdings: plan.holdings,
    logbook: plan.logbook,
    bookings: plan.bookings,
    closes,
    end: today,
    refreshedAt: `${today}T12:00:00.000Z`,
  });
  const daily = showcaseHouseholdDaily(all);
  const cur = daily.find((row) => row.date === today)?.totalCents ?? 0;
  const prev =
    daily.find((row) => row.date === previousDay(today))?.totalCents ?? 0;
  if (prev > 0) {
    const pct = (Math.abs(cur - prev) / prev) * 100;
    if (pct > SHOWCASE_MAX_DAILY_JUMP_PCT) {
      return { status: "skipped", reason: "tape_jump" };
    }
  }
  const snapshots = all.filter((row) => row.date === today);
  if (snapshots.length === 0) return { status: "skipped", reason: "no_prices" };
  return { status: "ready", snapshots };
}

export type ShowcaseActivityPair = {
  monthStart: string;
  monthEnd: string;
  accountKey: string;
  date: string;
  cents: number;
  income: Pick<ShowcaseBooking, "payee" | "category"> & { id: string };
  expense: Pick<ShowcaseBooking, "payee" | "category"> & { id: string };
};

/**
 * The cash-neutral salary-in / REWE-out pair the horizon books once a month.
 * The daily job moves the current month's pair to today, so the newest
 * recent-activity date follows real days. Amounts and month stay put.
 */
export function showcaseActivityPair(
  today: string,
  salaryCategory: string,
): ShowcaseActivityPair {
  const month = today.slice(0, 7);
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const endDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return {
    monthStart: `${month}-01`,
    monthEnd: `${month}-${String(endDay).padStart(2, "0")}`,
    accountKey: "joint",
    date: today,
    cents: SHOWCASE_HORIZON_SPEND_CENTS,
    income: {
      id: sid(`daily-activity:${month}:income`),
      payee: "Gehalt Brückner Technik GmbH",
      category: salaryCategory,
    },
    expense: {
      id: sid(`daily-activity:${month}:expense`),
      payee: "REWE",
      category: "Groceries",
    },
  };
}
