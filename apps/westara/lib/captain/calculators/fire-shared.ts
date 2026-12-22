/**
 * FIRE (Unabhängigkeit) illustration — pure math, client-safe.
 *
 * The captain types the withdrawal rate. There is no default rate and no
 * default return: an empty return means a flat pace (no interest), the same
 * shape as the savings-goal pace. No pension line. Not advice, not a forecast.
 */

/** Months a figure may be built from: the last 12 closed months. */
export const FIRE_SPEND_WINDOW_MONTHS = 12;

/** Below this many months with actuals, spend and saving are not prefilled. */
export const FIRE_SPEND_MIN_MONTHS = 3;

/** Years are capped; beyond this the page says "more than 100 years". */
export const FIRE_MAX_YEARS = 100;

/** Accepted withdrawal-rate range in percent (exclusive of 0). */
export const FIRE_WITHDRAWAL_RATE_MAX_PCT = 20;

/** Accepted real-return range in percent per year. */
export const FIRE_RETURN_MIN_PCT = -10;
export const FIRE_RETURN_MAX_PCT = 20;

export type FireMonthlyActual = {
  year: number;
  month: number;
  /** Expense actual, positive. */
  expense: number;
  /** Income actual, positive. */
  income: number;
};

export type FireSpendSummary = {
  /** Months in the window that carry any actual. */
  months: number;
  /** Average monthly expense over those months; null below the minimum. */
  avgMonthlyExpense: number | null;
  /** Average monthly income over those months; null below the minimum. */
  avgMonthlyIncome: number | null;
};

function finite(value: number | null | undefined): number {
  return value != null && Number.isFinite(value) ? value : 0;
}

function monthIndex(year: number, month: number): number {
  return year * 12 + (month - 1);
}

/**
 * Average actual spend and income over the last closed months before
 * `current` (the running month never counts). Months with no actual at all
 * are skipped, so a book that started six months ago averages six months.
 */
export function summarizeFireSpend(
  points: readonly FireMonthlyActual[],
  current: { year: number; month: number },
  windowMonths = FIRE_SPEND_WINDOW_MONTHS,
  minMonths = FIRE_SPEND_MIN_MONTHS,
): FireSpendSummary {
  const end = monthIndex(current.year, current.month);
  const start = end - windowMonths;
  const byMonth = new Map<number, { expense: number; income: number }>();
  for (const point of points) {
    const index = monthIndex(point.year, point.month);
    if (index < start || index >= end) continue;
    const bucket = byMonth.get(index) ?? { expense: 0, income: 0 };
    bucket.expense += Math.max(0, finite(point.expense));
    bucket.income += Math.max(0, finite(point.income));
    byMonth.set(index, bucket);
  }
  let months = 0;
  let expense = 0;
  let income = 0;
  for (const bucket of byMonth.values()) {
    if (bucket.expense <= 0 && bucket.income <= 0) continue;
    months += 1;
    expense += bucket.expense;
    income += bucket.income;
  }
  if (months < minMonths) {
    return { months, avgMonthlyExpense: null, avgMonthlyIncome: null };
  }
  return {
    months,
    avgMonthlyExpense: expense / months,
    avgMonthlyIncome: income / months,
  };
}

/** One booked fee in the window, base currency, positive. */
export type FireFeeRow = {
  /** A fee on a buy or sell, or a standalone fee booking. */
  kind: "trade" | "booking";
  accountId: string;
  accountName: string | null;
  amount: number;
};

/** One account's share of a card figure (fees, cash). */
export type FireAccountAmount = {
  accountId: string;
  name: string;
  amount: number;
};

/** The largest accounts, and everything else folded into one line. */
export type FireAccountSplit = {
  /** Largest positive amounts first, at most `FIRE_TOP_ACCOUNTS`. */
  accounts: FireAccountAmount[];
  /** Accounts left out of `accounts`, and their amounts together. */
  otherAccountCount: number;
  otherAccountsAmount: number;
};

/** What the 12-month fee total is made of. */
export type FireFeeBreakdown = FireAccountSplit & {
  /** Fees charged on buys and sells. */
  trades: number;
  tradeCount: number;
  /** Standalone fee bookings (custody, account fees, …). */
  bookings: number;
  bookingCount: number;
};

export const FIRE_TOP_ACCOUNTS = 3;

export const EMPTY_FIRE_ACCOUNT_SPLIT: FireAccountSplit = {
  accounts: [],
  otherAccountCount: 0,
  otherAccountsAmount: 0,
};

/**
 * Top accounts by amount; the rest (including any at or below zero) fold
 * into one line, so the parts always add up to the whole.
 */
export function splitFireTopAccounts(
  entries: Iterable<FireAccountAmount>,
): FireAccountSplit {
  const all = [...entries].filter((entry) => entry.amount !== 0);
  const top = all
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
    .slice(0, FIRE_TOP_ACCOUNTS);
  const shown = new Set(top.map((entry) => entry.accountId));
  const rest = all.filter((entry) => !shown.has(entry.accountId));
  return {
    accounts: top,
    otherAccountCount: rest.length,
    otherAccountsAmount: rest.reduce((sum, entry) => sum + entry.amount, 0),
  };
}

/**
 * Cash per account, from the same holding rows as the cash total. An
 * account without a name in the book shows as a dash.
 */
export function summarizeFireCash(
  marks: Readonly<Record<string, { cash?: number }>>,
  names: ReadonlyMap<string, string>,
): FireAccountSplit {
  return splitFireTopAccounts(
    Object.entries(marks).map(([accountId, mark]) => ({
      accountId,
      name: names.get(accountId)?.trim() || "—",
      amount: finite(mark.cash),
    })),
  );
}

export const EMPTY_FIRE_FEE_BREAKDOWN: FireFeeBreakdown = {
  trades: 0,
  tradeCount: 0,
  bookings: 0,
  bookingCount: 0,
  accounts: [],
  otherAccountCount: 0,
  otherAccountsAmount: 0,
};

/**
 * Splits booked fees by kind and by account. Rows at or below 0 are not
 * fees and are skipped, so the parts always add up to the total.
 */
export function summarizeFireFees(rows: readonly FireFeeRow[]): {
  total: number;
  breakdown: FireFeeBreakdown;
} {
  let trades = 0;
  let tradeCount = 0;
  let bookings = 0;
  let bookingCount = 0;
  const byAccount = new Map<string, FireAccountAmount>();
  for (const row of rows) {
    const amount = finite(row.amount);
    if (!(amount > 0)) continue;
    if (row.kind === "trade") {
      trades += amount;
      tradeCount += 1;
    } else {
      bookings += amount;
      bookingCount += 1;
    }
    const account = byAccount.get(row.accountId) ?? {
      accountId: row.accountId,
      name: row.accountName?.trim() || "—",
      amount: 0,
    };
    account.amount += amount;
    byAccount.set(row.accountId, account);
  }
  return {
    total: trades + bookings,
    breakdown: {
      trades,
      tradeCount,
      bookings,
      bookingCount,
      ...splitFireTopAccounts(byAccount.values()),
    },
  };
}

/** Calendar years the fee window touches, newest first (for logbook links). */
export function fireFeeWindowYears(feesFrom: string, today: string): number[] {
  const year = (ymd: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? Number(ymd.slice(0, 4)) : null;
  const from = year(feesFrom);
  const to = year(today);
  if (from == null || to == null || to < from) return [];
  const years: number[] = [];
  for (let year = to; year >= from; year -= 1) years.push(year);
  return years;
}

/** Server payload for the FIRE tab. */
export type FireReportData = {
  baseCurrency: string;
  /** Cash + securities + Bitcoin, the Übersicht market book. */
  liquidWealth: number;
  /** Included Sachwerte net. 0 when the module is off or there are none. */
  sachwerteNet: number;
  /** A home or holding was left out of the total for a missing FX rate. */
  wealthIncomplete: boolean;
  cash: number;
  /** Securities + Bitcoin (liquid wealth without cash). */
  investedValue: number;
  spend: FireSpendSummary;
  /** Booked fees over the last 12 months, base currency. */
  fees12m: number;
  /** First day of the fee window, YYYY-MM-DD. */
  feesFrom: string;
  /** Last day of the fee window (today), YYYY-MM-DD. */
  feesTo: string;
  /** What `fees12m` is made of. */
  feeBreakdown: FireFeeBreakdown;
  /** Where `cash` sits, by account. */
  cashBreakdown: FireAccountSplit;
};

/**
 * Months of spend the cash covers. Null when there is no spend to divide by;
 * negative cash counts as zero months.
 */
export function fireReserveMonths(
  cash: number,
  avgMonthlyExpense: number | null,
): number | null {
  if (avgMonthlyExpense == null || !(avgMonthlyExpense > 0)) return null;
  return Math.max(0, finite(cash)) / avgMonthlyExpense;
}

/** Fees over invested value, in percent. Null without an invested value. */
export function fireFeeSharePct(
  fees12m: number,
  investedValue: number,
): number | null {
  if (!(investedValue > 0)) return null;
  return (Math.max(0, finite(fees12m)) / investedValue) * 100;
}

export type FireInputs = {
  /** Wealth the illustration starts from. */
  wealth: number;
  /** Yearly spend to cover. */
  annualSpend: number | null;
  /** Monthly saving the captain chose; 0 or empty means none. */
  monthlySaving: number | null;
  /** Withdrawal rate in percent, typed by the captain. */
  withdrawalRatePct: number | null;
  /** Real return in percent per year; empty means a flat pace. */
  realReturnPct: number | null;
  /** Optional horizon in years for "monthly amount needed". */
  targetYears: number | null;
};

export type FireInputIssue =
  | "spend_missing"
  | "rate_missing"
  | "rate_out_of_range"
  | "return_out_of_range"
  | "target_years_out_of_range";

export type FireResult =
  | { kind: "incomplete"; issues: FireInputIssue[] }
  | {
      kind: "ok";
      targetWealth: number;
      gap: number;
      reached: boolean;
      /**
       * Years at the chosen saving and return. 0 when reached; null when the
       * target is never reached or lies beyond {@link FIRE_MAX_YEARS}.
       */
      years: number | null;
      /** True when `years` is null because the cap was hit. */
      beyondMaxYears: boolean;
      /** Monthly saving needed to close the gap in `targetYears`; null without one. */
      monthlyNeeded: number | null;
    };

function monthlyRate(realReturnPct: number | null): number {
  const pct = finite(realReturnPct);
  if (pct === 0) return 0;
  return (1 + pct / 100) ** (1 / 12) - 1;
}

/** Months until `wealth` with `saving` per month reaches `target`. */
function monthsToTarget(
  wealth: number,
  saving: number,
  target: number,
  rate: number,
): number | null {
  if (wealth >= target) return 0;
  if (rate === 0) {
    if (!(saving > 0)) return null;
    return (target - wealth) / saving;
  }
  // W(1+i)^n + S((1+i)^n - 1)/i = T  →  (1+i)^n = (T + S/i) / (W + S/i)
  // A negative rate makes both sides negative while T is below the level the
  // saving holds wealth at (S/|i|): the ratio is then in (0, 1) and so is
  // (1+i)^n, so n still comes out positive.
  const ratio = (target + saving / rate) / (wealth + saving / rate);
  if (!(ratio > 0)) return null;
  const months = Math.log(ratio) / Math.log(1 + rate);
  return Number.isFinite(months) && months >= 0 ? months : null;
}

/** Monthly saving that reaches `target` from `wealth` in `months`. */
function savingForMonths(
  wealth: number,
  target: number,
  months: number,
  rate: number,
): number {
  if (rate === 0) return Math.max(0, (target - wealth) / months);
  const factor = (1 + rate) ** months;
  return Math.max(0, ((target - wealth * factor) * rate) / (factor - 1));
}

export function validateFireInputs(inputs: FireInputs): FireInputIssue[] {
  const issues: FireInputIssue[] = [];
  if (inputs.annualSpend == null || !(inputs.annualSpend > 0)) {
    issues.push("spend_missing");
  }
  const rate = inputs.withdrawalRatePct;
  if (rate == null) issues.push("rate_missing");
  else if (!(rate > 0) || rate > FIRE_WITHDRAWAL_RATE_MAX_PCT) {
    issues.push("rate_out_of_range");
  }
  const ret = inputs.realReturnPct;
  if (
    ret != null &&
    (!Number.isFinite(ret) ||
      ret < FIRE_RETURN_MIN_PCT ||
      ret > FIRE_RETURN_MAX_PCT)
  ) {
    issues.push("return_out_of_range");
  }
  const years = inputs.targetYears;
  if (
    years != null &&
    (!Number.isFinite(years) || years <= 0 || years > FIRE_MAX_YEARS)
  ) {
    issues.push("target_years_out_of_range");
  }
  return issues;
}

/**
 * Zielvermögen = yearly spend ÷ withdrawal rate. Gap, years at the chosen
 * saving, and (with a horizon) the monthly saving needed.
 */
export function computeFire(inputs: FireInputs): FireResult {
  const issues = validateFireInputs(inputs);
  if (issues.length > 0) return { kind: "incomplete", issues };

  const annualSpend = inputs.annualSpend as number;
  const ratePct = inputs.withdrawalRatePct as number;
  const wealth = finite(inputs.wealth);
  const saving = Math.max(0, finite(inputs.monthlySaving));
  const rate = monthlyRate(inputs.realReturnPct);

  const targetWealth = annualSpend / (ratePct / 100);
  const gap = Math.max(0, targetWealth - wealth);
  const reached = gap === 0;

  const months = monthsToTarget(wealth, saving, targetWealth, rate);
  const rawYears = months == null ? null : months / 12;
  const beyondMaxYears = rawYears != null && rawYears > FIRE_MAX_YEARS;
  const years = beyondMaxYears ? null : rawYears;

  const monthlyNeeded =
    inputs.targetYears == null
      ? null
      : reached
        ? 0
        : savingForMonths(wealth, targetWealth, inputs.targetYears * 12, rate);

  return {
    kind: "ok",
    targetWealth,
    gap,
    reached,
    years,
    beyondMaxYears,
    monthlyNeeded,
  };
}
