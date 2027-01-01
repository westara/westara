import { budgetBookingEditPayee } from "@/lib/captain/budget/budget-booking-edit-shared";
import { visibleBudgetBookingNote } from "@/lib/captain/budget/budget-booking-note-shared";
import {
  type BudgetFlow,
  budgetCategoryOptionsForFlow,
  UNCATEGORIZED_BUDGET_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";
import { localBrandCategory } from "@/lib/captain/budget/budget-local-brand-categories-shared";
import { formatBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import type {
  BudgetTransactionCreateInput,
  BudgetTransactionRow,
} from "@/lib/captain/budget/budget-transactions-shared";

// Show the guidance note only when there are 2+ non-rollup (i.e. actual planned) entries
// for the category+flow in this period.
export function miniSheetNonRollupSiblings(
  budgetEntries: readonly BudgetEntryRow[] | undefined,
  context: Pick<BudgetEntryRow, "year" | "month"> & {
    category: unknown;
    flow: unknown;
  },
) {
  const { year, month, category, flow } = context;
  if (!budgetEntries || budgetEntries.length === 0) return [];
  return budgetEntries.filter(
    (e) =>
      e.year === year &&
      e.month === month &&
      e.category === category &&
      e.flow === flow &&
      !isBudgetTransactionRollupEntry(e),
  );
}

function defaultDate(year: number, month: number): string {
  const day = String(Math.min(28, new Date().getDate())).padStart(2, "0");
  return `${year}-${String(month).padStart(2, "0")}-${day}`;
}

export function initialMiniSheetState(
  mode: "create" | "edit",
  year: number,
  month: number,
  transaction: BudgetTransactionRow | null | undefined,
  defaultFlow: BudgetFlow,
  defaultAccountId?: string | null,
) {
  if (mode === "edit" && transaction) {
    const stored = budgetBookingEditPayee({
      payee: transaction.payee,
      importHash: transaction.importHash,
    });
    return {
      flow: transaction.flow,
      payee: stored.payee || transaction.payee,
      bankMemo: stored.bankMemo,
      note: visibleBudgetBookingNote(transaction.notes),
      amount: formatBudgetMoneyInput(transaction.amount),
      category: transaction.category,
      date: transaction.date,
      importNote: transaction.importNote ?? "",
      accountId: transaction.accountId ?? "",
    };
  }
  return {
    flow: defaultFlow,
    payee: "",
    bankMemo: "",
    note: "",
    amount: "",
    category: untouchedMiniSheetCategory(
      defaultFlow,
      "",
      budgetCategoryOptionsForFlow(defaultFlow),
    ),
    date: defaultDate(year, month),
    importNote: "",
    accountId: defaultAccountId?.trim() ?? "",
  };
}

/**
 * Category of a new booking the captain has not picked one for: the shop's
 * when the payee is a known shop, else open. Never the first of the list,
 * which filed every quick entry under Miete, and never one that is not
 * offered: platform settings may hide some.
 */
export function untouchedMiniSheetCategory(
  flow: BudgetFlow,
  payee: string,
  offered: readonly { value: string }[],
): string {
  if (flow === "income") {
    return offered[0]?.value ?? UNCATEGORIZED_BUDGET_CATEGORY;
  }
  const brand = localBrandCategory(payee);
  return brand && offered.some((option) => option.value === brand)
    ? brand
    : UNCATEGORIZED_BUDGET_CATEGORY;
}

/** Local calendar day as `YYYY-MM-DD` (a duplicate starts today, not on the original's date). */
export function localTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Create payload for a new booking (also a Duplicate): only what the user sees
 * in the form. Never carries the original's import hash/note, statement,
 * contract link or split parts.
 */
export function buildMiniSheetCreateInput(input: {
  date: string;
  payee: string;
  amount: number;
  flow: BudgetFlow;
  category: string;
  accountId: string;
  notePatch: { notes?: string | null };
}): BudgetTransactionCreateInput {
  return {
    date: input.date.trim(),
    payee: input.payee,
    amount: input.amount,
    flow: input.flow,
    category: input.category,
    accountId: input.accountId,
    ...input.notePatch,
  };
}

/**
 * "Buchung bearbeiten" on an imported booking: amount and date stay locked,
 * but the Konto picker shows so the booking can move (server rescopes the
 * bank identity). Split rows and the split editor keep their Konto.
 */
export function miniSheetKontoMovable(
  mode: "create" | "edit",
  duplicating: boolean,
  split: { fieldsFrozen: boolean },
  transaction?: {
    importHash?: string | null;
    splitRole?: string | null;
  } | null,
): boolean {
  if (mode !== "edit" || duplicating || split.fieldsFrozen) return false;
  if (!transaction?.importHash?.trim()) return false;
  return (
    transaction.splitRole !== "identity" && transaction.splitRole !== "leg"
  );
}
