/**
 * Portemonnaie S3 helpers: category chips (D7), done splits for the Verlauf
 * undo (D5) and the 10 s undo countdown that pauses on hover/focus (D5).
 */
import { isCashWithdrawalSplitSource } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
  type BudgetCategoryOption,
  isBudgetAccountTransferCategory,
  isBudgetCashSpentCategory,
} from "@/lib/captain/budget/budget-categories-shared";

export const CASH_CHIPS_RECENT_MAX = 5;
export const CASH_UNDO_TOAST_MS = 10_000;

export type CashChipBooking = {
  userId?: string | null;
  date: string;
  flow: string;
  category: string;
  splitRole?: string | null;
};

/**
 * D7: the viewing person's own expense bookings, most recently used category
 * first, at most 5. Transfers and "Bargeld ausgegeben" never count.
 */
export function recentCashChipCategories(
  rows: readonly CashChipBooking[],
  viewerUserId: string,
  limit = CASH_CHIPS_RECENT_MAX,
): string[] {
  const out: string[] = [];
  const sorted = [...rows].sort((a, b) =>
    b.date.slice(0, 10).localeCompare(a.date.slice(0, 10)),
  );
  for (const row of sorted) {
    if (row.userId !== viewerUserId) continue;
    if (row.flow !== "expense" || row.splitRole === "identity") continue;
    if (
      isBudgetAccountTransferCategory(row.category) ||
      isBudgetCashSpentCategory(row.category)
    ) {
      continue;
    }
    if (out.includes(row.category)) continue;
    out.push(row.category);
    if (out.length >= limit) break;
  }
  return out;
}

/** Chip rows: recent first, then all other expense categories. No suggestions. */
export function cashChipGroups(recent: readonly string[]): {
  recent: string[];
  all: string[];
} {
  const head = recent.slice(0, CASH_CHIPS_RECENT_MAX);
  const all = BUDGET_EXPENSE_CATEGORY_OPTIONS.map((option) => option.value)
    .filter((value) => !isBudgetCashSpentCategory(value))
    .filter((value) => !isBudgetAccountTransferCategory(value))
    .filter((value) => !head.includes(value));
  return { recent: head, all: [...new Set(all)] };
}

/**
 * Expense picker for Aufteilen. Transfers and "Bargeld ausgegeben" stay out.
 * A recent or typed custom label is appended so the menu can still show it.
 */
export function cashSplitCategoryOptions(
  recent: readonly string[] = [],
  drafted: readonly string[] = [],
): BudgetCategoryOption[] {
  const base = BUDGET_EXPENSE_CATEGORY_OPTIONS.filter(
    (option) =>
      !isBudgetCashSpentCategory(option.value) &&
      !isBudgetAccountTransferCategory(option.value),
  );
  const known = new Set(base.map((option) => option.value));
  const extras: BudgetCategoryOption[] = [];
  for (const value of [...recent, ...drafted]) {
    const trimmed = value.trim();
    if (!trimmed || known.has(trimmed)) continue;
    if (
      isBudgetCashSpentCategory(trimmed) ||
      isBudgetAccountTransferCategory(trimmed)
    ) {
      continue;
    }
    known.add(trimmed);
    extras.push({
      value: trimmed,
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "",
    });
  }
  return [...base, ...extras];
}

/** First recent category that is in the picker, else the first expense option. */
export function cashSplitDefaultCategory(
  recent: readonly string[],
  options: readonly { value: string }[],
): string {
  const hit = recent.find((value) =>
    options.some((option) => option.value === value),
  );
  return hit ?? options[0]?.value ?? "";
}

export type CashDoneSplit = {
  budgetTransactionId: string;
  date: string;
  amount: number;
};

export type CashSplitBooking = {
  id: string;
  userId?: string | null;
  date: string;
  amount: number;
  flow: string;
  payee: string | null;
  bankPayee: string | null;
  splitRole?: string | null;
};

/** Split ATM withdrawals of the viewer: undoable from the Verlauf, no limit. */
export function cashDoneSplits(
  rows: readonly CashSplitBooking[],
  viewerUserId: string,
  cutOffByRow: (row: CashSplitBooking) => string | null = () => null,
): CashDoneSplit[] {
  return rows
    .filter(
      (row) =>
        row.userId === viewerUserId &&
        row.splitRole === "identity" &&
        row.flow === "expense" &&
        isCashWithdrawalSplitSource(row.payee, row.bankPayee),
    )
    .filter((row) => {
      const cut = cutOffByRow(row);
      return !cut || row.date.slice(0, 10) >= cut;
    })
    .map((row) => ({
      budgetTransactionId: row.id,
      date: row.date.slice(0, 10),
      amount: Math.round(Math.abs(row.amount) * 100) / 100,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * D5 countdown: runs for `ms`, pauses while hovered or focused, resumes with
 * the time left. Clock and timers are injectable for tests.
 */
export function createPausableCountdown(input: {
  ms: number;
  onDone: () => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}) {
  const now = input.now ?? (() => Date.now());
  const setTimer =
    input.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer =
    input.clearTimer ??
    ((handle: unknown) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>));
  let left = input.ms;
  let startedAt = 0;
  let handle: unknown = null;
  const holds = new Set<string>();
  let done = false;
  const run = () => {
    if (done || handle != null || holds.size > 0) return;
    startedAt = now();
    handle = setTimer(() => {
      handle = null;
      done = true;
      input.onDone();
    }, left);
  };
  const stop = () => {
    if (handle == null) return;
    clearTimer(handle);
    handle = null;
    left = Math.max(0, left - (now() - startedAt));
  };
  run();
  return {
    pause(reason: "hover" | "focus") {
      holds.add(reason);
      stop();
    },
    resume(reason: "hover" | "focus") {
      holds.delete(reason);
      run();
    },
    cancel() {
      stop();
      done = true;
    },
    remaining: () => (handle == null ? left : left - (now() - startedAt)),
  };
}

export type CashSplitLine = { category: string; amount: number | null };

/**
 * Step 1 live counter: remaining may go below 0 (shown as "Noch −15,00 €"),
 * then split.tooMuch shows and Fertig is disabled (done-when #3).
 */
export function cashSplitLinesState(
  withdrawal: number,
  lines: readonly CashSplitLine[],
): { total: number; remaining: number; tooMuch: boolean; canFinish: boolean } {
  const round = (value: number) => Math.round(value * 100) / 100;
  const used = lines.filter(
    (line) =>
      line.amount != null && Number.isFinite(line.amount) && line.amount > 0,
  );
  const total = round(used.reduce((sum, line) => sum + (line.amount ?? 0), 0));
  const remaining = round(withdrawal - total);
  const tooMuch = remaining < 0;
  return { total, remaining, tooMuch, canFinish: used.length > 0 && !tooMuch };
}
