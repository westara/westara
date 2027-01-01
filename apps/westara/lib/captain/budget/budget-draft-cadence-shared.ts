/** Client-safe: infer and align Build plan cadence (monthly / quarterly / yearly). */

import {
  BUDGET_RECURRENCE_INTERVAL,
  type BudgetEntryKind,
  type BudgetFlow,
  type BudgetRecurrence,
  isBudgetRecurrence,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";

/**
 * Optional cadence hint from outside budget (e.g. active household contracts).
 * Budget must not import the contracts domain; callers pass a structural row.
 */
export type BudgetDraftCadenceHint = {
  category: string;
  recurrence: BudgetRecurrence;
  flow?: BudgetFlow;
};

/** Consumption-style labels — never infer quarterly/yearly from a thin month set. */
const CADENCE_INFER_SKIP_CATEGORIES = new Set([
  "Groceries",
  "Restaurants",
  "Clothing",
  "Traveling",
  "Gifts & Events",
  "Home & Repairs",
  "Projects",
  "Savings",
  "Entertainment & Sport",
  "Health & Medical",
  "Personal Care",
  "Miscellaneous",
  "Donations",
  "Fees",
  "Transport",
]);

const SPARSE_HINT_RANK: Record<
  Extract<BudgetRecurrence, "quarterly" | "half_yearly" | "yearly">,
  number
> = {
  quarterly: 3,
  half_yearly: 2,
  yearly: 1,
};

export function isSparseBudgetCadence(
  recurrence: BudgetRecurrence | null | undefined,
): recurrence is "quarterly" | "half_yearly" | "yearly" {
  return (
    recurrence === "quarterly" ||
    recurrence === "half_yearly" ||
    recurrence === "yearly"
  );
}

export function isCadenceInferSkippedCategory(category: string): boolean {
  const normalized = normalizeBudgetCategory(category, "expense");
  return CADENCE_INFER_SKIP_CATEGORIES.has(normalized);
}

/** Months in 1–12 that share the cadence residue of `anchorMonth`. */
export function alignedCadenceMonths(
  anchorMonth: number,
  interval: number,
): number[] {
  if (interval <= 1) {
    return Array.from({ length: 12 }, (_, i) => i + 1);
  }
  const clamped = Math.min(12, Math.max(1, Math.round(anchorMonth)));
  const residue = (clamped - 1) % interval;
  const months: number[] = [];
  for (let month = 1; month <= 12; month++) {
    if ((month - 1) % interval === residue) months.push(month);
  }
  return months;
}

function medianAmount(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const left = sorted[mid - 1];
  const right = sorted[mid];
  if (sorted.length % 2 === 0 && left != null && right != null) {
    return (left + right) / 2;
  }
  return right ?? 0;
}

/** Same-bill check — loose enough for insurance, tight enough to drop mixed lumps. */
function amountsLookLikeSameBill(amounts: number[]): boolean {
  const positive = amounts.filter((amount) => amount > 0);
  if (positive.length < 2) return true;
  const median = medianAmount(positive);
  const band = Math.max(15, 0.3 * median);
  return positive.every((amount) => Math.abs(amount - median) <= band);
}

/**
 * Infer quarterly / half-yearly from logged month gaps.
 * Returns null when the pattern is monthly, too thin, or mixed.
 * Never infers yearly from a single month (groceries in January).
 */
export function inferCadenceFromLoggedMonths(
  months: number[],
  amounts: number[] = [],
): BudgetRecurrence | null {
  const unique = [...new Set(months.filter((m) => m >= 1 && m <= 12))].sort(
    (a, b) => a - b,
  );
  if (unique.length < 2 || unique.length >= 8) return null;
  if (amounts.length > 0 && !amountsLookLikeSameBill(amounts)) return null;

  const first = unique[0];
  if (first == null) return null;

  const gaps: number[] = [];
  for (let i = 1; i < unique.length; i++) {
    const prev = unique[i - 1];
    const next = unique[i];
    if (prev == null || next == null) continue;
    gaps.push(next - prev);
  }
  const firstGap = gaps[0];
  if (firstGap == null) return null;
  const equalGaps = gaps.every((gap) => gap === firstGap);

  if (equalGaps && firstGap === 6 && unique.length === 2) {
    return "half_yearly";
  }
  if (equalGaps && firstGap === 3 && unique.length >= 2 && unique.length <= 4) {
    return "quarterly";
  }

  const residue3 = (first - 1) % 3;
  const maxGap = Math.max(...gaps);
  if (
    unique.length >= 2 &&
    unique.length <= 4 &&
    unique.every((month) => (month - 1) % 3 === residue3) &&
    gaps.every((gap) => gap % 3 === 0) &&
    maxGap <= 6
  ) {
    return "quarterly";
  }

  return null;
}

function uniqueLoggedMonths(months: number[]): number[] {
  return [...new Set(months.filter((month) => month >= 1 && month <= 12))].sort(
    (a, b) => a - b,
  );
}

function consecutiveGaps(months: number[]): number[] {
  const gaps: number[] = [];
  for (let i = 1; i < months.length; i++) {
    const prev = months[i - 1];
    const next = months[i];
    if (prev == null || next == null) continue;
    gaps.push(next - prev);
  }
  return gaps;
}

/**
 * Sparse contract hints only for a thin series (one month) or months that
 * already sit on that cadence. Dense Jan–Jun actuals must not take a yearly hint.
 */
export function sparseContractHintApplies(
  loggedMonths: number[],
  hinted: BudgetRecurrence,
): boolean {
  if (!isSparseBudgetCadence(hinted)) return false;
  const unique = uniqueLoggedMonths(loggedMonths);
  if (unique.length === 1) return true;
  if (unique.length < 2 || unique.length >= 8) return false;
  if (hinted === "yearly") return false;

  const interval = BUDGET_RECURRENCE_INTERVAL[hinted];
  const first = unique[0];
  if (first == null) return false;
  const residue = (first - 1) % interval;
  if (!unique.every((month) => (month - 1) % interval === residue)) {
    return false;
  }

  const gaps = consecutiveGaps(unique);
  if (gaps.length === 0 || gaps.every((gap) => gap === 1)) return false;
  const maxGap = Math.max(...gaps);
  if (hinted === "quarterly") {
    return gaps.every((gap) => gap % 3 === 0) && maxGap <= 6;
  }
  return gaps.every((gap) => gap === 6);
}

function budgetRecurrenceFromHintCadence(
  cadence: string,
): BudgetRecurrence | null {
  if (cadence === "weekly") return "monthly";
  if (isBudgetRecurrence(cadence)) return cadence;
  return null;
}

/** Map active contract-shaped rows to draft hints — no contracts import. */
export function budgetDraftCadenceHintsFromRows(
  rows: readonly {
    category: string | null;
    status: string;
    cadence: string;
  }[],
): BudgetDraftCadenceHint[] {
  const out: BudgetDraftCadenceHint[] = [];
  for (const row of rows) {
    if (row.status !== "active") continue;
    const raw = (row.category ?? "").trim();
    if (!raw) continue;
    const recurrence = budgetRecurrenceFromHintCadence(row.cadence);
    if (!recurrence) continue;
    out.push({
      category: normalizeBudgetCategory(raw),
      recurrence,
    });
  }
  return out;
}

export function matchBudgetDraftCadenceHint(
  hints: readonly BudgetDraftCadenceHint[] | undefined,
  category: string,
  flow: BudgetFlow,
): BudgetRecurrence | null {
  if (!hints?.length) return null;
  const normalized = normalizeBudgetCategory(category, flow);
  const matches = hints.filter((hint) => {
    if (hint.flow && hint.flow !== flow) return false;
    return (
      normalizeBudgetCategory(hint.category, hint.flow ?? flow) === normalized
    );
  });
  let bestSparse: BudgetRecurrence | null = null;
  let bestRank = 0;
  for (const hint of matches) {
    if (!isSparseBudgetCadence(hint.recurrence)) continue;
    const rank = SPARSE_HINT_RANK[hint.recurrence];
    if (rank > bestRank) {
      bestRank = rank;
      bestSparse = hint.recurrence;
    }
  }
  return bestSparse ?? matches[0]?.recurrence ?? null;
}

export type BudgetDraftCadenceResolveInput = {
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
  loggedMonths: number[];
  loggedAmounts: number[];
  extrapolationMethod: "by_entry_kind" | "average" | "last_month";
  hints?: readonly BudgetDraftCadenceHint[];
};

/**
 * Cadence used only to pick target months. Does not reclassify rollup rows.
 * Classified fixed+quarterly/yearly wins; then month-gap inference; then hints.
 */
export function resolveBudgetDraftPlacementCadence(
  input: BudgetDraftCadenceResolveInput,
): BudgetRecurrence | null {
  if (input.entryKind === "one_time") return null;

  if (input.entryKind === "fixed" && isSparseBudgetCadence(input.recurrence)) {
    return input.recurrence;
  }

  const inferred =
    input.extrapolationMethod === "by_entry_kind" &&
    !isCadenceInferSkippedCategory(input.category)
      ? inferCadenceFromLoggedMonths(input.loggedMonths, input.loggedAmounts)
      : null;
  if (inferred) return inferred;

  if (input.extrapolationMethod !== "by_entry_kind") return null;

  const hinted = matchBudgetDraftCadenceHint(
    input.hints,
    input.category,
    input.flow,
  );
  if (
    isSparseBudgetCadence(hinted) &&
    sparseContractHintApplies(input.loggedMonths, hinted)
  ) {
    return hinted;
  }

  return null;
}

export function budgetDraftCadenceTargetMonths(args: {
  scopeMode: "actuals_only" | "full_year";
  entryKind: BudgetEntryKind;
  loggedMonths: number[];
  placementRecurrence: BudgetRecurrence | null;
}): number[] {
  const logged = [...new Set(args.loggedMonths)].sort((a, b) => a - b);
  if (args.scopeMode === "actuals_only" || args.entryKind === "one_time") {
    return logged;
  }
  if (isSparseBudgetCadence(args.placementRecurrence)) {
    const last = logged[logged.length - 1];
    const interval = BUDGET_RECURRENCE_INTERVAL[args.placementRecurrence];
    const aligned = last != null ? alignedCadenceMonths(last, interval) : [];
    return [...new Set([...logged, ...aligned])].sort((a, b) => a - b);
  }
  return Array.from({ length: 12 }, (_, i) => i + 1);
}
