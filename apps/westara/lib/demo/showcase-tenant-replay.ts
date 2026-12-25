/**
 * Daily net-worth replay and automated realism checks for the Familie Sommer book (v2).
 * Each day: quantity held on that date × that symbol's daily close, plus the
 * running cash balance from the bookings (regular salary in, irregular spend out).
 * Symbols with no stored closes walk on a trading-day (Mon–Fri) seeded path
 * driven by a shared MSCI-World-like market factor (~7.5%/yr drift, ~3.87%/mo
 * std dev, 2 realistic pullback windows in Feb/Mar and Aug/Sep) with zero
 * equity moves on weekends so the curve looks like a real family's portfolio.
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
import {
  isBankHoliday,
  NON_CONSUMPTION,
  sid,
} from "./showcase-tenant-plan-math";
import type {
  ShowcaseAccount,
  ShowcaseBooking,
  ShowcaseHolding,
  ShowcaseLog,
  ShowcasePlan,
  ShowcaseSnapshot,
} from "./showcase-tenant-types";

export const SHOWCASE_REPLAY_PEOPLE: readonly ShowcasePersonKey[] = [
  "jan",
  "lena",
  "mia",
];

/**
 * Household tape (liquid: cash + securities): no single day may move more than
 * this percentage even on major event days.
 */
export const SHOWCASE_MAX_DAILY_JUMP_PCT = 15;

/** Realistic curve thresholds enforced in showcase-tenant-audit.ts and unit tests. */
export const SHOWCASE_REALISM_THRESHOLDS = {
  /** Max daily net-worth change (%) on non-event days (vs ~206k EUR net worth). */
  maxNonEventDailyNwPct: 0.5,
  /** Max daily liquid jump (%) on non-event days. */
  maxUnexplainedDailyJumpPct: 2.0,
  /** Max daily liquid jump (%) even on named event days. */
  maxDailyJumpPct: 5.0,
  /** Minimum number of negative months in 2026. */
  minNegativeMonths: 3,
  /** Minimum coefficient of variation of monthly total spending across 2026. */
  minMonthlySpendCv: 0.12,
  /** Minimum CV of monthly spending excluding September (car trade month). */
  minMonthlySpendCvExSep: 0.15,
  /** Minimum number of variable categories that skip at least 1 month. */
  minSkippingCategories: 4,
} as const;

/**
 * Calibrated trading-day equity walk (~7.5%/yr drift, ~0.65%/trading-day portfolio std):
 * on ~30k EUR holdings out of ~206k EUR net worth, market noise moves total net worth
 * by ~0.08–0.12% (~170–240 EUR) on a typical trading day, with zero weekend moves.
 */
const MARKET_TRADING_DRIFT = 0.00028;
const MARKET_TRADING_VOL = 0.0048;
const IDIO_TRADING_VOL = 0.002;
const WALK_VOL_CRYPTO = 0.014;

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

function isWeekend(date: string): boolean {
  if (isBankHoliday(date)) return true;
  const dow = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return dow === 0 || dow === 6;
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

/**
 * Deterministic market regime adjustments per trading day so the simulated
 * MSCI World / equity factor exhibits 2 realistic pullback windows (-5% to -6%)
 * and organic choppy drift without creating an artificial May/June vertical cliff.
 */
function marketRegimeLogStep(date: string): number {
  const md = date.slice(5, 10);
  // Spring 3-week equity drawdown (~-7.2% over ~18 trading days, clearly visible on 50k holdings)
  if (md >= "03-05" && md <= "03-31") return -0.0048;
  // Spring recovery (~+4.5% over ~22 trading days)
  if (md >= "04-06" && md <= "05-08") return 0.0019;
  // Calm summer plateau
  if (md >= "06-08" && md <= "07-18") return 0.0004;
  // Autumn 3-week equity drawdown (~-7.8% over ~20 trading days, clearly visible on 50k holdings)
  if (md >= "08-10" && md <= "09-07") return -0.0042;
  // Autumn rally (~+5.2% over ~28 trading days)
  if (md >= "09-21" && md <= "11-06") return 0.0018;
  // Quiet year-end drift
  if (md >= "11-16" && md <= "12-18") return 0.0005;
  return 0;
}

/** Realistic volatility clustering: calm weeks (~0.5x), normal (~1.0x), choppy (~1.5x). */
function marketWeekVolMultiplier(dayIndex: number): number {
  const week = Math.floor(dayIndex / 7);
  const pattern = [
    0.7, 1.3, 0.5, 0.9, 1.4, 0.6, 0.5, 1.1, 1.5, 1.4, 0.8, 0.5, 0.6, 1.2, 0.9,
    0.5, 0.7, 1.3, 0.6, 0.5, 0.8, 1.1, 0.5, 0.6, 0.9, 0.5, 0.7, 1.0, 0.5, 0.6,
    1.3, 1.5, 1.4, 1.2, 0.8, 0.6, 0.9, 1.2, 0.7, 0.5, 0.8, 1.3, 0.6, 0.5, 0.9,
    1.1, 0.6, 0.5, 1.0, 0.8, 0.6, 0.7,
  ];
  return pattern[week % pattern.length] ?? 1.0;
}

function buildMarketFactor(dates: readonly string[]): number[] {
  const rand = mulberry32(hashSeed("showcase:v2:msci-world-eur-factor-v3"));
  const logs: number[] = [0];
  for (let i = 1; i < dates.length; i += 1) {
    const date = dates[i] ?? "";
    if (isWeekend(date)) {
      logs.push(logs[i - 1] ?? 0);
      continue;
    }
    const rawU = rand() + rand() + rand() - 1.5; // ~N(0, 0.5)
    const u = Math.max(-1.1, Math.min(1.1, rawU));
    const volMult = marketWeekVolMultiplier(i);
    const step =
      MARKET_TRADING_DRIFT +
      marketRegimeLogStep(date) +
      u * 1.9 * MARKET_TRADING_VOL * volMult;
    logs.push((logs[i - 1] ?? 0) + step);
  }
  return logs;
}

/** Seeded walk with realistic trading-day market correlation that lands on `endPrice` at the last date. */
export function seededWalk(
  key: string,
  dates: readonly string[],
  endPrice: number,
  crypto: boolean,
): Map<string, number> {
  const rand = mulberry32(hashSeed(key));
  const market = crypto ? null : buildMarketFactor(dates);
  const vol = crypto ? WALK_VOL_CRYPTO : IDIO_TRADING_VOL;
  const logs: number[] = [0];
  for (let i = 1; i < dates.length; i += 1) {
    const date = dates[i] ?? "";
    if (!crypto && isWeekend(date)) {
      logs.push(logs[i - 1] ?? 0);
      continue;
    }
    const rawU = rand() + rand() + rand() - 1.5;
    const u = Math.max(-1.05, Math.min(1.05, rawU));
    const mktStep = market
      ? (market[i] ?? 0) - (market[i - 1] ?? 0)
      : MARKET_TRADING_DRIFT;
    logs.push((logs[i - 1] ?? 0) + mktStep + u * 1.6 * vol);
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
      let market = 0;
      let statement = 0;
      let btc = 0;
      let positionCount = 0;
      for (const item of mine) {
        const qty = qtyOn(item.lots, date);
        if (qty <= 0) continue;
        positionCount += 1;
        const cents = Math.round(qty * item.priceOn(date) * 100);
        if (item.holding.quoteMode === "statement") {
          statement += cents;
        } else {
          market += cents;
        }
        if (item.holding.assetClass === "bitcoin") {
          btc += cents;
        }
      }
      const invested = market + statement;
      const total = cash + invested;
      const btcWeight = total > 0 ? btc / total : 0;
      out.push({
        id: sid(`snap:${person}:${date}`),
        owner: person,
        date,
        totalCents: total,
        cashCents: cash,
        investedCents: invested,
        positionCount,
        btcWeight,
        breakdown: buildAumSnapshotBreakdown({
          cashAum: cash / 100,
          investedAum: market / 100,
          statementAum: statement / 100,
          positionCount,
          refreshedAt,
        }),
      });
    }
  }
  return out;
}

export function showcaseHouseholdDaily(
  snapshots: readonly Pick<ShowcaseSnapshot, "date" | "totalCents">[],
): { date: string; totalCents: number }[] {
  const byDate = new Map<string, number>();
  for (const row of snapshots) {
    byDate.set(row.date, (byDate.get(row.date) ?? 0) + row.totalCents);
  }
  return [...byDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, totalCents]) => ({ date, totalCents }));
}

export function showcaseDailyTapeProblems(
  snapshots: readonly Pick<ShowcaseSnapshot, "date" | "totalCents">[],
  maxJumpPct: number = SHOWCASE_MAX_DAILY_JUMP_PCT,
): string[] {
  const days = showcaseHouseholdDaily(snapshots);
  const problems: string[] = [];
  if (days.length < 30) problems.push(`Tape has only ${days.length} days.`);
  let down = 0;
  for (let i = 1; i < days.length; i += 1) {
    const prev = days[i - 1]?.totalCents ?? 0;
    const cur = days[i]?.totalCents ?? 0;
    if (cur < prev) down += 1;
    if (prev > 0) {
      const pct = (Math.abs(cur - prev) / prev) * 100;
      if (pct > maxJumpPct) {
        problems.push(
          `${days[i]?.date} jumped ${pct.toFixed(1)}% (limit ${maxJumpPct}%).`,
        );
      }
    }
  }
  if (down < 15) problems.push(`Tape went down on only ${down} days.`);
  return problems;
}

function pearson(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 5) return 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i += 1) {
    ma += a[i] ?? 0;
    mb += b[i] ?? 0;
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i += 1) {
    const xa = (a[i] ?? 0) - ma;
    const xb = (b[i] ?? 0) - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

function dailyDeltas(values: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i += 1) {
    out.push((values[i] ?? 0) - (values[i - 1] ?? 0));
  }
  return out;
}

export type ShowcaseCurveRealismMetrics = {
  maxAdjacentMonthDeltaCorr: number;
  meanAdjacentMonthDeltaCorr: number;
  medianAdjacentMonthDeltaCorr: number;
  maxDailyJumpPct: number;
  maxUnexplainedDailyJumpPct: number;
  maxNonEventDailyNwPct: number;
  maxDailyJumpDate: string;
  exactRepeatMonthPairs: number;
  negativeMonthsCount: number;
  recurringIncomeMonthlyCv: number;
  monthlySpendCv: number;
  monthlySpendCvExSep: number;
  monthlySpendMinCents: number;
  monthlySpendMaxCents: number;
  monthlySpendExSepMinCents: number;
  monthlySpendExSepMaxCents: number;
  skippingCategoriesCount: number;
};

/** Named event dates where a larger single-day move is explicitly explained. */
function namedEventDates(bookings: readonly ShowcaseBooking[]): Set<string> {
  const out = new Set<string>();
  for (const row of bookings) {
    if (
      row.category === "Refunds" ||
      row.category === "Traveling" ||
      row.category === "Asset Sale Proceeds" ||
      row.category === "Insurance" ||
      (row.flow === "income" && row.category.startsWith("Salary")) ||
      row.cents >= 70_000
    ) {
      out.add(row.date);
    }
  }
  return out;
}

/**
 * Computes objective curve, income-regularity, and spending-irregularity metrics
 * over the 12 calendar months of 2026.
 */
export function computeShowcaseCurveRealism(
  plan: Pick<ShowcasePlan, "snapshots" | "bookings">,
): ShowcaseCurveRealismMetrics {
  const daily = showcaseHouseholdDaily(plan.snapshots).filter((row) =>
    row.date.startsWith("2026-"),
  );
  const byMonth = new Map<string, number[]>();
  for (const row of daily) {
    const m = row.date.slice(0, 7);
    const list = byMonth.get(m) ?? [];
    list.push(row.totalCents);
    byMonth.set(m, list);
  }
  const monthKeys = [...byMonth.keys()].sort();

  const corrs: number[] = [];
  let exactRepeatMonthPairs = 0;
  for (let i = 0; i < monthKeys.length; i += 1) {
    const a = byMonth.get(monthKeys[i] ?? "") ?? [];
    const da = dailyDeltas(a);
    if (i + 1 < monthKeys.length) {
      const b = byMonth.get(monthKeys[i + 1] ?? "") ?? [];
      const db = dailyDeltas(b);
      if (da.length >= 25 && db.length >= 25) {
        corrs.push(pearson(da, db));
      }
    }
    for (let j = i + 1; j < monthKeys.length; j += 1) {
      const b = byMonth.get(monthKeys[j] ?? "") ?? [];
      const db = dailyDeltas(b);
      if (
        da.length === db.length &&
        da.length > 0 &&
        da.every((v, idx) => v === db[idx])
      ) {
        exactRepeatMonthPairs += 1;
      }
    }
  }
  const maxAdjacentMonthDeltaCorr = corrs.length > 0 ? Math.max(...corrs) : 0;
  const meanAdjacentMonthDeltaCorr =
    corrs.length > 0 ? corrs.reduce((sum, v) => sum + v, 0) / corrs.length : 0;
  const sortedCorrs = [...corrs].sort((a, b) => a - b);
  const medianAdjacentMonthDeltaCorr =
    sortedCorrs.length > 0
      ? (sortedCorrs[Math.floor(sortedCorrs.length / 2)] ?? 0)
      : 0;

  const events = namedEventDates(plan.bookings);
  const netWorthRefCents = 20_600_000;
  let maxDailyJumpPct = 0;
  let maxUnexplainedDailyJumpPct = 0;
  let maxNonEventDailyNwPct = 0;
  let maxDailyJumpDate = "";
  for (let i = 1; i < daily.length; i += 1) {
    const prev = daily[i - 1]?.totalCents ?? 0;
    const cur = daily[i]?.totalCents ?? 0;
    const date = daily[i]?.date ?? "";
    if (prev <= 0) continue;
    const absDelta = Math.abs(cur - prev);
    const pct = (absDelta / prev) * 100;
    const nwPct = (absDelta / netWorthRefCents) * 100;
    if (pct > maxDailyJumpPct) {
      maxDailyJumpPct = pct;
      maxDailyJumpDate = date;
    }
    if (!events.has(date)) {
      if (pct > maxUnexplainedDailyJumpPct) maxUnexplainedDailyJumpPct = pct;
      if (nwPct > maxNonEventDailyNwPct) maxNonEventDailyNwPct = nwPct;
    }
  }

  let negativeMonthsCount = 0;
  for (let i = 0; i < monthKeys.length; i += 1) {
    const vals = byMonth.get(monthKeys[i] ?? "") ?? [];
    if (vals.length < 2) continue;
    const prevMonthEnd =
      i === 0
        ? (showcaseHouseholdDaily(plan.snapshots).find(
            (r) => r.date === SHOWCASE_OPENING_DATE,
          )?.totalCents ??
          vals[0] ??
          0)
        : (byMonth.get(monthKeys[i - 1] ?? "")?.at(-1) ?? vals[0] ?? 0);
    const curEnd = vals.at(-1) ?? 0;
    if (curEnd < prevMonthEnd) negativeMonthsCount += 1;
  }

  // Recurring base income regularity (regular monthly salaries + Kindergeld, excluding rare bonuses/refunds).
  const recurringIncomeByMonth = new Map<string, number>();
  const spendByMonth = new Map<string, number>();
  const catMonthSpend = new Map<string, Set<string>>();
  for (const m of monthKeys) {
    recurringIncomeByMonth.set(m, 0);
    spendByMonth.set(m, 0);
  }
  for (const row of plan.bookings) {
    if (!row.date.startsWith("2026-")) continue;
    const m = row.date.slice(0, 7);
    if (NON_CONSUMPTION.has(row.category)) continue;
    if (row.flow === "income") {
      const day = Number(row.date.slice(8, 10));
      if (
        (row.category.startsWith("Salary") &&
          (day <= 4 || (day >= 13 && day <= 15))) ||
        row.category === "Government Benefits"
      ) {
        recurringIncomeByMonth.set(
          m,
          (recurringIncomeByMonth.get(m) ?? 0) + row.cents,
        );
      }
    } else {
      spendByMonth.set(m, (spendByMonth.get(m) ?? 0) + row.cents);
      if (!row.contractKey) {
        const set = catMonthSpend.get(row.category) ?? new Set<string>();
        set.add(m);
        catMonthSpend.set(row.category, set);
      }
    }
  }

  const cv = (vals: number[]): number => {
    if (vals.length < 2) return 0;
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    if (mean === 0) return 0;
    const variance =
      vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
    return Math.sqrt(variance) / Math.abs(mean);
  };

  const incomeVals = [...recurringIncomeByMonth.values()];
  const spendVals = [...spendByMonth.values()];
  const spendValsExSep = [...spendByMonth.entries()]
    .filter(([m]) => m !== "2026-09")
    .map(([, v]) => v);
  let skippingCategoriesCount = 0;
  for (const monthsPresent of catMonthSpend.values()) {
    if (monthsPresent.size < 12) skippingCategoriesCount += 1;
  }

  return {
    maxAdjacentMonthDeltaCorr,
    meanAdjacentMonthDeltaCorr,
    medianAdjacentMonthDeltaCorr,
    maxDailyJumpPct,
    maxUnexplainedDailyJumpPct,
    maxNonEventDailyNwPct,
    maxDailyJumpDate,
    exactRepeatMonthPairs,
    negativeMonthsCount,
    recurringIncomeMonthlyCv: cv(incomeVals),
    monthlySpendCv: cv(spendVals),
    monthlySpendCvExSep: cv(spendValsExSep),
    monthlySpendMinCents: spendVals.length > 0 ? Math.min(...spendVals) : 0,
    monthlySpendMaxCents: spendVals.length > 0 ? Math.max(...spendVals) : 0,
    monthlySpendExSepMinCents:
      spendValsExSep.length > 0 ? Math.min(...spendValsExSep) : 0,
    monthlySpendExSepMaxCents:
      spendValsExSep.length > 0 ? Math.max(...spendValsExSep) : 0,
    skippingCategoriesCount,
  };
}

export function showcaseCurveRealismProblems(
  plan: Pick<ShowcasePlan, "snapshots" | "bookings">,
): string[] {
  const m = computeShowcaseCurveRealism(plan);
  const t = SHOWCASE_REALISM_THRESHOLDS;
  const problems: string[] = [];
  if (m.maxNonEventDailyNwPct > t.maxNonEventDailyNwPct) {
    problems.push(
      `Non-event daily net-worth move ${m.maxNonEventDailyNwPct.toFixed(2)}% > ${t.maxNonEventDailyNwPct}%`,
    );
  }
  if (m.maxUnexplainedDailyJumpPct > t.maxUnexplainedDailyJumpPct) {
    problems.push(
      `Unexplained daily jump ${m.maxUnexplainedDailyJumpPct.toFixed(2)}% > ${t.maxUnexplainedDailyJumpPct}%`,
    );
  }
  if (m.maxDailyJumpPct > t.maxDailyJumpPct) {
    problems.push(
      `Max daily jump ${m.maxDailyJumpPct.toFixed(2)}% > ${t.maxDailyJumpPct}%`,
    );
  }
  if (m.exactRepeatMonthPairs > 0) {
    problems.push(`Found ${m.exactRepeatMonthPairs} exact-repeat month pairs.`);
  }
  if (m.negativeMonthsCount < t.minNegativeMonths) {
    problems.push(
      `Only ${m.negativeMonthsCount} negative months in 2026 (need >= ${t.minNegativeMonths}).`,
    );
  }
  if (m.recurringIncomeMonthlyCv > 0.001) {
    problems.push(
      `Recurring base income CV ${m.recurringIncomeMonthlyCv.toFixed(4)} > 0.001 (salaries/Kindergeld must stay regular).`,
    );
  }
  if (m.monthlySpendCv < t.minMonthlySpendCv) {
    problems.push(
      `Monthly spending CV ${m.monthlySpendCv.toFixed(3)} < ${t.minMonthlySpendCv} (spending must vary across months).`,
    );
  }
  if (m.monthlySpendCvExSep < t.minMonthlySpendCvExSep) {
    problems.push(
      `Monthly spending CV (ex-Sep) ${m.monthlySpendCvExSep.toFixed(3)} < ${t.minMonthlySpendCvExSep} (non-car months must vary clearly).`,
    );
  }
  if (m.skippingCategoriesCount < t.minSkippingCategories) {
    problems.push(
      `Only ${m.skippingCategoriesCount} categories skip months (need >= ${t.minSkippingCategories}).`,
    );
  }
  return problems;
}
