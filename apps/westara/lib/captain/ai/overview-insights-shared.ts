/**
 * Übersicht "Neu für dich" fact engine (P3). Pure and client-safe.
 *
 * Numbers are computed here from the data the page already loaded for the
 * current person filter. A model (if used at all, see
 * `overview-insights-phrasing.ts`) only turns these finished numbers into a
 * sentence. Facts only, never advice. At most three facts, fixed order.
 */

import { isArt9ExcludedCategory } from "@/lib/captain/ai/art9-exclusions-shared";
import { previousBudgetPeriod } from "@/lib/captain/bridge/bridge-monthly-recap-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryMessageKey } from "@/lib/captain/budget/budget-category-slugs";
import { budgetSpendHref } from "@/lib/captain/budget/budget-period-shared";
import {
  type BudgetEntryRow,
  buildCategoryBreakdown,
} from "@/lib/captain/budget/budget-shared";
import {
  monthlyCommittedFromLastSeen,
  yearlyPaymentFromLastSeen,
} from "@/lib/captain/contracts/contracts-committed-shared";
import {
  CONTRACT_NAV_HREF,
  type ContractCadence,
  type ContractStatus,
  contractCountsTowardCommitted,
  isSubscriptionBudgetCategory,
} from "@/lib/captain/contracts/contracts-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import {
  serializeHouseholdPersonFilter,
  withHouseholdPersonQuery,
} from "@/lib/household/ledger-scope-shared";

/**
 * Catalogue. Display order is `OVERVIEW_FACT_SLOTS`, not this list:
 * each slot keeps the first kind that qualifies, then the next slot,
 * and the card stops at `OVERVIEW_FACTS_MAX`.
 */
export const OVERVIEW_FACT_KINDS = [
  "week_spend_composition",
  "category_pace_soft_cap",
  "category_over_plan",
  "contracts_due_cluster",
  "subscriptions_yearly",
  "price_move_30d",
] as const;
export type OverviewFactKind = (typeof OVERVIEW_FACT_KINDS)[number];

/**
 * Fixed order, one fact per slot, at most three.
 * 1. This rolling week vs the week before (largest category euro changes).
 * 2. This week's category vs its envelope, else last closed month vs plan.
 * 3. Active contracts due soon, else Subscriptions category per year.
 * 4. Largest 30-day price swing in euros, when a slot above is empty.
 */
export const OVERVIEW_FACT_SLOTS: readonly (readonly OverviewFactKind[])[] = [
  ["week_spend_composition"],
  ["category_pace_soft_cap", "category_over_plan"],
  ["contracts_due_cluster", "subscriptions_yearly"],
  ["price_move_30d"],
];

export const OVERVIEW_FACT_ANCHORS = [
  "cashflow",
  "contracts",
  "allocation",
] as const;
export type OverviewFactAnchor = (typeof OVERVIEW_FACT_ANCHORS)[number];

export const OVERVIEW_FACT_ANCHOR_BY_KIND: Record<
  OverviewFactKind,
  OverviewFactAnchor
> = {
  week_spend_composition: "cashflow",
  category_pace_soft_cap: "cashflow",
  category_over_plan: "cashflow",
  contracts_due_cluster: "contracts",
  subscriptions_yearly: "contracts",
  price_move_30d: "allocation",
};

export const OVERVIEW_FACTS_MAX = 3;

/** category_over_plan: at least this much over plan, in base currency. */
export const CATEGORY_OVER_PLAN_MIN_AMOUNT = 50;
/** category_over_plan: and at least this share over plan. */
export const CATEGORY_OVER_PLAN_MIN_RATIO = 0.02;
/** subscriptions_yearly: ignore tiny annual totals. */
export const SUBSCRIPTIONS_YEARLY_MIN_AMOUNT = 50;
/**
 * price_move_30d: ignore a price swing smaller than this, in base currency.
 * The 30-day column is a percent; this floor is the euro figure that column
 * does not print.
 */
export const PRICE_MOVE_30D_MIN_AMOUNT = 100;
/** The largest swing must be at least this multiple of the next named swing. */
export const PRICE_MOVE_30D_DOMINANCE = 2;
/** Rolling week length for composition and the soft-cap pace. */
export const OVERVIEW_SPEND_WINDOW_DAYS = 7;
/** week_spend_composition: ignore a move smaller than this, in base currency. */
export const WEEK_SPEND_COMPOSITION_MIN_DELTA = 50;
/** contracts_due_cluster: next debit on or before today + this many days. */
export const OVERVIEW_CONTRACTS_DUE_DAYS = 14;

/**
 * Expense categories that are moves of money, not spending; never a fact.
 * Art. 9 categories are excluded separately.
 */
export const OVERVIEW_NON_SPEND_CATEGORIES: readonly string[] = [
  "Account transfer",
  "Savings",
];

export type OverviewFact = {
  /** Stable hash of kind + period + rounded value(s) + scopeKey. */
  id: string;
  kind: OverviewFactKind;
  /** "me" | "all" | `person:${uuid}` */
  scopeKey: string;
  /** Raw numbers, never strings from the model. */
  values: Record<string, number>;
  /**
   * Built-in category key (`budget.categories.<key>`) or, for a custom
   * category that passed the Art. 9 filter, its label. `positionName` is the
   * allocation fact's display name. Custom labels and position names are
   * template-only and never sent to the model.
   */
  labels: {
    categoryKey?: string;
    customCategory?: string;
    /** Second category, when two euro changes are both large enough to name. */
    categoryKey2?: string;
    customCategory2?: string;
    positionName?: string;
  };
  period?: { year: number; month: number };
  /** Keeps ?person= of the current view. */
  href: string;
  anchor: OverviewFactAnchor;
};

export type OverviewContractInput = {
  kind: string | null;
  /** Budget category. Subscriptions is what the yearly subscription fact counts. */
  category: string | null;
  status: ContractStatus;
  cadence: ContractCadence;
  lastSeenBase: number | null;
  monthlyEquivalentBase?: number | null;
  userId?: string;
  /**
   * Next debit on or after the load's today (`YYYY-MM-DD`), from
   * `contractNextDebitIso`. No title, payee, or provider.
   */
  nextDueIso?: string | null;
};

/** One operating booking already counted toward actuals. No payee. */
export type OverviewSpendBooking = {
  date: string;
  /** Positive expense amount in the book currency. */
  amount: number;
  category: string;
  userId?: string;
};

export type OverviewHoldingInput = {
  kind: "holding" | "cash" | "btc" | "xbt" | "other";
  value: number;
  otherCount?: number;
  /** Legend name. Template only — never sent to the model. */
  name?: string | null;
  /** Ticker, used when `name` is empty. */
  symbol?: string | null;
  /**
   * 30-day price change in percent, the same figure as the Allokation column.
   * Null for cash, Other, a gappy tape, or missing FX.
   */
  change30dPct?: number | null;
  /** Position deep link from the allocation row. Person scope is added later. */
  href?: string | null;
};

export type OverviewFactsInput = {
  personFilter: HouseholdPersonFilter;
  /** Current calendar period in the profile timezone. */
  today: { year: number; month: number };
  /** `YYYY-MM-DD` in the profile timezone. New week/due facts skip without it. */
  todayIso?: string | null;
  /**
   * Expense bookings the morning load already fetched. The engine keeps the
   * rolling two weeks. No payee, note, or account name.
   */
  spendBookings?: readonly OverviewSpendBooking[];
  /** Anchors that render on this page, in DOM order. */
  availableAnchors: readonly OverviewFactAnchor[];
  budgetRows: readonly BudgetEntryRow[];
  /**
   * Book owners in the current view. Rows carrying another `userId` are
   * ignored (defence in depth; the loaders already scope by person filter).
   */
  scopeUserIds?: readonly string[];
  contractsEnabled: boolean;
  contracts: readonly OverviewContractInput[];
  /**
   * The rows the Allokation card shows (Positionen data, same scope). Cash
   * and Other never become the price-swing fact. `change30dPct` is the
   * card's 30-day price column.
   */
  holdings: readonly OverviewHoldingInput[];
};

export function overviewScopeKey(filter: HouseholdPersonFilter): string {
  if (filter.kind === "me") return "me";
  if (filter.kind === "person") return `person:${filter.userId}`;
  return "all";
}

function personParam(filter: HouseholdPersonFilter): string | null {
  return filter.kind === "all" ? null : serializeHouseholdPersonFilter(filter);
}

/** FNV-1a, 32-bit, hex — an identity hash, not a secret. */
export function overviewFactHash(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function addIsoDays(iso: string, days: number): string | null {
  const match = ISO_DAY.exec(iso);
  if (!match) return null;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoYearMonth(iso: string): { year: number; month: number } | null {
  const match = ISO_DAY.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

/**
 * Expense rows for habit tips: drop Art. 9, transfers, and savings.
 * Caller already omitted split identities and import twins.
 */
export function toOverviewSpendBookings(
  rows: readonly {
    date: string;
    amount: number;
    flow: string;
    category: string;
    userId?: string;
  }[],
  todayIso: string,
): OverviewSpendBooking[] {
  const start = addIsoDays(todayIso, -(OVERVIEW_SPEND_WINDOW_DAYS * 2 - 1));
  if (!start) return [];
  const out: OverviewSpendBooking[] = [];
  for (const row of rows) {
    if (row.flow !== "expense") continue;
    const date = row.date.slice(0, 10);
    if (date < start || date > todayIso) continue;
    const amount = Math.abs(row.amount);
    if (!Number.isFinite(amount) || !(amount > 0)) continue;
    const category = row.category.trim();
    if (!category) continue;
    out.push({
      date,
      amount,
      category,
      ...(row.userId ? { userId: row.userId } : {}),
    });
  }
  return out;
}

function operatingBookings(
  input: OverviewFactsInput,
  fromIso: string,
  toIso: string,
): OverviewSpendBooking[] {
  const out: OverviewSpendBooking[] = [];
  for (const row of input.spendBookings ?? []) {
    if (!inScope(row.userId, input.scopeUserIds)) continue;
    if (row.date < fromIso || row.date > toIso) continue;
    if (!Number.isFinite(row.amount) || !(row.amount > 0)) continue;
    if (isArt9ExcludedCategory(row.category)) continue;
    if (excludesFromBudgetTotals({ category: row.category })) continue;
    if (OVERVIEW_NON_SPEND_CATEGORIES.includes(row.category)) continue;
    out.push(row);
  }
  return out;
}

function sumAmounts(rows: readonly OverviewSpendBooking[]): number {
  let total = 0;
  for (const row of rows) total += row.amount;
  return total;
}

function totalsByCategory(
  rows: readonly OverviewSpendBooking[],
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.amount);
  }
  return totals;
}

/** Signed euro change, current week minus the week before. Largest first. */
function categorySpendMoves(
  current: readonly OverviewSpendBooking[],
  prior: readonly OverviewSpendBooking[],
): { category: string; delta: number }[] {
  const now = totalsByCategory(current);
  const before = totalsByCategory(prior);
  const categories = new Set([...now.keys(), ...before.keys()]);
  const moves: { category: string; delta: number }[] = [];
  for (const category of categories) {
    const delta = round2(
      (now.get(category) ?? 0) - (before.get(category) ?? 0),
    );
    if (delta === 0) continue;
    moves.push({ category, delta });
  }
  moves.sort(
    (a, b) =>
      Math.abs(b.delta) - Math.abs(a.delta) ||
      a.category.localeCompare(b.category),
  );
  return moves;
}

function categoryFactLabels(category: string): {
  categoryKey?: string;
  customCategory?: string;
} {
  const categoryKey = budgetCategoryMessageKey(category);
  return categoryKey ? { categoryKey } : { customCategory: category.trim() };
}

export function buildOverviewFactId(input: {
  kind: OverviewFactKind;
  scopeKey: string;
  period?: { year: number; month: number } | null;
  values: Record<string, number>;
  label?: string | null;
  /**
   * Hashed instead of `values` when set. A ticking amount keeps the same id;
   * the sentence still reads `values`.
   */
  identity?: string | null;
}): string {
  const period = input.period
    ? `${input.period.year}-${String(input.period.month).padStart(2, "0")}`
    : "-";
  const values =
    input.identity != null
      ? input.identity
      : Object.keys(input.values)
          .sort()
          .map((key) => `${key}=${input.values[key]}`)
          .join(",");
  const raw = [
    input.kind,
    input.scopeKey,
    period,
    input.label ?? "",
    values,
  ].join("|");
  return `${input.kind.slice(0, 3)}-${overviewFactHash(raw)}`;
}

function inScope(
  userId: string | undefined,
  scopeUserIds: readonly string[] | undefined,
): boolean {
  if (!scopeUserIds || userId == null) return true;
  return scopeUserIds.includes(userId);
}

function categoryOverPlanFact(
  input: OverviewFactsInput,
  scopeKey: string,
): OverviewFact | null {
  const period = previousBudgetPeriod(input.today.year, input.today.month);
  const monthRows = input.budgetRows.filter(
    (row) =>
      row.year === period.year &&
      row.month === period.month &&
      inScope(row.userId, input.scopeUserIds),
  );
  if (monthRows.length === 0) return null;

  // All keeps two people's Groceries as separate lines: sum per category.
  const byCategory = new Map<string, { planned: number; actual: number }>();
  for (const row of buildCategoryBreakdown(monthRows)) {
    if (row.flow !== "expense") continue;
    const current = byCategory.get(row.category) ?? { planned: 0, actual: 0 };
    current.planned += row.planned;
    current.actual += row.actual;
    byCategory.set(row.category, current);
  }

  let best: { category: string; over: number } | null = null;
  for (const [category, totals] of byCategory) {
    if (isArt9ExcludedCategory(category)) continue;
    if (OVERVIEW_NON_SPEND_CATEGORIES.includes(category)) continue;
    if (!(totals.planned > 0)) continue;
    const over = round2(totals.actual - totals.planned);
    if (over < CATEGORY_OVER_PLAN_MIN_AMOUNT) continue;
    if (over / totals.planned < CATEGORY_OVER_PLAN_MIN_RATIO) continue;
    if (
      best == null ||
      over > best.over ||
      (over === best.over && category.localeCompare(best.category) < 0)
    ) {
      best = { category, over };
    }
  }
  if (!best) return null;

  const categoryKey = budgetCategoryMessageKey(best.category);
  const values = { amount: best.over };
  return {
    id: buildOverviewFactId({
      kind: "category_over_plan",
      scopeKey,
      period,
      values,
      label: best.category,
    }),
    kind: "category_over_plan",
    scopeKey,
    values,
    labels: categoryKey
      ? { categoryKey }
      : { customCategory: best.category.trim() },
    period,
    href: budgetSpendHref(
      period.year,
      period.month,
      best.category,
      "expense",
      personParam(input.personFilter),
    ),
    anchor: "cashflow",
  };
}

/**
 * Rolling 7 days vs the 7 days before. The percent is the operating-spend
 * delta. The named amounts are category totals, current week minus the week
 * before — a booking count does not explain the percent. At most two
 * categories, each at least €50, largest euro change first. No merchant name.
 * Skip an empty current week, a missing prior baseline, a move under €50,
 * an unchanged set, or a move no single category can account for.
 */
function weekSpendCompositionFact(
  input: OverviewFactsInput,
  scopeKey: string,
): OverviewFact | null {
  const todayIso = input.todayIso ?? "";
  const period = isoYearMonth(todayIso);
  if (!period) return null;
  const currentStart = addIsoDays(todayIso, -(OVERVIEW_SPEND_WINDOW_DAYS - 1));
  const priorEnd = addIsoDays(todayIso, -OVERVIEW_SPEND_WINDOW_DAYS);
  const priorStart = addIsoDays(
    todayIso,
    -(OVERVIEW_SPEND_WINDOW_DAYS * 2 - 1),
  );
  if (!currentStart || !priorEnd || !priorStart) return null;
  const current = operatingBookings(input, currentStart, todayIso);
  const prior = operatingBookings(input, priorStart, priorEnd);
  const currentTotal = sumAmounts(current);
  const priorTotal = sumAmounts(prior);
  if (!(currentTotal > 0) || !(priorTotal > 0)) return null;
  const delta = currentTotal - priorTotal;
  if (Math.abs(delta) < WEEK_SPEND_COMPOSITION_MIN_DELTA) return null;
  const pct = round1((delta / priorTotal) * 100);
  if (pct === 0) return null;
  const named = categorySpendMoves(current, prior).filter(
    (move) => Math.abs(move.delta) >= WEEK_SPEND_COMPOSITION_MIN_DELTA,
  );
  const primary = named[0];
  const secondary = named[1];
  if (!primary) return null;
  const first = categoryFactLabels(primary.category);
  const second = secondary ? categoryFactLabels(secondary.category) : null;
  const values = {
    pct,
    move: primary.delta,
    ...(secondary ? { move2: secondary.delta } : {}),
  };
  return {
    id: buildOverviewFactId({
      kind: "week_spend_composition",
      scopeKey,
      values,
      label: secondary
        ? `${primary.category}|${secondary.category}`
        : primary.category,
    }),
    kind: "week_spend_composition",
    scopeKey,
    values,
    labels: {
      ...first,
      ...(second?.categoryKey ? { categoryKey2: second.categoryKey } : {}),
      ...(second?.customCategory
        ? { customCategory2: second.customCategory }
        : {}),
    },
    href: budgetSpendHref(
      period.year,
      period.month,
      primary.category,
      "expense",
      personParam(input.personFilter),
    ),
    anchor: "cashflow",
  };
}

/**
 * Built-in category vs its month envelope, pro-rated to the rolling 7 days.
 * "Over plan" only. Art. 9 and custom labels never qualify.
 */
function categoryPaceSoftCapFact(
  input: OverviewFactsInput,
  scopeKey: string,
): OverviewFact | null {
  const todayIso = input.todayIso ?? "";
  const period = isoYearMonth(todayIso);
  if (!period) return null;
  const currentStart = addIsoDays(todayIso, -(OVERVIEW_SPEND_WINDOW_DAYS - 1));
  if (!currentStart) return null;
  const monthDays = daysInMonth(period.year, period.month);
  if (monthDays < 1) return null;

  const spentByCategory = new Map<string, number>();
  for (const row of operatingBookings(input, currentStart, todayIso)) {
    spentByCategory.set(
      row.category,
      (spentByCategory.get(row.category) ?? 0) + row.amount,
    );
  }

  const plannedByCategory = new Map<string, number>();
  for (const row of input.budgetRows) {
    if (row.year !== period.year || row.month !== period.month) continue;
    if (row.flow !== "expense") continue;
    if (!inScope(row.userId, input.scopeUserIds)) continue;
    if (!(row.planned > 0)) continue;
    plannedByCategory.set(
      row.category,
      (plannedByCategory.get(row.category) ?? 0) + row.planned,
    );
  }

  let best: { category: string; over: number } | null = null;
  for (const [category, planned] of plannedByCategory) {
    if (isArt9ExcludedCategory(category)) continue;
    if (OVERVIEW_NON_SPEND_CATEGORIES.includes(category)) continue;
    if (excludesFromBudgetTotals({ category })) continue;
    const categoryKey = budgetCategoryMessageKey(category);
    if (!categoryKey) continue;
    const envelope = (planned * OVERVIEW_SPEND_WINDOW_DAYS) / monthDays;
    if (!(envelope > 0)) continue;
    const over = round2((spentByCategory.get(category) ?? 0) - envelope);
    if (over < CATEGORY_OVER_PLAN_MIN_AMOUNT) continue;
    if (over / envelope < CATEGORY_OVER_PLAN_MIN_RATIO) continue;
    if (
      best == null ||
      over > best.over ||
      (over === best.over && category.localeCompare(best.category) < 0)
    ) {
      best = { category, over };
    }
  }
  if (!best) return null;
  const categoryKey = budgetCategoryMessageKey(best.category);
  if (!categoryKey) return null;
  const values = { amount: best.over };
  return {
    id: buildOverviewFactId({
      kind: "category_pace_soft_cap",
      scopeKey,
      period,
      values,
      label: best.category,
    }),
    kind: "category_pace_soft_cap",
    scopeKey,
    values,
    labels: { categoryKey },
    period,
    href: budgetSpendHref(
      period.year,
      period.month,
      best.category,
      "expense",
      personParam(input.personFilter),
    ),
    anchor: "cashflow",
  };
}

function subscriptionsYearlyFact(
  input: OverviewFactsInput,
  scopeKey: string,
): OverviewFact | null {
  if (!input.contractsEnabled) return null;
  let yearly = 0;
  let count = 0;
  for (const contract of input.contracts) {
    if (!inScope(contract.userId, input.scopeUserIds)) continue;
    if (!isSubscriptionBudgetCategory(contract.category)) continue;
    if (!contractCountsTowardCommitted(contract.status)) continue;
    const amount = yearlyPaymentFromLastSeen(contract);
    if (amount == null || !(amount > 0)) continue;
    yearly += amount;
    count += 1;
  }
  if (count === 0) return null;
  if (yearly < SUBSCRIPTIONS_YEARLY_MIN_AMOUNT) return null;
  const values = { amount: round2(yearly) };
  return {
    id: buildOverviewFactId({ kind: "subscriptions_yearly", scopeKey, values }),
    kind: "subscriptions_yearly",
    scopeKey,
    values,
    labels: {},
    href: withHouseholdPersonQuery(
      CONTRACT_NAV_HREF,
      personParam(input.personFilter),
    ),
    anchor: "contracts",
  };
}

/**
 * Active €/month (every committed kind) plus how many of those have a next
 * debit inside the window. Insurance, loans, and a pension stored as one of
 * those kinds stay in the total — the sentence is the amount and the count,
 * not an audit and not a cancel link. There is no pension contract kind.
 * Skip when nothing is active or nothing is due.
 */
function contractsDueClusterFact(
  input: OverviewFactsInput,
  scopeKey: string,
): OverviewFact | null {
  if (!input.contractsEnabled) return null;
  const todayIso = input.todayIso ?? "";
  if (!isoYearMonth(todayIso)) return null;
  const horizon = addIsoDays(todayIso, OVERVIEW_CONTRACTS_DUE_DAYS);
  if (!horizon) return null;
  let monthly = 0;
  let due = 0;
  for (const contract of input.contracts) {
    if (!inScope(contract.userId, input.scopeUserIds)) continue;
    const amount = monthlyCommittedFromLastSeen(contract);
    if (amount == null || !(amount > 0)) continue;
    monthly += amount;
    const next = contract.nextDueIso?.slice(0, 10) ?? "";
    if (next >= todayIso && next <= horizon) due += 1;
  }
  monthly = round2(monthly);
  if (!(monthly > 0) || due < 1) return null;
  const values = {
    amount: monthly,
    due,
    days: OVERVIEW_CONTRACTS_DUE_DAYS,
  };
  return {
    id: buildOverviewFactId({
      kind: "contracts_due_cluster",
      scopeKey,
      values,
    }),
    kind: "contracts_due_cluster",
    scopeKey,
    values,
    labels: {},
    href: withHouseholdPersonQuery(
      CONTRACT_NAV_HREF,
      personParam(input.personFilter),
    ),
    anchor: "contracts",
  };
}

export const OVERVIEW_HOLDINGS_HREF = "/fleet";

/**
 * Euro price swing of today's holding over the 30-day price change.
 * `value` is the current market value, so the move is `value * r / (1 + r)`,
 * not `value * r`. Buys and sells do not enter, matching the 30-day column.
 * Null when the tape is missing, flat, or the earlier price is not positive.
 */
export function allocationPriceSwingEur(
  value: number,
  change30dPct: number,
): number | null {
  if (!Number.isFinite(value) || !(value > 0)) return null;
  if (!Number.isFinite(change30dPct) || change30dPct === 0) return null;
  const ratio = change30dPct / 100;
  const denom = 1 + ratio;
  if (!(denom > 0)) return null;
  return round2((value * ratio) / denom);
}

/** ISO week of a civil date, used so a ticking euro amount keeps one fact id. */
function isoWeekKey(iso: string): string | null {
  const match = ISO_DAY.exec(iso);
  if (!match) return null;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  const weekday = date.getUTCDay() || 7;
  // Thursday decides the ISO year and week.
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const isoYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(
    ((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

/**
 * One named row whose 30-day price swing, in euros, is at least twice the
 * next named swing and at least {@link PRICE_MOVE_30D_MIN_AMOUNT}. The
 * percent is already on the card; the euro figure is not. Cash, Other, and
 * a row with no tape stay out. The id keeps the ISO week, the name, and the
 * sign, so the amount can tick without a new card item.
 */
function priceMove30dFact(
  input: OverviewFactsInput,
  scopeKey: string,
): OverviewFact | null {
  const week = isoWeekKey(input.todayIso ?? "");
  if (!week) return null;
  const swings: { amount: number; name: string; href: string | null }[] = [];
  for (const row of input.holdings) {
    if (row.kind === "cash" || row.kind === "other") continue;
    if (row.change30dPct == null) continue;
    const amount = allocationPriceSwingEur(row.value, row.change30dPct);
    if (amount == null || amount === 0) continue;
    const name = row.name?.trim() || row.symbol?.trim() || "";
    if (!name) continue;
    swings.push({
      amount,
      name,
      href: row.href?.trim() || null,
    });
  }
  swings.sort(
    (a, b) =>
      Math.abs(b.amount) - Math.abs(a.amount) || a.name.localeCompare(b.name),
  );
  const top = swings[0];
  const next = swings[1];
  if (!top || !next) return null;
  if (Math.abs(top.amount) < PRICE_MOVE_30D_MIN_AMOUNT) return null;
  if (Math.abs(top.amount) < PRICE_MOVE_30D_DOMINANCE * Math.abs(next.amount)) {
    return null;
  }
  const values = { amount: top.amount };
  return {
    id: buildOverviewFactId({
      kind: "price_move_30d",
      scopeKey,
      values,
      label: top.name,
      identity: `${week}|${top.amount > 0 ? "up" : "down"}`,
    }),
    kind: "price_move_30d",
    scopeKey,
    values,
    labels: { positionName: top.name },
    href: withHouseholdPersonQuery(
      top.href || OVERVIEW_HOLDINGS_HREF,
      personParam(input.personFilter),
    ),
    anchor: "allocation",
  };
}

/** At most three facts, one per slot, only for anchors on this page. */
export function buildOverviewFacts(input: OverviewFactsInput): OverviewFact[] {
  const scopeKey = overviewScopeKey(input.personFilter);
  const available = new Set(input.availableAnchors);
  const facts: OverviewFact[] = [];
  const builders: Record<
    OverviewFactKind,
    (i: OverviewFactsInput, s: string) => OverviewFact | null
  > = {
    week_spend_composition: weekSpendCompositionFact,
    category_pace_soft_cap: categoryPaceSoftCapFact,
    category_over_plan: categoryOverPlanFact,
    contracts_due_cluster: contractsDueClusterFact,
    subscriptions_yearly: subscriptionsYearlyFact,
    price_move_30d: priceMove30dFact,
  };
  for (const slot of OVERVIEW_FACT_SLOTS) {
    if (facts.length >= OVERVIEW_FACTS_MAX) break;
    for (const kind of slot) {
      if (!available.has(OVERVIEW_FACT_ANCHOR_BY_KIND[kind])) continue;
      const fact = builders[kind](input, scopeKey);
      if (!fact) continue;
      facts.push(fact);
      break;
    }
  }
  return facts;
}
