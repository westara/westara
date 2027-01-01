/** Compute-first household cashflow helper (internal: CFO pack). Spending + income only. No LLM. Not a product name. */

import { NEW_RECURRING_MIN_QUARTER_EUROS } from "@/lib/captain/ai/companion-deterministic-constants-shared";
import { healBankBookingPayee } from "@/lib/captain/budget/bank-booking-identity-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { payeeContainsFromDescription } from "@/lib/captain/budget/budget-rules-shared";
import {
  EMPTY_SAVINGS_PARTS,
  type SavingsAccountRef,
  type SavingsActualParts,
  savingsActualParts,
  savingsRateFromActual,
} from "@/lib/captain/budget/savings-shared";
import {
  calendarDayYmdInTimeZone,
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";

export const CFO_PACK_TOP_MAX = 5;
/** Trailing window for savings-rate / mix / recurring (inclusive through as-of). */
export const CFO_PACK_LOOKBACK_DAYS = 365;
/** Expense booked as reserves / depot funding — not consumption. */
export const CFO_PACK_DEPOT_FUNDING_CATEGORY = "Savings";

export type CfoPackActual = {
  id?: string;
  date: string;
  payee?: string;
  flow: "income" | "expense";
  amount: number;
  category?: string;
  /** Set when the row was imported. Null = captain-typed payee. */
  importHash?: string | null;
  /** Original bank text when a rename froze it. */
  bankPayee?: string | null;
  accountId?: string | null;
};

export type CfoPackEnvelopeLine = {
  category: string;
  planned: number;
  actual: number;
};

export type CfoPackCitation = {
  kind: "helper" | "category" | "payee" | "booking" | "period";
  id: string;
};

export type CfoPackSavingsRate = {
  d30: number | null;
  d90: number | null;
  d365: number | null;
};

export type CfoPackCategoryGravity = {
  category: string;
  weightPct: number;
  variance: number;
};

export type CfoPackIncomePayer = {
  payee: string;
  amount: number;
  weightPct: number;
};

export type CfoPackSpikeRow = {
  id: string;
  date: string;
  payee: string;
  amount: number;
  category: string;
  /** Trailing-90d median for this payee stem before the viewed month. */
  medianBaseline?: number;
};

export type CfoPackRecurringPayee = {
  payee: string;
  count: number;
  amount: number;
};

export type CfoPackCategoryMover = {
  category: string;
  current90: number;
  previous90: number;
  delta: number;
};

export type CfoPackEmptyReason = "need-90d" | "categorize" | null;

export type CfoPackOutput = {
  asOf: string;
  cashOnHand: number;
  runwayMonths: number | null;
  /** Trailing-3m consumption as a monthly burn. */
  burn: number;
  /** Days from the first spending in the 90-day window to `asOf`. */
  spendingDays?: number;
  income90: number;
  consumption90: number;
  savingsRate: CfoPackSavingsRate;
  /** Saved euros for the same windows as savingsRate. Zeros when empty. */
  savingsParts: {
    d30: SavingsActualParts;
    d90: SavingsActualParts;
    d365: SavingsActualParts;
  };
  categoryGravity: CfoPackCategoryGravity[];
  incomeMix: CfoPackIncomePayer[];
  spike5: CfoPackSpikeRow[];
  newRecurring: CfoPackRecurringPayee[];
  citations: CfoPackCitation[];
  emptyReason: CfoPackEmptyReason;
};

export type CfoPackInput = {
  asOf: string;
  cashOnHand: number;
  actuals: readonly CfoPackActual[];
  envelopeLines?: readonly CfoPackEnvelopeLine[];
  /** Household accounts. Missing flag uses the type and name guess. */
  accounts?: readonly SavingsAccountRef[];
};

export function cfoPackAsOfFromPeriod(year: number, month: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

/** Calendar date as YYYY-MM-DD in the household/app timezone (default Europe/Berlin). */
export function cfoPackTodayIso(
  today: Date = new Date(),
  timeZone: string | null | undefined = DEFAULT_CAPTAIN_TIMEZONE,
): string {
  return calendarDayYmdInTimeZone(timeZone, today);
}

/**
 * As-of for time-relative companion logic: last day of the viewed month,
 * but never after today (avoids false staleness mid-month).
 */
export function cfoPackReferenceAsOf(
  year: number,
  month: number,
  today: Date = new Date(),
  timeZone: string | null | undefined = DEFAULT_CAPTAIN_TIMEZONE,
): string {
  const periodEnd = cfoPackAsOfFromPeriod(year, month);
  const todayIso = cfoPackTodayIso(today, timeZone);
  return periodEnd < todayIso ? periodEnd : todayIso;
}

/** True when the user views the current calendar month or a year/all aggregate. */
export function cfoPackIsViewingCurrentPeriod(
  year: number,
  viewMonth: number | null | undefined,
  today: Date = new Date(),
  timeZone: string | null | undefined = DEFAULT_CAPTAIN_TIMEZONE,
): boolean {
  if (viewMonth == null) return true;
  const { year: y, month: m } = calendarPeriodInTimeZone(timeZone, today);
  return y === year && m === viewMonth;
}

/**
 * Top-spend or top-income mix from budget rollup rows for the viewed
 * Me / person / All period (month or year-All). Transfers are excluded;
 * Savings stays on the expense mix (Actuals Spent KPI includes it).
 */
export function buildCategoryGravityFromBudgetRows(
  rows: ReadonlyArray<{
    category: string;
    flow: string;
    actual: number;
    planned?: number;
  }>,
  flow: "expense" | "income" = "expense",
): CfoPackCategoryGravity[] {
  const byCategory = new Map<string, { actual: number; planned: number }>();
  for (const row of rows) {
    if (row.flow !== flow) continue;
    if (excludesFromBudgetTotals(row)) continue;
    const actual = Number.isFinite(row.actual) ? row.actual : 0;
    const planned = Number.isFinite(row.planned) ? (row.planned ?? 0) : 0;
    if (actual <= 0 && planned <= 0) continue;
    const category = row.category.trim() || "Other";
    const cur = byCategory.get(category) ?? { actual: 0, planned: 0 };
    cur.actual += actual;
    cur.planned += planned;
    byCategory.set(category, cur);
  }
  let total = 0;
  for (const totals of byCategory.values()) {
    if (totals.actual > 0) total += totals.actual;
  }
  return [...byCategory.entries()]
    .filter(([, totals]) => totals.actual > 0)
    .map(([category, totals]) => ({
      category,
      weightPct: total > 0 ? round1((totals.actual / total) * 100) : 0,
      variance: round1(totals.actual - totals.planned),
    }))
    .sort((a, b) => b.weightPct - a.weightPct)
    .slice(0, CFO_PACK_TOP_MAX);
}

/** Gravity-only pack for Actuals Top spend (viewed period). */
export function cfoPackFromCategoryGravity(
  asOf: string,
  categoryGravity: CfoPackCategoryGravity[],
): CfoPackOutput {
  return {
    asOf,
    cashOnHand: 0,
    runwayMonths: null,
    burn: 0,
    income90: 0,
    consumption90: 0,
    savingsRate: { d30: null, d90: null, d365: null },
    savingsParts: {
      d30: EMPTY_SAVINGS_PARTS,
      d90: EMPTY_SAVINGS_PARTS,
      d365: EMPTY_SAVINGS_PARTS,
    },
    categoryGravity,
    incomeMix: [],
    spike5: [],
    newRecurring: [],
    citations: [
      { kind: "helper", id: "cfo-pack" },
      { kind: "period", id: asOf },
    ],
    emptyReason: categoryGravity.length === 0 ? "need-90d" : null,
  };
}

const STATEMENT_CLOSING_PAYEE = /\babschluss\s+per\b/i;

export function isCfoDepotFundingCategory(
  category: string | undefined,
): boolean {
  return category?.trim() === CFO_PACK_DEPOT_FUNDING_CATEGORY;
}

/** Statement-close noise — never a spike / recurring / income-mix line. */
export function isCfoStatementClosing(payee: string | undefined): boolean {
  return STATEMENT_CLOSING_PAYEE.test(payee?.trim() ?? "");
}

type CfoPayeeRow = {
  payee?: string;
  importHash?: string | null;
  bankPayee?: string | null;
};

function cfoPayeeDisplayOptions(row: CfoPayeeRow) {
  return {
    imported:
      row.importHash === undefined
        ? undefined
        : Boolean(row.importHash?.trim()),
    bankPayee: row.bankPayee,
  };
}

/** Counterpart headline without IBAN / account tokens. */
export function cfoPackPayeeDisplay(
  payee: string | undefined,
  row?: CfoPayeeRow,
): string {
  const raw = payee?.trim() ?? "";
  if (!raw) return "Other";
  const title = budgetInboxPayeeDisplay(raw, {
    ...cfoPayeeDisplayOptions(row ?? {}),
  }).title.trim();
  if (title) return title;
  const healed = healBankBookingPayee(raw).title.trim();
  return healed || raw;
}

/** Full merchant title for insight copy (no scan-length clip). */
export function cfoPackPayeeInsightDisplay(
  payee: string | undefined,
  row?: CfoPayeeRow,
): string {
  const raw = payee?.trim() ?? "";
  if (!raw) return "Other";
  const title = budgetInboxPayeeDisplay(raw, {
    ...cfoPayeeDisplayOptions(row ?? {}),
    insightTitle: true,
  }).title.trim();
  if (title) return title;
  const healed = healBankBookingPayee(raw).title.trim();
  return healed || raw;
}

/** Stable merchant stem so FX / IBAN variants collapse to one line. */
export function cfoPackPayeeStem(payee: string | undefined): string {
  const raw = payee?.trim() ?? "";
  if (!raw) return "other";
  const stem = payeeContainsFromDescription(raw).trim().toLowerCase();
  if (stem) return stem;
  const display = cfoPackPayeeDisplay(raw).trim().toLowerCase();
  return display || "other";
}

export function isCfoCountableIncome(row: CfoPackActual): boolean {
  if (row.flow !== "income") return false;
  if (row.category && excludesFromBudgetTotals({ category: row.category })) {
    return false;
  }
  return Number.isFinite(row.amount);
}

export function isCfoConsumption(row: CfoPackActual): boolean {
  if (row.flow !== "expense") return false;
  if (row.category && excludesFromBudgetTotals({ category: row.category })) {
    return false;
  }
  if (isCfoDepotFundingCategory(row.category)) return false;
  return Number.isFinite(row.amount);
}

export function buildCfoPack(input: CfoPackInput): CfoPackOutput {
  const asOf = input.asOf.trim();
  const cash = Number.isFinite(input.cashOnHand)
    ? Math.max(0, input.cashOnHand)
    : 0;
  const consumption90 = windowConsumption(input.actuals, asOf, 90);
  const income90 = windowIncome(input.actuals, asOf, 90);
  const monthlyBurn = consumption90 > 0 ? consumption90 / 3 : 0;
  const runwayMonths = monthlyBurn > 0 ? round1(cash / monthlyBurn) : null;

  const savingsParts = {
    d30: windowSavingsParts(input.actuals, input.accounts, asOf, 30),
    d90: windowSavingsParts(input.actuals, input.accounts, asOf, 90),
    d365: windowSavingsParts(input.actuals, input.accounts, asOf, 365),
  };
  const savingsRate: CfoPackSavingsRate = {
    d30: windowSavingsRate(input.actuals, savingsParts.d30, asOf, 30),
    d90: windowSavingsRate(input.actuals, savingsParts.d90, asOf, 90),
    d365: windowSavingsRate(input.actuals, savingsParts.d365, asOf, 365),
  };

  const monthStart = `${asOf.slice(0, 7)}-01`;
  const categoryGravity = buildCategoryGravity(
    input.actuals,
    monthStart,
    asOf,
    input.envelopeLines ?? [],
  );
  const incomeMix = buildIncomeMix(input.actuals, asOf, 90);
  const spike5 = buildSpike5(input.actuals, monthStart, asOf);
  const newRecurring = buildNewRecurring(input.actuals, asOf);

  const has90dIncomeOrSpend = income90 > 0 || consumption90 > 0;
  const uncategorized = input.actuals.some(
    (row) =>
      (isCfoConsumption(row) || isCfoCountableIncome(row)) &&
      !row.category?.trim(),
  );
  let emptyReason: CfoPackEmptyReason = null;
  if (!has90dIncomeOrSpend) emptyReason = "need-90d";
  else if (uncategorized && categoryGravity.length === 0) {
    emptyReason = "categorize";
  }

  return {
    asOf,
    cashOnHand: round1(cash),
    runwayMonths,
    burn: round1(monthlyBurn),
    spendingDays: windowSpendingDays(input.actuals, asOf, 90),
    income90: round1(income90),
    consumption90: round1(consumption90),
    savingsRate,
    savingsParts,
    categoryGravity,
    incomeMix,
    spike5,
    newRecurring,
    citations: buildCitations(asOf, categoryGravity, spike5),
    emptyReason,
  };
}

function buildCitations(
  asOf: string,
  gravity: CfoPackCategoryGravity[],
  spikes: CfoPackSpikeRow[],
): CfoPackCitation[] {
  const citations: CfoPackCitation[] = [
    { kind: "helper", id: "cfo-pack" },
    { kind: "helper", id: "treasury-cash" },
    { kind: "period", id: asOf },
  ];
  for (const row of gravity) {
    citations.push({ kind: "category", id: row.category });
  }
  for (const row of spikes) {
    if (row.id) citations.push({ kind: "booking", id: row.id });
  }
  return citations;
}

function buildCategoryGravity(
  actuals: readonly CfoPackActual[],
  monthStart: string,
  asOf: string,
  envelope: readonly CfoPackEnvelopeLine[],
): CfoPackCategoryGravity[] {
  const byCategory = new Map<string, number>();
  let total = 0;
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if (row.date < monthStart || row.date > asOf) continue;
    const category = row.category?.trim() || "Other";
    byCategory.set(category, (byCategory.get(category) ?? 0) + row.amount);
    total += row.amount;
  }
  const varianceByCategory = new Map(
    envelope.map((line) => [line.category, line.actual - line.planned]),
  );
  const ranked = [...byCategory.entries()]
    .map(([category, amount]) => ({
      category,
      weightPct: total > 0 ? round1((amount / total) * 100) : 0,
      variance: round1(varianceByCategory.get(category) ?? 0),
    }))
    .sort((a, b) => b.weightPct - a.weightPct);
  return ranked.slice(0, CFO_PACK_TOP_MAX);
}

function isCfoListableConsumption(row: CfoPackActual): boolean {
  return isCfoConsumption(row) && !isCfoStatementClosing(row.payee);
}

function isCfoListableIncome(row: CfoPackActual): boolean {
  return isCfoCountableIncome(row) && !isCfoStatementClosing(row.payee);
}

function buildIncomeMix(
  actuals: readonly CfoPackActual[],
  asOf: string,
  days: number,
): CfoPackIncomePayer[] {
  const start = shiftIsoDate(asOf, -(days - 1));
  const byStem = new Map<string, { payee: string; amount: number }>();
  let total = 0;
  for (const row of actuals) {
    if (!isCfoListableIncome(row)) continue;
    if (row.date < start || row.date > asOf) continue;
    const stem = cfoPackPayeeStem(row.payee);
    const payee = cfoPackPayeeDisplay(row.payee, row);
    const cur = byStem.get(stem) ?? { payee, amount: 0 };
    cur.amount += row.amount;
    if (payee.length > cur.payee.length) cur.payee = payee;
    byStem.set(stem, cur);
    total += row.amount;
  }
  return [...byStem.values()]
    .map((row) => ({
      payee: row.payee,
      amount: round1(row.amount),
      weightPct: total > 0 ? round1((row.amount / total) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, CFO_PACK_TOP_MAX);
}

function buildSpike5(
  actuals: readonly CfoPackActual[],
  monthStart: string,
  asOf: string,
): CfoPackSpikeRow[] {
  const lookbackStart = shiftIsoDate(asOf, -89);
  const historyByStem = new Map<string, number[]>();
  for (const row of actuals) {
    if (!isCfoListableConsumption(row)) continue;
    if (row.date < lookbackStart || row.date >= monthStart) continue;
    const stem = cfoPackPayeeStem(row.payee);
    const list = historyByStem.get(stem) ?? [];
    list.push(row.amount);
    historyByStem.set(stem, list);
  }
  const bestByStem = new Map<string, CfoPackActual>();
  for (const row of actuals) {
    if (!isCfoListableConsumption(row)) continue;
    if (row.date < monthStart || row.date > asOf) continue;
    const stem = cfoPackPayeeStem(row.payee);
    const prev = bestByStem.get(stem);
    if (!prev || row.amount > prev.amount) bestByStem.set(stem, row);
  }
  const scored: { delta: number; row: CfoPackSpikeRow }[] = [];
  for (const [stem, row] of bestByStem) {
    const medianAmt = median(historyByStem.get(stem) ?? []);
    if (medianAmt == null || row.amount <= medianAmt) continue;
    const payee = cfoPackPayeeInsightDisplay(row.payee, row);
    scored.push({
      delta: row.amount - medianAmt,
      row: {
        id: row.id?.trim() || `${row.date}:${payee}:${row.amount}`,
        date: row.date,
        payee,
        amount: round1(row.amount),
        category: row.category?.trim() || "Other",
        medianBaseline: round1(medianAmt),
      },
    });
  }
  scored.sort((a, b) => b.delta - a.delta);
  return scored.slice(0, CFO_PACK_TOP_MAX).map((item) => item.row);
}

type RecurringStemStats = {
  payee: string;
  dates: Set<string>;
  amountByDate: Map<string, number>;
};

function buildNewRecurring(
  actuals: readonly CfoPackActual[],
  asOf: string,
): CfoPackRecurringPayee[] {
  const year = Number(asOf.slice(0, 4));
  const month = Number(asOf.slice(5, 7));
  const quarterIndex = Math.floor((month - 1) / 3);
  const qStartMonth = quarterIndex * 3 + 1;
  const qStart = `${year}-${String(qStartMonth).padStart(2, "0")}-01`;
  const prevQEnd = shiftIsoDate(qStart, -1);
  const prevQStartMonth = qStartMonth === 1 ? 10 : qStartMonth - 3;
  const prevQYear = qStartMonth === 1 ? year - 1 : year;
  const prevQStart = `${prevQYear}-${String(prevQStartMonth).padStart(2, "0")}-01`;

  const thisQ = new Map<string, RecurringStemStats>();
  const prevQ = new Set<string>();
  for (const row of actuals) {
    if (!isCfoListableConsumption(row)) continue;
    const stem = cfoPackPayeeStem(row.payee);
    if (row.date >= qStart && row.date <= asOf) {
      const cur = thisQ.get(stem) ?? {
        payee: cfoPackPayeeInsightDisplay(row.payee, row),
        dates: new Set<string>(),
        amountByDate: new Map<string, number>(),
      };
      cur.dates.add(row.date);
      const prevAmt = cur.amountByDate.get(row.date) ?? 0;
      if (row.amount > prevAmt) cur.amountByDate.set(row.date, row.amount);
      const display = cfoPackPayeeInsightDisplay(row.payee, row);
      if (display.length > cur.payee.length) cur.payee = display;
      thisQ.set(stem, cur);
    } else if (row.date >= prevQStart && row.date <= prevQEnd) {
      prevQ.add(stem);
    }
  }
  return [...thisQ.entries()]
    .filter(([, stats]) => stats.dates.size >= 2)
    .filter(([stem]) => !prevQ.has(stem))
    .filter(([, stats]) => {
      const total = [...stats.amountByDate.values()].reduce((s, n) => s + n, 0);
      return total >= NEW_RECURRING_MIN_QUARTER_EUROS;
    })
    .map(([, stats]) => ({
      payee: stats.payee,
      count: stats.dates.size,
      amount: round1(
        [...stats.amountByDate.values()].reduce((s, n) => s + n, 0),
      ),
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, CFO_PACK_TOP_MAX);
}

function windowSavingsParts(
  actuals: readonly CfoPackActual[],
  accounts: readonly SavingsAccountRef[] | undefined,
  asOf: string,
  days: number,
): SavingsActualParts {
  const start = shiftIsoDate(asOf, -(days - 1));
  return savingsActualParts({
    bookings: actuals.map((row) => ({
      id: row.id ?? "",
      date: row.date,
      amount: row.amount,
      flow: row.flow,
      accountId: row.accountId,
      category: row.category,
    })),
    accounts: accounts ?? [],
    from: start,
    to: asOf,
  });
}

function windowSavingsRate(
  actuals: readonly CfoPackActual[],
  parts: SavingsActualParts,
  asOf: string,
  days: number,
): number | null {
  const income = windowIncome(actuals, asOf, days);
  return savingsRateFromActual(parts.actual, income);
}

function windowIncome(
  actuals: readonly CfoPackActual[],
  asOf: string,
  days: number,
): number {
  const start = shiftIsoDate(asOf, -(days - 1));
  let income = 0;
  for (const row of actuals) {
    if (!isCfoCountableIncome(row)) continue;
    if (row.date < start || row.date > asOf) continue;
    income += row.amount;
  }
  return income;
}

function windowConsumption(
  actuals: readonly CfoPackActual[],
  asOf: string,
  days: number,
): number {
  const start = shiftIsoDate(asOf, -(days - 1));
  let consumption = 0;
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if (row.date < start || row.date > asOf) continue;
    consumption += row.amount;
  }
  return consumption;
}

function windowSpendingDays(
  actuals: readonly CfoPackActual[],
  asOf: string,
  days: number,
): number {
  const start = shiftIsoDate(asOf, -(days - 1));
  let first: string | null = null;
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if (row.date < start || row.date > asOf) continue;
    if (first == null || row.date < first) first = row.date;
  }
  if (first == null) return 0;
  return Math.round((Date.parse(asOf) - Date.parse(first)) / 86_400_000) + 1;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const even = sorted.length % 2 === 0;
  if (even) {
    return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  }
  return sorted[mid] ?? null;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = Date.UTC(year, (month ?? 1) - 1, day ?? 1);
  const next = new Date(utc + deltaDays * 86_400_000);
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function sumConsumptionByCategory(
  actuals: readonly CfoPackActual[],
  from: string,
  to: string,
): Map<string, number> {
  const byCategory = new Map<string, number>();
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if (row.date < from || row.date > to) continue;
    const category = row.category?.trim() || "Other";
    byCategory.set(category, (byCategory.get(category) ?? 0) + row.amount);
  }
  return byCategory;
}

/** Spend in the last 90 days vs the prior 90 days, by category. */
export function buildCategoryMovers90d(
  actuals: readonly CfoPackActual[],
  asOf: string,
  options?: {
    minDelta?: number;
    minPrevious?: number;
    max?: number;
  },
): CfoPackCategoryMover[] {
  const minDelta = options?.minDelta ?? 0;
  const minPrevious = options?.minPrevious ?? 0;
  const max = options?.max ?? CFO_PACK_TOP_MAX;
  const currentStart = shiftIsoDate(asOf, -89);
  const prevEnd = shiftIsoDate(currentStart, -1);
  const prevStart = shiftIsoDate(asOf, -179);

  const current = sumConsumptionByCategory(actuals, currentStart, asOf);
  const previous = sumConsumptionByCategory(actuals, prevStart, prevEnd);

  const ranked: CfoPackCategoryMover[] = [];
  for (const [category, current90] of current) {
    const previous90 = previous.get(category) ?? 0;
    const delta = round1(current90 - previous90);
    if (delta < minDelta) continue;
    if (previous90 < minPrevious) continue;
    ranked.push({
      category,
      current90: round1(current90),
      previous90: round1(previous90),
      delta,
    });
  }
  ranked.sort((a, b) => b.delta - a.delta);
  return ranked.slice(0, max);
}
