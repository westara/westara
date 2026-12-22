/**
 * Pure mapping helpers for budget_transactions (no DB).
 * Extracted from budget-transactions.ts god-file body.
 */

import { normalizeBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetSplitRole,
  isBudgetSplitRole,
} from "@/lib/captain/budget/budget-split-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { periodFromBudgetTransactionDate } from "@/lib/captain/budget/budget-transactions-shared";

export function budgetTxNum(
  value: string | number | null | undefined,
): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapBudgetSplitRole(
  value: string | null | undefined,
): BudgetSplitRole | null {
  return isBudgetSplitRole(value) ? value : null;
}

export function mapBudgetTransactionRow(row: {
  id: string;
  userId?: string;
  date: string;
  payee: string | null;
  bankPayee?: string | null;
  amount: string | number;
  flow: string;
  category: string;
  notes: string | null;
  accountId: string | null;
  statementId?: string | null;
  importHash: string | null;
  importNote?: string | null;
  cleared: boolean;
  transferPairId: string | null;
  contractId?: string | null;
  splitParentId?: string | null;
  splitRole?: string | null;
  splitLegCount?: number | null;
  splitLegCategories?: string[] | null;
  createdAt: Date;
  updatedAt: Date;
}): BudgetTransactionRow {
  const flow = row.flow === "income" ? "income" : "expense";
  return {
    id: row.id,
    ...(row.userId ? { userId: row.userId } : {}),
    date: row.date,
    payee: row.payee ?? "",
    bankPayee: row.bankPayee?.trim() ? row.bankPayee : null,
    amount: budgetTxNum(row.amount) ?? 0,
    flow,
    category: normalizeBudgetCategory(row.category, flow),
    notes: row.notes,
    accountId: row.accountId,
    statementId: row.statementId ?? null,
    importHash: row.importHash,
    importNote: row.importNote ?? null,
    cleared: row.cleared,
    transferPairId: row.transferPairId,
    contractId: row.contractId ?? null,
    splitParentId: row.splitParentId ?? null,
    splitRole: mapBudgetSplitRole(row.splitRole),
    splitLegCount:
      mapBudgetSplitRole(row.splitRole) === "identity" ||
      mapBudgetSplitRole(row.splitRole) === "leg"
        ? (row.splitLegCount ?? null)
        : null,
    splitLegCategories:
      mapBudgetSplitRole(row.splitRole) === "identity" ||
      mapBudgetSplitRole(row.splitRole) === "leg"
        ? (row.splitLegCategories ?? null)
        : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function rollupBucketKey(
  date: string,
  category: string,
  flow: "income" | "expense",
): string {
  return `${date}|${category}|${flow}`;
}

export function collectRollupBucket(
  buckets: Map<
    string,
    { date: string; category: string; flow: "income" | "expense" }
  >,
  row: { date: string; category: string; flow: string },
): void {
  const flow = row.flow === "income" ? "income" : "expense";
  const key = rollupBucketKey(String(row.date), row.category, flow);
  buckets.set(key, { date: String(row.date), category: row.category, flow });
}

export function lastDayOfBudgetMonth(year: number, month: number): string {
  const last = new Date(year, month, 0);
  const day = String(last.getDate()).padStart(2, "0");
  const mon = String(month).padStart(2, "0");
  return `${year}-${mon}-${day}`;
}

/** First day of `year`-`month` (`YYYY-MM-01`). */
export function budgetMonthStartIso(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/** First day of the month after `year`-`month` (exclusive end). */
export function budgetNextMonthStartIso(year: number, month: number): string {
  if (month >= 12) return `${year + 1}-01-01`;
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

export function budgetYearStartIso(year: number): string {
  return `${year}-01-01`;
}

export function budgetNextYearStartIso(year: number): string {
  return `${year + 1}-01-01`;
}

const BUDGET_ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isBudgetIsoDate(value: string | null | undefined): boolean {
  return typeof value === "string" && BUDGET_ISO_DATE.test(value);
}

/** Inclusive `from` / exclusive end covering `days` through `asOfIso`. */
export function budgetLookbackRange(
  asOfIso: string,
  days: number,
): { from: string; toExclusive: string } | null {
  if (!isBudgetIsoDate(asOfIso)) return null;
  if (!Number.isInteger(days) || days < 1) return null;
  return {
    from: shiftBudgetIsoDate(asOfIso, -(days - 1)),
    toExclusive: shiftBudgetIsoDate(asOfIso, 1),
  };
}

function shiftBudgetIsoDate(iso: string, deltaDays: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = Date.UTC(year, (month ?? 1) - 1, day ?? 1);
  const next = new Date(utc + deltaDays * 86_400_000);
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

/** True when list load has no year, date range, or explicit unbounded opt-in. */
export function budgetTransactionLoadNeedsExplicitScope(filters?: {
  year?: number;
  from?: string;
  unbounded?: boolean;
}): boolean {
  if (filters?.unbounded === true) return false;
  if (filters?.year != null) return false;
  if (isBudgetIsoDate(filters?.from)) return false;
  return true;
}

export function legacyBucketMigrationImportHash(
  year: number,
  month: number,
  category: string,
  flow: "income" | "expense",
): string {
  return `legacy-bucket:${year}:${month}:${category}:${flow}`;
}

export type BudgetTransactionBucket = {
  year: number;
  month: number;
  category: string;
  flow: "income" | "expense";
};

export function budgetTransactionBucketFromDate(
  date: string,
  category: string,
  flow: "income" | "expense",
): BudgetTransactionBucket | null {
  const period = periodFromBudgetTransactionDate(date);
  if (!period) return null;
  return {
    year: period.year,
    month: period.month,
    category,
    flow,
  };
}

export function rollupBucketPeriodKey(
  year: number,
  month: number,
  category: string,
  flow: "income" | "expense",
): string {
  return `${year}:${month}:${category}:${flow}`;
}
