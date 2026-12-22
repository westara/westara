/**
 * Pure UI state helpers for bank CSV / CAMT import review.
 * Keeps save-filter + table chrome transitions testable without React.
 */

import type { BankCsvSaveMergeMode } from "@/lib/captain/ai/bank-csv-shared";
import type { BankImportPrefs } from "@/lib/captain/budget/budget-bank-import-habit-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";

export const BANK_CSV_TABLE_FILTERS = ["all", "expense", "income"] as const;
export type BankCsvTableFlowFilter = (typeof BANK_CSV_TABLE_FILTERS)[number];
export const BANK_CSV_TABLE_FLAGGED_FILTER = "flagged" as const;
export type BankCsvTableFilter =
  | BankCsvTableFlowFilter
  | typeof BANK_CSV_TABLE_FLAGGED_FILTER;

export type BankCsvSaveFiltersState = {
  mergeMode: BankCsvSaveMergeMode;
  includeExpenses: boolean;
  includeIncome: boolean;
  excludeAccountTransfers: boolean;
  saveOptionsOpen: boolean;
  insightsOpen: boolean;
  tableFilter: BankCsvTableFilter;
  tablePage: number;
};

export type BankCsvSaveFiltersAction =
  | { type: "set_merge_mode"; mode: BankCsvSaveMergeMode }
  | { type: "toggle_include_expenses" }
  | { type: "toggle_include_income" }
  | { type: "set_exclude_account_transfers"; value: boolean }
  | { type: "toggle_save_options" }
  | { type: "set_save_options_open"; open: boolean }
  | { type: "toggle_insights" }
  | { type: "set_insights_open"; open: boolean }
  | { type: "set_table_filter"; filter: BankCsvTableFilter }
  | { type: "set_table_page"; page: number }
  | { type: "reset_table_chrome" }
  | { type: "reset_after_import_another" };

export function initialBankCsvSaveFiltersState(
  prefs?: Pick<BankImportPrefs, "excludeAccountTransfers"> | null,
): BankCsvSaveFiltersState {
  // First-run: import transfers so mis-tagged lines stay reviewable.
  // Account-transfer rows do not roll into budget totals.
  const excludeAccountTransfers = prefs?.excludeAccountTransfers === true;
  return {
    mergeMode: "add",
    includeExpenses: true,
    includeIncome: true,
    excludeAccountTransfers,
    // Always open so the options are visible; the user can collapse by hand.
    saveOptionsOpen: true,
    insightsOpen: false,
    tableFilter: "all",
    tablePage: 0,
  };
}

/** Collapsed “Import options” summary — default is spending + income, transfers included. */
export function bankCsvSaveOptionsAreDefault(input: {
  includeExpenses: boolean;
  includeIncome: boolean;
  excludeAccountTransfers: boolean;
  mergeMode: BankCsvSaveMergeMode;
}): boolean {
  return (
    input.includeExpenses &&
    input.includeIncome &&
    !input.excludeAccountTransfers &&
    input.mergeMode !== "replace"
  );
}

export function bankCsvSaveFiltersReducer(
  state: BankCsvSaveFiltersState,
  action: BankCsvSaveFiltersAction,
): BankCsvSaveFiltersState {
  switch (action.type) {
    case "set_merge_mode":
      return { ...state, mergeMode: action.mode };
    case "toggle_include_expenses":
      return { ...state, includeExpenses: !state.includeExpenses };
    case "toggle_include_income":
      return { ...state, includeIncome: !state.includeIncome };
    case "set_exclude_account_transfers":
      return { ...state, excludeAccountTransfers: action.value };
    case "toggle_save_options":
      return { ...state, saveOptionsOpen: !state.saveOptionsOpen };
    case "set_save_options_open":
      return { ...state, saveOptionsOpen: action.open };
    case "toggle_insights":
      return { ...state, insightsOpen: !state.insightsOpen };
    case "set_insights_open":
      return { ...state, insightsOpen: action.open };
    case "set_table_filter":
      return { ...state, tableFilter: action.filter, tablePage: 0 };
    case "set_table_page":
      return { ...state, tablePage: Math.max(0, action.page) };
    case "reset_table_chrome":
      return { ...state, tablePage: 0 };
    case "reset_after_import_another":
      return {
        ...state,
        insightsOpen: false,
        tablePage: 0,
        tableFilter: "all",
        mergeMode: "add",
        saveOptionsOpen: true,
      };
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

/** Manual balance field → finite number or null (empty / invalid). */
export function parseOptionalBalance(raw: string): number | null {
  const trimmed = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** True when every skipped file line is an Open Banking / Holen twin. */
export function bankCsvImpactSkipIsOpenBankingOnly(
  skipped: number,
  aisSkipped: number,
): boolean {
  return skipped > 0 && aisSkipped === skipped;
}

export type BankCsvImpactCounts = {
  mode: BankCsvSaveMergeMode;
  newCount: number;
  /** Add: lines that will not be saved. Replace: file matches plus Open Banking. */
  skipped: number;
  aisSkipped: number;
  removeCount: number;
  total: number;
};

export type BankCsvImpactSkipReason = "open_banking" | "saved";

export type BankCsvImpactPresentation =
  | { kind: "checking" }
  | { kind: "error" }
  | { kind: "quiet"; warnRemove: boolean }
  | {
      kind: "pair";
      addCount: number;
      skipCount: number;
      skipReason: BankCsvImpactSkipReason | null;
      removeCount: number;
    };

/**
 * Sighted import status under the cash account.
 * Add counts every line that will not be saved.
 * Replace refreshes a file match, so Skip counts Open Banking only.
 * Nothing new, a refresh-only replace, or an empty selection stays one sentence.
 */
export function presentBankCsvImpact(input: {
  analyzing: boolean;
  error: boolean;
  analysis: BankCsvImpactCounts | null;
}): BankCsvImpactPresentation {
  if (input.error) return { kind: "error" };
  if (input.analyzing || !input.analysis) return { kind: "checking" };

  const { mode, newCount, skipped, removeCount, total } = input.analysis;
  const aisSkipped = input.analysis.aisSkipped;
  if (total <= 0 || newCount <= 0) {
    return {
      kind: "quiet",
      warnRemove: total > 0 && mode === "replace" && removeCount > 0,
    };
  }

  if (mode === "replace") {
    const skipCount = Math.min(Math.max(0, skipped), Math.max(0, aisSkipped));
    return {
      kind: "pair",
      addCount: newCount,
      skipCount,
      skipReason: skipCount > 0 ? "open_banking" : null,
      removeCount: Math.max(0, removeCount),
    };
  }

  const skipCount = Math.max(0, skipped);
  return {
    kind: "pair",
    addCount: newCount,
    skipCount,
    skipReason:
      skipCount === 0
        ? null
        : bankCsvImpactSkipIsOpenBankingOnly(skipped, aisSkipped)
          ? "open_banking"
          : "saved",
    removeCount: 0,
  };
}

/** Clamp page index when the filtered row count shrinks. */
export function clampBankCsvTablePage(
  page: number,
  rowCount: number,
  pageSize: number,
): number {
  if (pageSize <= 0 || rowCount <= 0) return 0;
  const pageCount = Math.max(1, Math.ceil(rowCount / pageSize));
  return Math.min(Math.max(0, page), pageCount - 1);
}

/** Review-table filter: flow chips or flagged-only. */
export function filterBankCsvReviewRows<
  T extends { flow: "expense" | "income"; flags: readonly unknown[] },
>(rows: readonly T[], filter: BankCsvTableFilter): readonly T[] {
  if (filter === "all") return rows;
  if (filter === BANK_CSV_TABLE_FLAGGED_FILTER) {
    return rows.filter((row) => row.flags.length > 0);
  }
  return rows.filter((row) => row.flow === filter);
}

/** ISO day for review sort. German `DD.MM.YYYY` and `YYYY-MM-DD` both count. */
function bankCsvReviewDateSortKey(date: string): string | null {
  const trimmed = date.trim();
  if (!trimmed) return null;
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  return parseGermanDateInput(trimmed);
}

/**
 * Review table order: newest booking day first.
 * Same day keeps file order. A line with no date stays last.
 * Does not change save order or which duplicate is kept.
 */
export function sortBankCsvReviewRowsLatestFirst<T extends { date: string }>(
  rows: readonly T[],
): T[] {
  return rows
    .map((row, index) => ({
      row,
      index,
      key: bankCsvReviewDateSortKey(row.date),
    }))
    .sort((a, b) => {
      if (a.key == null && b.key == null) return a.index - b.index;
      if (a.key == null) return 1;
      if (b.key == null) return -1;
      if (a.key !== b.key) return a.key < b.key ? 1 : -1;
      return a.index - b.index;
    })
    .map((item) => item.row);
}

/** Mid-dot flag labels for title / mobile meta. Null when the row is clean. */
export function formatBankCsvFlagLabels(
  flags: readonly string[],
  label: (flag: string) => string,
): string | null {
  if (flags.length === 0) return null;
  return flags.map(label).join(" · ");
}
