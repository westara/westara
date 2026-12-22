/** Client-safe: build a year forecast draft from logged actuals. */

import {
  type BudgetEntryKind,
  type BudgetFlow,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetDraftCadenceHint,
  budgetDraftCadenceTargetMonths,
  isSparseBudgetCadence,
  resolveBudgetDraftPlacementCadence,
} from "@/lib/captain/budget/budget-draft-cadence-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMonthShort,
} from "@/lib/captain/core/formatters";

export type { BudgetDraftCadenceHint } from "@/lib/captain/budget/budget-draft-cadence-shared";

export type BudgetDraftFromActualsMergeMode = "replace" | "fill_gaps";

export type BudgetDraftScopeMode = "actuals_only" | "full_year";

export type BudgetDraftExtrapolationMethod =
  | "by_entry_kind"
  | "average"
  | "last_month";

export type BudgetDraftLineSource = "actual" | "projected" | "clear";

export type BudgetDraftFromActualsOptions = {
  scopeMode: BudgetDraftScopeMode;
  extrapolationMethod: BudgetDraftExtrapolationMethod;
  mergeMode: BudgetDraftFromActualsMergeMode;
  includeExpenses: boolean;
  includeIncome: boolean;
  excludeAccountTransfers: boolean;
  /** Omit the in-progress calendar month when averaging (reduces partial-month skew). */
  excludeCurrentMonth?: boolean;
  currentYear?: number;
  currentMonth?: number;
  /**
   * Year to copy actuals from. Defaults to the target `year`.
   * Next-year drafts pass the current calendar year.
   */
  sourceYear?: number;
  /**
   * Optional cadence hints (active household contracts). Placement only —
   * never creates plan lines from a contract with no actuals.
   */
  cadenceHints?: readonly BudgetDraftCadenceHint[];
};

export type BudgetDraftFromActualsLine = {
  entryId: string | null;
  year: number;
  month: number;
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: BudgetEntryRow["recurrence"];
  planned: number;
  previousPlanned: number;
  sourceActual: number;
  source: BudgetDraftLineSource;
  basisMonthCount: number;
  notes: string;
};

export type BudgetDraftFromActualsStats = {
  actualLineCount: number;
  projectedLineCount: number;
  seededMonthCount: number;
  projectedMonthCount: number;
  categoryLineCount: number;
  sparseBasis: boolean;
  minBasisMonthCount: number;
};

export type BudgetDraftFromActualsPlan = {
  lines: BudgetDraftFromActualsLine[];
  stats: BudgetDraftFromActualsStats;
  skippedNoActualCount: number;
  skippedFillGapsCount: number;
  excludedTransferCount: number;
  skippedFlowCount: number;
  skippedOneTimeProjectionCount: number;
  clearedLineCount: number;
};

export type BudgetDraftFromActualsPersistResult = {
  created: number;
  updated: number;
  skipped: number;
  summary: string;
};

/** Short cell notes — full method detail stays in the draft preview sheet. */
export const BUDGET_DRAFT_FROM_ACTUALS_NOTES = "From actuals";
export const BUDGET_DRAFT_PROJECTED_NOTES = "Projected";

export function countBudgetActualsInYear(
  rows: BudgetEntryRow[],
  year: number,
): number {
  return rows.filter((row) => row.year === year && row.actual > 0).length;
}

export function countBudgetLoggedMonthsInYear(
  rows: BudgetEntryRow[],
  year: number,
): number {
  return new Set(
    rows
      .filter((row) => row.year === year && row.actual > 0)
      .map((row) => row.month),
  ).size;
}

export function countBudgetPlannedInYear(
  rows: BudgetEntryRow[],
  year: number,
): number {
  return rows.filter((row) => row.year === year && row.planned > 0).length;
}

export function budgetDraftYearOptions(currentYear: number): number[] {
  return [currentYear, currentYear + 1];
}

export function resolveBudgetDraftTargetYear(
  pageYear: number,
  currentYear: number,
): number {
  if (pageYear === currentYear || pageYear === currentYear + 1) return pageYear;
  return currentYear;
}

export function resolveBudgetDraftSourceYear(
  targetYear: number,
  currentYear: number,
): number {
  if (targetYear === currentYear + 1) return currentYear;
  return targetYear;
}

export function isBudgetDraftNextYear(
  targetYear: number,
  currentYear: number,
): boolean {
  return targetYear === currentYear + 1;
}

export function canOpenBudgetDraftFromActuals(
  rows: BudgetEntryRow[],
  pageYear: number,
  currentYear: number,
): boolean {
  return (
    countBudgetActualsInYear(rows, currentYear) > 0 ||
    countBudgetActualsInYear(rows, pageYear) > 0
  );
}

export const BUDGET_DRAFT_DEFAULT_OPTIONS: BudgetDraftFromActualsOptions = {
  scopeMode: "full_year",
  extrapolationMethod: "by_entry_kind",
  mergeMode: "replace",
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: true,
  excludeCurrentMonth: true,
};

function draftLineKey(
  row: Pick<BudgetEntryRow, "flow" | "category" | "entryKind" | "recurrence">,
): string {
  return `${row.flow}:${row.entryKind}:${row.recurrence ?? "once"}:${row.category}`;
}

function roundEur(value: number): number {
  return Math.round(value * 100) / 100;
}

export function resolveBudgetDraftPlanned(
  mergeMode: BudgetDraftFromActualsMergeMode,
  nextPlanned: number,
  previousPlanned: number,
): number | null {
  if (mergeMode === "fill_gaps" && previousPlanned > 0) return null;
  return roundEur(nextPlanned);
}

type ActualSample = { month: number; actual: number };

function resolveExtrapolationKind(
  entryKind: BudgetEntryKind,
  method: BudgetDraftExtrapolationMethod,
): "average" | "last_month" {
  if (method === "average") return "average";
  if (method === "last_month") return "last_month";
  if (entryKind === "fixed") return "last_month";
  if (entryKind === "variable") return "average";
  return "last_month";
}

export function computeBudgetDraftProjectedAmount(
  samples: ActualSample[],
  entryKind: BudgetEntryKind,
  method: BudgetDraftExtrapolationMethod,
  excludeMonth?: number,
): { amount: number; basisMonthCount: number } {
  const filtered = samples.filter(
    (sample) => sample.actual > 0 && sample.month !== excludeMonth,
  );
  const basis =
    filtered.length > 0 ? filtered : samples.filter((s) => s.actual > 0);

  if (basis.length === 0) {
    return { amount: 0, basisMonthCount: 0 };
  }

  const kind = resolveExtrapolationKind(entryKind, method);

  if (kind === "last_month") {
    const last = basis.reduce((best, sample) =>
      sample.month > best.month ? sample : best,
    );
    return { amount: roundEur(last.actual), basisMonthCount: basis.length };
  }

  const total = basis.reduce((sum, sample) => sum + sample.actual, 0);
  return {
    amount: roundEur(total / basis.length),
    basisMonthCount: basis.length,
  };
}

/**
 * Compact notes for forecast cells / tooltips.
 * Args kept for call-site stability; method detail is not stored on the line.
 */
export function budgetDraftLineNotes(
  source: BudgetDraftLineSource,
  _basisMonthCount?: number,
  _entryKind?: BudgetEntryKind,
  _method?: BudgetDraftExtrapolationMethod,
): string {
  if (source === "actual") return BUDGET_DRAFT_FROM_ACTUALS_NOTES;
  if (source === "projected") return BUDGET_DRAFT_PROJECTED_NOTES;
  return "";
}

export function isBudgetDraftVisibleLine(
  line: Pick<BudgetDraftFromActualsLine, "source">,
): boolean {
  return line.source !== "clear";
}

/**
 * Display-time normalize for legacy long draft notes already stored on rows.
 * Leaves free-form user notes unchanged.
 */
export function normalizeBudgetDraftNotesDisplay(
  notes: string | null | undefined,
): string | null {
  const trimmed = notes?.trim();
  if (!trimmed) return null;
  if (
    trimmed === BUDGET_DRAFT_PROJECTED_NOTES ||
    /^Projected from\b/i.test(trimmed)
  ) {
    return BUDGET_DRAFT_PROJECTED_NOTES;
  }
  if (
    trimmed === BUDGET_DRAFT_FROM_ACTUALS_NOTES ||
    /^Drafted from actuals\b/i.test(trimmed)
  ) {
    return BUDGET_DRAFT_FROM_ACTUALS_NOTES;
  }
  return trimmed;
}

type DraftLineGroup = {
  key: string;
  flow: BudgetFlow;
  category: string;
  entryKind: BudgetEntryKind;
  recurrence: BudgetEntryRow["recurrence"];
  byMonth: Map<number, BudgetEntryRow>;
  actualSamples: ActualSample[];
};

function shouldSkipRow(
  row: BudgetEntryRow,
  options: BudgetDraftFromActualsOptions,
): "flow" | "transfer" | null {
  if (row.flow === "expense" && !options.includeExpenses) return "flow";
  if (row.flow === "income" && !options.includeIncome) return "flow";
  if (
    options.excludeAccountTransfers &&
    isBudgetAccountTransferCategory(row.category)
  ) {
    return "transfer";
  }
  return null;
}

function pickRowForMonth(
  current: BudgetEntryRow | undefined,
  incoming: BudgetEntryRow,
): BudgetEntryRow {
  if (!current) return incoming;
  if (incoming.actual > current.actual) return incoming;
  if (
    incoming.actual === current.actual &&
    incoming.planned > current.planned
  ) {
    return incoming;
  }
  return current;
}

function buildDraftLineGroups(
  rows: BudgetEntryRow[],
  sourceYear: number,
  targetYear: number,
  options: BudgetDraftFromActualsOptions,
): {
  groups: DraftLineGroup[];
  skippedNoActualCount: number;
  excludedTransferCount: number;
  skippedFlowCount: number;
} {
  const groups = new Map<string, DraftLineGroup>();
  let skippedNoActualCount = 0;
  let excludedTransferCount = 0;
  let skippedFlowCount = 0;

  function ensureGroup(row: BudgetEntryRow): DraftLineGroup {
    const key = draftLineKey(row);
    const existing = groups.get(key);
    if (existing) return existing;
    const created: DraftLineGroup = {
      key,
      flow: row.flow,
      category: row.category,
      entryKind: row.entryKind,
      recurrence: row.recurrence,
      byMonth: new Map<number, BudgetEntryRow>(),
      actualSamples: [],
    };
    groups.set(key, created);
    return created;
  }

  for (const row of rows) {
    if (row.year !== sourceYear) continue;

    const skip = shouldSkipRow(row, options);
    if (skip === "flow") {
      skippedFlowCount++;
      continue;
    }
    if (skip === "transfer") {
      excludedTransferCount++;
      continue;
    }

    const group = ensureGroup(row);
    if (sourceYear === targetYear) {
      group.byMonth.set(
        row.month,
        pickRowForMonth(group.byMonth.get(row.month), row),
      );
    }
    if (row.actual > 0) {
      const existing = group.actualSamples.find((s) => s.month === row.month);
      if (existing) {
        existing.actual = Math.max(existing.actual, row.actual);
      } else {
        group.actualSamples.push({ month: row.month, actual: row.actual });
      }
    } else {
      skippedNoActualCount++;
    }
  }

  if (sourceYear !== targetYear) {
    for (const row of rows) {
      if (row.year !== targetYear) continue;
      if (shouldSkipRow(row, options)) continue;
      const group = groups.get(draftLineKey(row));
      if (!group) continue;
      group.byMonth.set(
        row.month,
        pickRowForMonth(group.byMonth.get(row.month), row),
      );
    }
  }

  return {
    groups: [...groups.values()].filter((g) => g.actualSamples.length > 0),
    skippedNoActualCount,
    excludedTransferCount,
    skippedFlowCount,
  };
}

function loggedMonthsForGroup(group: DraftLineGroup): number[] {
  return [...new Set(group.actualSamples.map((s) => s.month))].sort(
    (a, b) => a - b,
  );
}

function placementCadenceForGroup(
  group: DraftLineGroup,
  options: BudgetDraftFromActualsOptions,
) {
  return resolveBudgetDraftPlacementCadence({
    category: group.category,
    flow: group.flow,
    entryKind: group.entryKind,
    recurrence: group.recurrence,
    loggedMonths: loggedMonthsForGroup(group),
    loggedAmounts: group.actualSamples.map((sample) => sample.actual),
    extrapolationMethod: options.extrapolationMethod,
    hints: options.cadenceHints,
  });
}

export function buildBudgetDraftFromActualsPlan(
  rows: BudgetEntryRow[],
  year: number,
  options: BudgetDraftFromActualsOptions,
): BudgetDraftFromActualsPlan {
  const lines: BudgetDraftFromActualsLine[] = [];
  let skippedFillGapsCount = 0;
  let skippedOneTimeProjectionCount = 0;
  const sourceYear = options.sourceYear ?? year;

  const excludeMonth =
    options.excludeCurrentMonth &&
    options.currentYear === sourceYear &&
    options.currentMonth
      ? options.currentMonth
      : undefined;

  const {
    groups,
    skippedNoActualCount,
    excludedTransferCount,
    skippedFlowCount,
  } = buildDraftLineGroups(rows, sourceYear, year, options);

  for (const group of groups) {
    const placementRecurrence = placementCadenceForGroup(group, options);
    const projected = computeBudgetDraftProjectedAmount(
      group.actualSamples,
      isSparseBudgetCadence(placementRecurrence) ? "fixed" : group.entryKind,
      options.extrapolationMethod,
      excludeMonth,
    );

    const targets = budgetDraftCadenceTargetMonths({
      scopeMode: options.scopeMode,
      entryKind: group.entryKind,
      loggedMonths: loggedMonthsForGroup(group),
      placementRecurrence,
    });

    if (options.scopeMode === "full_year" && group.entryKind === "one_time") {
      const loggedMonths = new Set(group.actualSamples.map((s) => s.month));
      skippedOneTimeProjectionCount += 12 - loggedMonths.size;
    }

    for (const month of targets) {
      const row = group.byMonth.get(month);
      const actualSample = group.actualSamples.find((s) => s.month === month);
      const hasActual = Boolean(actualSample && actualSample.actual > 0);
      const skipPartialSourceMonth =
        sourceYear !== year &&
        excludeMonth != null &&
        month === excludeMonth &&
        hasActual;

      let source: BudgetDraftLineSource = "actual";
      let planned = 0;
      let sourceActual = 0;
      let basisMonthCount = projected.basisMonthCount;

      if (hasActual && !skipPartialSourceMonth) {
        sourceActual = actualSample?.actual ?? 0;
        planned = sourceActual;
        basisMonthCount = 1;
      } else if (
        options.scopeMode === "full_year" &&
        group.entryKind !== "one_time"
      ) {
        source = "projected";
        planned = projected.amount;
        sourceActual = 0;
      } else {
        continue;
      }

      const previousPlanned = row?.planned ?? 0;
      const resolved = resolveBudgetDraftPlanned(
        options.mergeMode,
        planned,
        previousPlanned,
      );
      if (resolved == null) {
        skippedFillGapsCount++;
        continue;
      }

      lines.push({
        entryId: row?.id ?? null,
        year,
        month,
        category: group.category,
        flow: group.flow,
        entryKind: group.entryKind,
        recurrence: group.recurrence,
        planned: resolved,
        previousPlanned,
        sourceActual,
        source,
        basisMonthCount,
        notes: budgetDraftLineNotes(
          source,
          basisMonthCount,
          group.entryKind,
          options.extrapolationMethod,
        ),
      });
    }

    if (
      options.mergeMode === "replace" &&
      options.scopeMode === "full_year" &&
      isSparseBudgetCadence(placementRecurrence)
    ) {
      const targetSet = new Set(targets);
      for (const [month, row] of group.byMonth) {
        if (targetSet.has(month)) continue;
        if (row.planned <= 0) continue;
        lines.push({
          entryId: row.id,
          year,
          month,
          category: group.category,
          flow: group.flow,
          entryKind: group.entryKind,
          recurrence: group.recurrence,
          planned: 0,
          previousPlanned: row.planned,
          sourceActual: 0,
          source: "clear",
          basisMonthCount: 0,
          notes: "",
        });
      }
    }
  }

  lines.sort((a, b) => {
    if (a.month !== b.month) return a.month - b.month;
    if (a.flow !== b.flow) return a.flow.localeCompare(b.flow);
    return a.category.localeCompare(b.category);
  });

  const actualLineCount = lines.filter((l) => l.source === "actual").length;
  const projectedLineCount = lines.filter(
    (l) => l.source === "projected",
  ).length;
  const clearedLineCount = lines.filter((l) => l.source === "clear").length;
  const seededMonths = new Set(
    lines.filter((l) => l.source === "actual").map((l) => l.month),
  );
  const projectedMonths = new Set(
    lines.filter((l) => l.source === "projected").map((l) => l.month),
  );
  const basisCounts = [
    ...new Set(
      groups.map(
        (g) =>
          computeBudgetDraftProjectedAmount(
            g.actualSamples,
            g.entryKind,
            options.extrapolationMethod,
            excludeMonth,
          ).basisMonthCount,
      ),
    ),
  ];
  const minBasisMonthCount =
    basisCounts.length > 0 ? Math.min(...basisCounts) : 0;

  return {
    lines,
    stats: {
      actualLineCount,
      projectedLineCount,
      seededMonthCount: seededMonths.size,
      projectedMonthCount: projectedMonths.size,
      categoryLineCount: groups.length,
      sparseBasis: minBasisMonthCount > 0 && minBasisMonthCount <= 1,
      minBasisMonthCount,
    },
    skippedNoActualCount,
    skippedFillGapsCount,
    excludedTransferCount,
    skippedFlowCount,
    skippedOneTimeProjectionCount,
    clearedLineCount,
  };
}

export function summarizeBudgetDraftFromActualsTotals(
  plan: BudgetDraftFromActualsPlan,
): {
  netTotal: number;
  netFromActuals: number;
  netProjected: number;
  incomePlanned: number;
  expensePlanned: number;
} {
  let netFromActuals = 0;
  let netProjected = 0;
  let incomePlanned = 0;
  let expensePlanned = 0;

  for (const line of plan.lines) {
    if (!isBudgetDraftVisibleLine(line)) continue;
    const signed = line.flow === "income" ? line.planned : -line.planned;
    if (line.source === "actual") netFromActuals += signed;
    else netProjected += signed;
    if (line.flow === "income") incomePlanned += line.planned;
    else expensePlanned += line.planned;
  }

  return {
    netTotal: roundEur(netFromActuals + netProjected),
    netFromActuals: roundEur(netFromActuals),
    netProjected: roundEur(netProjected),
    incomePlanned: roundEur(incomePlanned),
    expensePlanned: roundEur(expensePlanned),
  };
}

export function formatBudgetDraftFromActualsSummary(
  plan: BudgetDraftFromActualsPlan,
): string {
  if (plan.stats.actualLineCount === 0 && plan.stats.projectedLineCount === 0) {
    return "Nothing to draft";
  }

  const { stats } = plan;
  const parts: string[] = [];

  if (stats.actualLineCount > 0) {
    parts.push(`${stats.actualLineCount} from actuals`);
  }
  if (stats.projectedLineCount > 0) {
    parts.push(`${stats.projectedLineCount} projected`);
  }

  const monthParts: string[] = [];
  if (stats.seededMonthCount > 0) {
    monthParts.push(`${stats.seededMonthCount} logged`);
  }
  if (stats.projectedMonthCount > 0) {
    monthParts.push(`${stats.projectedMonthCount} estimated`);
  }

  const lineSummary = parts.join(" · ");
  const monthSummary =
    monthParts.length > 0 ? ` · ${monthParts.join(" + ")} months` : "";

  return `${lineSummary}${monthSummary}`;
}

export function formatBudgetDraftFromActualsMonthCoverage(
  plan: BudgetDraftFromActualsPlan,
  year: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  const months = [
    ...new Set(plan.lines.filter(isBudgetDraftVisibleLine).map((l) => l.month)),
  ].sort((a, b) => a - b);
  if (months.length === 0) return "";
  if (months.length >= 10) {
    return `${formatMonthShort(1, formatLocale)}–${formatMonthShort(12, formatLocale)} ${year}`;
  }
  return months
    .map((month) => `${formatMonthShort(month, formatLocale)} ${year}`)
    .join(", ");
}

export function budgetDraftReadySummary(
  rows: BudgetEntryRow[],
  year: number,
  options: Partial<BudgetDraftFromActualsOptions> = {},
): string | null {
  const sourceYear = options.sourceYear ?? year;
  if (countBudgetActualsInYear(rows, sourceYear) === 0) return null;
  const plan = buildBudgetDraftFromActualsPlan(rows, year, {
    ...BUDGET_DRAFT_DEFAULT_OPTIONS,
    ...options,
    sourceYear,
  });
  if (plan.stats.actualLineCount === 0 && plan.stats.projectedLineCount === 0) {
    return null;
  }
  return formatBudgetDraftFromActualsSummary(plan);
}

/** Compact label for the Budget toolbar Build plan badge. */
export function budgetDraftToolbarBadge(
  rows: BudgetEntryRow[],
  year: number,
): string | null {
  if (countBudgetActualsInYear(rows, year) === 0) return null;
  const plan = buildBudgetDraftFromActualsPlan(
    rows,
    year,
    BUDGET_DRAFT_DEFAULT_OPTIONS,
  );
  const visibleCount =
    plan.stats.actualLineCount + plan.stats.projectedLineCount;
  if (visibleCount === 0) return null;
  const { stats } = plan;
  if (stats.projectedLineCount > 0) {
    return `${visibleCount} lines`;
  }
  return `${stats.actualLineCount} ready`;
}
