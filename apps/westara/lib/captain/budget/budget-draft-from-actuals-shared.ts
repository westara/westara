/** Client-safe: build a year forecast draft from logged actuals. */

import {
  type BudgetEntryKind,
  type BudgetFlow,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetDraftBasis,
  budgetDraftBasis,
  budgetDraftCalendarYearBasis,
} from "@/lib/captain/budget/budget-draft-basis-shared";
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
   * Without `currentYear` and `currentMonth`: the calendar year to read.
   * With them the draft reads the last twelve complete months.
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

export function isBudgetDraftNextYear(
  targetYear: number,
  currentYear: number,
): boolean {
  return targetYear === currentYear + 1;
}

export function canOpenBudgetDraftFromActuals(
  rows: BudgetEntryRow[],
  pageYear: number,
  now: { year: number; month: number },
): boolean {
  return (
    countBudgetActualsInYear(rows, now.year) > 0 ||
    countBudgetActualsInYear(rows, pageYear) > 0 ||
    budgetDraftBasis(rows, now).coveredCount > 0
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

/** `year` orders samples from two calendar years. */
type ActualSample = { year?: number; month: number; actual: number };

const isNewerSample = (a: ActualSample, b: ActualSample) =>
  (a.year ?? 0) === (b.year ?? 0)
    ? a.month > b.month
    : (a.year ?? 0) > (b.year ?? 0);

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
  /**
   * Months an average is taken over. A holiday paid once in a full year is a
   * twelfth each month, not the whole trip every month.
   */
  coveredMonthCount = 0,
): { amount: number; basisMonthCount: number } {
  const basis = samples.filter((sample) => sample.actual > 0);

  if (basis.length === 0) {
    return { amount: 0, basisMonthCount: 0 };
  }

  const kind = resolveExtrapolationKind(entryKind, method);

  if (kind === "last_month") {
    const last = basis.reduce((best, sample) =>
      isNewerSample(sample, best) ? sample : best,
    );
    return { amount: roundEur(last.actual), basisMonthCount: basis.length };
  }

  const total = basis.reduce((sum, sample) => sum + sample.actual, 0);
  const monthCount = Math.max(basis.length, coveredMonthCount);
  return {
    amount: roundEur(total / monthCount),
    basisMonthCount: monthCount,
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
  /** Rows of the target year, for ids and earlier plans. */
  byMonth: Map<number, BudgetEntryRow>;
  /** What the basis months hold, one sample per calendar month. */
  basis: Map<number, ActualSample>;
  /** What the target year itself already holds. */
  own: Map<number, ActualSample>;
  /** The running month. Only used while there is nothing else. */
  partial: ActualSample | null;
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

type DraftSource = {
  basis: BudgetDraftBasis;
  /** The target year has bookings of its own to keep. */
  keepsOwnMonths: boolean;
  /** Year whose one-off costs may enter the plan. */
  oneTimeYear: number;
  /** The running month when the basis leaves it out. */
  partial: { year: number; month: number } | null;
};

function resolveDraftSource(
  rows: BudgetEntryRow[],
  year: number,
  options: BudgetDraftFromActualsOptions,
): DraftSource {
  const { currentYear, currentMonth } = options;
  if (
    currentYear &&
    currentMonth &&
    (year === currentYear || year === currentYear + 1)
  ) {
    const now = { year: currentYear, month: currentMonth };
    return {
      basis: budgetDraftBasis(rows, now, !options.excludeCurrentMonth),
      keepsOwnMonths: year === currentYear,
      oneTimeYear: currentYear,
      partial: options.excludeCurrentMonth ? now : null,
    };
  }
  const sourceYear = options.sourceYear ?? year;
  return {
    basis: budgetDraftCalendarYearBasis(rows, sourceYear),
    keepsOwnMonths: sourceYear === year,
    oneTimeYear: sourceYear,
    partial: null,
  };
}

/** Same line in one month twice: the larger amount counts, as in the table. */
function addSample(
  samples: Map<number, ActualSample>,
  row: Pick<BudgetEntryRow, "year" | "month" | "actual">,
) {
  const known = samples.get(row.month);
  if (known && known.actual >= row.actual) return;
  samples.set(row.month, {
    year: row.year,
    month: row.month,
    actual: row.actual,
  });
}

function buildDraftLineGroups(
  rows: BudgetEntryRow[],
  targetYear: number,
  source: DraftSource,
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
  const basisYearOf = new Map(
    source.basis.months.map((entry) => [entry.month, entry.year]),
  );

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
      byMonth: new Map(),
      basis: new Map(),
      own: new Map(),
      partial: null,
    };
    groups.set(key, created);
    return created;
  }

  /**
   * A category that changed its label since last year (variable to fixed) is
   * still one line. Quarterly and yearly bills stay lines of their own.
   */
  function groupForOlderRow(row: BudgetEntryRow): DraftLineGroup {
    if (groups.has(draftLineKey(row)) || isSparseBudgetCadence(row.recurrence))
      return ensureGroup(row);
    const relabelled = [...groups.values()].find(
      (group) =>
        group.flow === row.flow &&
        group.category === row.category &&
        group.entryKind !== "one_time" &&
        !isSparseBudgetCadence(group.recurrence) &&
        (group.own.size > 0 || group.basis.size > 0 || group.partial),
    );
    return relabelled ?? ensureGroup(row);
  }

  // Newest year first, so older rows find the label in use today.
  const newestFirst = [...rows].sort((a, b) => b.year - a.year);
  for (const row of newestFirst) {
    const inBasis = basisYearOf.get(row.month) === row.year;
    const isOwn = source.keepsOwnMonths && row.year === targetYear;
    const isPartial =
      source.partial?.year === row.year && source.partial.month === row.month;
    if (!inBasis && !isOwn && !isPartial) continue;

    const skip = shouldSkipRow(row, options);
    if (skip === "flow") {
      skippedFlowCount++;
      continue;
    }
    if (skip === "transfer") {
      excludedTransferCount++;
      continue;
    }
    if (row.actual <= 0) {
      if (isOwn) ensureGroup(row);
      skippedNoActualCount++;
      continue;
    }
    // Last year's one-off cost is no plan for this year.
    if (row.entryKind === "one_time" && row.year !== source.oneTimeYear) {
      continue;
    }

    const group =
      row.year === source.oneTimeYear
        ? ensureGroup(row)
        : groupForOlderRow(row);
    if (inBasis) addSample(group.basis, row);
    if (isOwn) addSample(group.own, row);
    if (isPartial && row.actual > (group.partial?.actual ?? 0)) {
      group.partial = { year: row.year, month: row.month, actual: row.actual };
    }
  }

  for (const row of rows) {
    if (row.year !== targetYear || shouldSkipRow(row, options)) continue;
    const group = groups.get(draftLineKey(row));
    group?.byMonth.set(
      row.month,
      pickRowForMonth(group.byMonth.get(row.month), row),
    );
  }

  const drafted = [...groups.values()].filter(
    (group) => group.basis.size > 0 || group.own.size > 0 || group.partial,
  );
  for (const group of drafted) dropEarlierYearlyPayment(group);
  return {
    groups: drafted,
    skippedNoActualCount,
    excludedTransferCount,
    skippedFlowCount,
  };
}

/**
 * Paid in November and again the next October: one yearly bill, two samples
 * in twelve months. Two different yearly bills lie closer or cost different.
 */
function dropEarlierYearlyPayment(group: DraftLineGroup) {
  if (group.recurrence !== "yearly") return;
  const samples = [...group.basis.values(), ...group.own.values()];
  if (group.partial) samples.push(group.partial);
  const at = (sample: ActualSample) => (sample.year ?? 0) * 12 + sample.month;
  for (const [month, early] of group.basis) {
    const paidAgain = samples.some(
      (late) =>
        at(late) - at(early) >= 10 &&
        Math.abs(late.actual - early.actual) <= 0.3 * late.actual,
    );
    if (paidAgain) group.basis.delete(month);
  }
}

/** What the amount of an empty month is worked out from. */
function samplesForGroup(group: DraftLineGroup): ActualSample[] {
  if (group.basis.size > 0) return [...group.basis.values()];
  if (group.partial) return [group.partial];
  return [...group.own.values()];
}

function loggedMonthsForGroup(group: DraftLineGroup): number[] {
  const months = new Set([...group.basis.keys(), ...group.own.keys()]);
  if (group.partial) months.add(group.partial.month);
  return [...months].sort((a, b) => a - b);
}

function placementCadenceForGroup(
  group: DraftLineGroup,
  options: BudgetDraftFromActualsOptions,
) {
  const samples = new Map(group.basis);
  if (group.partial && !samples.has(group.partial.month)) {
    samples.set(group.partial.month, group.partial);
  }
  for (const [month, sample] of group.own) {
    if (!samples.has(month)) samples.set(month, sample);
  }
  return resolveBudgetDraftPlacementCadence({
    category: group.category,
    flow: group.flow,
    entryKind: group.entryKind,
    recurrence: group.recurrence,
    loggedMonths: loggedMonthsForGroup(group),
    loggedAmounts: [...samples.values()].map((sample) => sample.actual),
    extrapolationMethod: options.extrapolationMethod,
    hints: options.cadenceHints,
  });
}

/** This many booked months in a row, up to the newest, are a steady line. */
const STEADY_FROM_MONTHS = 3;

/**
 * Over how many months an uneven line is averaged. A salary booked every month
 * since April counts from April. Anything with gaps, like a holiday, is spread
 * over all months whose bookings are known.
 */
function averagedMonths(
  group: DraftLineGroup,
  basis: BudgetDraftBasis,
): number {
  return steadyMonths(group, basis) || basis.coveredCount;
}

/** Months in a row up to the newest, or 0 when the line has gaps. */
function steadyMonths(group: DraftLineGroup, basis: BudgetDraftBasis): number {
  const booked = basis.months
    .filter((entry) => entry.covered)
    .map((entry) => group.basis.has(entry.month));
  if (!booked.includes(true)) return 0;
  const steady = booked.slice(booked.indexOf(true));
  return steady.length >= STEADY_FROM_MONTHS && steady.every(Boolean)
    ? steady.length
    : 0;
}

/** Months the plan copies as they were booked. */
function copiedMonths(
  group: DraftLineGroup,
  source: DraftSource,
): Map<number, ActualSample> {
  if (source.keepsOwnMonths) return group.own;
  // First booked in the running month: next year has it in that month too.
  if (group.basis.size === 0 && group.partial && source.basis.coveredCount > 0)
    return new Map([[group.partial.month, group.partial]]);
  return group.basis;
}

/**
 * A bill that comes a few times a year: the newest amount, unless this month
 * had a clearly different one. Then it is a second bill in the category.
 */
function sparseAmount(
  group: DraftLineGroup,
  month: number,
  newest: number,
): number {
  const then = group.basis.get(month)?.actual;
  return then != null && Math.abs(then - newest) > 0.3 * Math.max(then, newest)
    ? then
    : newest;
}

/** A monthly bill missing from the last three booked months has ended. */
const ENDED_AFTER_MONTHS = 3;

function hasEnded(group: DraftLineGroup, basis: BudgetDraftBasis): boolean {
  if (group.partial || group.basis.size === 0) return false;
  const recent = basis.months
    .filter((entry) => entry.covered)
    .slice(-ENDED_AFTER_MONTHS);
  return (
    recent.length === ENDED_AFTER_MONTHS &&
    recent.every((entry) => !group.basis.has(entry.month))
  );
}

export function buildBudgetDraftFromActualsPlan(
  rows: BudgetEntryRow[],
  year: number,
  options: BudgetDraftFromActualsOptions,
): BudgetDraftFromActualsPlan {
  const lines: BudgetDraftFromActualsLine[] = [];
  let skippedFillGapsCount = 0;
  let skippedOneTimeProjectionCount = 0;
  const source = resolveDraftSource(rows, year, options);
  const fullYear = options.scopeMode === "full_year";
  // Months of the plan whose bookings are known: nothing there means zero.
  const knownMonths = new Set(
    source.basis.months
      .filter(
        (entry) =>
          entry.covered && (!source.keepsOwnMonths || entry.year === year),
      )
      .map((entry) => entry.month),
  );

  const {
    groups,
    skippedNoActualCount,
    excludedTransferCount,
    skippedFlowCount,
  } = buildDraftLineGroups(rows, year, source, options);

  for (const group of groups) {
    const placementRecurrence = placementCadenceForGroup(group, options);
    const sparse = isSparseBudgetCadence(placementRecurrence);
    const oneTime = group.entryKind === "one_time";
    // Uneven spending: the year's sum counts, not the months it fell in.
    const uneven =
      !sparse &&
      !oneTime &&
      (group.entryKind === "variable" || hasEnded(group, source.basis));
    const projected = computeBudgetDraftProjectedAmount(
      samplesForGroup(group),
      sparse ? "fixed" : uneven ? "variable" : group.entryKind,
      options.extrapolationMethod,
      uneven && (group.basis.size > 0 || group.partial)
        ? averagedMonths(group, source.basis)
        : 0,
    );

    const known = copiedMonths(group, source);
    // Next year a salary that began in April is there from January.
    const fillsEmptyMonths =
      !source.keepsOwnMonths && steadyMonths(group, source.basis) > 0;
    const targets =
      oneTime || !fullYear
        ? [...known.keys()]
        : budgetDraftCadenceTargetMonths({
            scopeMode: options.scopeMode,
            entryKind: group.entryKind,
            loggedMonths: loggedMonthsForGroup(group),
            placementRecurrence,
          });

    if (fullYear && oneTime) {
      skippedOneTimeProjectionCount += 12 - known.size;
    }

    const planned = new Set<number>();
    for (const month of targets) {
      const sample = known.get(month);
      if (!sample && uneven && !fillsEmptyMonths && knownMonths.has(month))
        continue;

      const row = group.byMonth.get(month);
      const lineSource: BudgetDraftLineSource = sample ? "actual" : "projected";
      const previousPlanned = row?.planned ?? 0;
      planned.add(month);
      const resolved = resolveBudgetDraftPlanned(
        options.mergeMode,
        sample
          ? sample.actual
          : sparse
            ? sparseAmount(group, month, projected.amount)
            : projected.amount,
        previousPlanned,
      );
      if (resolved == null) {
        skippedFillGapsCount++;
        continue;
      }

      const basisMonthCount = sample ? 1 : projected.basisMonthCount;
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
        sourceActual: sample?.actual ?? 0,
        source: lineSource,
        basisMonthCount,
        notes: budgetDraftLineNotes(
          lineSource,
          basisMonthCount,
          group.entryKind,
          options.extrapolationMethod,
        ),
      });
    }

    if (options.mergeMode === "replace" && fullYear && (sparse || uneven)) {
      for (const [month, row] of group.byMonth) {
        if (planned.has(month)) continue;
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
  return {
    lines,
    stats: {
      actualLineCount,
      projectedLineCount,
      seededMonthCount: seededMonths.size,
      projectedMonthCount: projectedMonths.size,
      categoryLineCount: groups.length,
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
