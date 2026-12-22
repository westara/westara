/**
 * Daily net-worth replay for the Familie Sommer book.
 * Each day: quantity held on that date × that symbol's daily close, plus the
 * running cash balance from the bookings (salary in, spend out). Symbols with
 * no stored closes walk on a seeded path with an upward drift that ends on the
 * book price, so reruns write the same rows.
 */

import { priceHistoryStorageSymbol } from "@/lib/captain/pricing/price-lookup-shared";
import { buildAumSnapshotBreakdown } from "@/lib/captain/reports/aum-snapshot-breakdown-shared";
import {
  latestCloseOnOrBefore,
  type ShowcaseClose,
} from "./showcase-live-marks";
import {
  SHOWCASE_CLOCK,
  SHOWCASE_OPENING_DATE,
  type ShowcasePersonKey,
} from "./showcase-tenant-config";
import { sid } from "./showcase-tenant-plan-math";
import type {
  ShowcaseAccount,
  ShowcaseBooking,
  ShowcaseHolding,
  ShowcaseLog,
  ShowcaseSnapshot,
} from "./showcase-tenant-types";

export const SHOWCASE_REPLAY_PEOPLE: readonly ShowcasePersonKey[] = [
  "jan",
  "lena",
  "mia",
  "paul",
];

/** Daily drift and volatility for the seeded walk (log returns). */
/**
 * Household tape (liquid: cash + securities, illiquid is a constant offset on
 * the chart): no single day may move more than this. A salary day moves the
 * liquid base by about 7–12%, a price cliff or a missing series by far more.
 */
export const SHOWCASE_MAX_DAILY_JUMP_PCT = 15;

const WALK_DRIFT = 0.0006;
const WALK_VOL = 0.012;
const WALK_VOL_CRYPTO = 0.03;

export type ShowcaseReplayInput = {
  accounts: readonly ShowcaseAccount[];
  holdings: readonly ShowcaseHolding[];
  logbook: readonly ShowcaseLog[];
  bookings: readonly ShowcaseBooking[];
  closes?: ReadonlyMap<string, readonly ShowcaseClose[]>;
  /** Last snapshot date. The seed passes the real today. */
  end?: string;
  start?: string;
  refreshedAt?: string;
};

export function showcaseReplayDates(start: string, end: string): string[] {
  const out: string[] = [];
  const cursor = new Date(`${start}T00:00:00.000Z`);
  const stop = Date.parse(`${end}T00:00:00.000Z`);
  while (cursor.getTime() <= stop) {
    out.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

function hashSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded walk with upward drift that lands on `endPrice` at the last date. */
export function seededWalk(
  key: string,
  dates: readonly string[],
  endPrice: number,
  crypto: boolean,
): Map<string, number> {
  const rand = mulberry32(hashSeed(key));
  const vol = crypto ? WALK_VOL_CRYPTO : WALK_VOL;
  const logs: number[] = [0];
  for (let i = 1; i < dates.length; i += 1) {
    const u = rand() + rand() + rand() - 1.5; // ~N(0, 0.5)
    logs.push((logs[i - 1] ?? 0) + WALK_DRIFT + u * 2 * vol);
  }
  const last = logs.at(-1) ?? 0;
  const out = new Map<string, number>();
  dates.forEach((date, i) => {
    out.set(date, endPrice * Math.exp((logs[i] ?? 0) - last));
  });
  return out;
}

function signedQty(row: ShowcaseLog): number {
  if (row.transactionType === "sell") return -row.quantity;
  if (
    row.transactionType === "buy" ||
    row.transactionType === "opening_balance"
  )
    return row.quantity;
  return 0;
}

type Priced = {
  holding: ShowcaseHolding;
  lots: { date: string; qty: number }[];
  priceOn: (date: string) => number;
};

function priceHolding(
  holding: ShowcaseHolding,
  logbook: readonly ShowcaseLog[],
  closes: ReadonlyMap<string, readonly ShowcaseClose[]>,
  walkDates: readonly string[],
): Priced {
  const lots = logbook
    .filter(
      (row) =>
        row.accountKey === holding.accountKey && row.symbol === holding.symbol,
    )
    .map((row) => ({ date: row.date, qty: signedQty(row) }))
    .filter((row) => row.qty !== 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const bars =
    holding.quoteMode === "statement"
      ? []
      : (closes.get(priceHistoryStorageSymbol(holding)) ?? []);
  const walk = seededWalk(
    `walk:${holding.key}`,
    walkDates,
    holding.price,
    holding.assetClass === "bitcoin",
  );
  const firstBar = bars[0];
  const priceOn = (date: string): number => {
    const bar = latestCloseOnOrBefore(bars, date);
    if (bar) return bar.close;
    if (firstBar) {
      // Before the series: walk shape scaled onto the first stored close.
      const anchor = walk.get(firstBar.date) ?? holding.price;
      return (walk.get(date) ?? anchor) * (firstBar.close / anchor);
    }
    return walk.get(date) ?? walk.get(walkDates.at(-1) ?? "") ?? holding.price;
  };
  return { holding, lots, priceOn };
}

function qtyOn(lots: Priced["lots"], date: string): number {
  let qty = 0;
  for (const lot of lots) {
    if (lot.date > date) break;
    qty += lot.qty;
  }
  return qty > 1e-10 ? qty : 0;
}

export function replayShowcaseSnapshots(
  input: ShowcaseReplayInput,
): ShowcaseSnapshot[] {
  const start = input.start ?? SHOWCASE_OPENING_DATE;
  const end =
    input.end && input.end > SHOWCASE_CLOCK ? input.end : SHOWCASE_CLOCK;
  const dates = showcaseReplayDates(start, end);
  const walkDates = showcaseReplayDates(start, SHOWCASE_CLOCK);
  const closes = input.closes ?? new Map<string, readonly ShowcaseClose[]>();
  const refreshedAt = input.refreshedAt ?? `${SHOWCASE_CLOCK}T12:00:00.000Z`;
  const priced = input.holdings.map((row) =>
    priceHolding(row, input.logbook, closes, walkDates),
  );
  const cashAccounts = input.accounts.filter(
    (row) =>
      row.accountType === "bank_cash" || row.accountType === "credit_card",
  );
  const flows = new Map<string, { date: string; cents: number }[]>();
  for (const row of input.bookings) {
    const list = flows.get(row.accountKey) ?? [];
    list.push({
      date: row.date,
      cents: row.flow === "income" ? row.cents : -row.cents,
    });
    flows.set(row.accountKey, list);
  }
  for (const list of flows.values())
    list.sort((a, b) => a.date.localeCompare(b.date));
  const out: ShowcaseSnapshot[] = [];
  for (const person of SHOWCASE_REPLAY_PEOPLE) {
    const mine = priced.filter((row) => row.holding.owner === person);
    const cashRows = cashAccounts
      .filter((row) => row.owner === person)
      .map((row) => ({
        opening:
          row.accountType === "credit_card" ? 0 : (row.openingCents ?? 0),
        flows: flows.get(row.key) ?? [],
        index: 0,
        balance: 0,
      }));
    for (const row of cashRows) row.balance = row.opening;
    for (const date of dates) {
      let cash = 0;
      for (const row of cashRows) {
        while (
          row.index < row.flows.length &&
          (row.flows[row.index]?.date ?? "") <= date
        ) {
          row.balance += row.flows[row.index]?.cents ?? 0;
          row.index += 1;
        }
        cash += row.balance;
      }
      let invested = 0;
      let btc = 0;
      let positions = 0;
      for (const row of mine) {
        const qty = qtyOn(row.lots, date);
        if (qty <= 0) continue;
        const value = Math.round(qty * row.priceOn(date) * 100);
        invested += value;
        positions += 1;
        if (row.holding.symbol === "BTC") btc += value;
      }
      const total = invested + cash;
      out.push({
        id: sid(`aum:${person}:${date}`),
        owner: person,
        date,
        totalCents: total,
        cashCents: cash,
        investedCents: invested,
        positionCount: positions,
        btcWeight: total > 0 ? Number((btc / total).toFixed(4)) : 0,
        breakdown: buildAumSnapshotBreakdown({
          cashAum: cash / 100,
          investedAum: invested / 100,
          positionCount: positions,
          refreshedAt,
        }),
      });
    }
  }
  return out;
}

/** Household total per date. */
export function showcaseHouseholdDaily(
  snapshots: readonly Pick<ShowcaseSnapshot, "date" | "totalCents">[],
): { date: string; totalCents: number }[] {
  const byDate = new Map<string, number>();
  for (const row of snapshots)
    byDate.set(row.date, (byDate.get(row.date) ?? 0) + row.totalCents);
  return [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, totalCents]) => ({ date, totalCents }));
}

/** Gaps and daily jumps over `maxJumpPct` in the household tape. */
export function showcaseDailyTapeProblems(
  snapshots: readonly Pick<ShowcaseSnapshot, "date" | "totalCents">[],
  maxJumpPct: number,
): string[] {
  const days = showcaseHouseholdDaily(snapshots);
  const problems: string[] = [];
  for (let i = 1; i < days.length; i += 1) {
    const prev = days[i - 1];
    const cur = days[i];
    if (!prev || !cur) continue;
    const gap =
      (Date.parse(`${cur.date}T00:00:00Z`) -
        Date.parse(`${prev.date}T00:00:00Z`)) /
      86_400_000;
    if (gap !== 1)
      problems.push(`Showcase tape gap ${prev.date} → ${cur.date}`);
    if (prev.totalCents > 0) {
      const pct =
        (Math.abs(cur.totalCents - prev.totalCents) / prev.totalCents) * 100;
      if (pct > maxJumpPct)
        problems.push(`Showcase tape jumps ${pct.toFixed(1)}% on ${cur.date}`);
    }
  }
  return problems;
}
