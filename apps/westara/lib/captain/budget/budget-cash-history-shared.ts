/**
 * Portemonnaie Verlauf (S2): Anfangsbestand + a running "Stand" per row, so
 * Anfangsbestand plus all rows equals the face (done-when #11).
 */

import type { CashOpenWithdrawal } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

export type CashHistoryKind = "withdrawal" | "deposit" | "expense";

export type CashHistoryEntry = {
  row: BudgetTransactionRow;
  kind: CashHistoryKind;
  /** Signed wallet effect: inflow +, outflow −. */
  signed: number;
  /** Wallet Stand after this row. */
  running: number;
  /** Wallet side of an open (not yet split or booked) withdrawal. */
  open: boolean;
};

export type CashHistoryLedger = {
  opening: number;
  withdrawals: number;
  expenses: number;
  /** Newest first. */
  entries: CashHistoryEntry[];
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Signed wallet effect of a booking: income adds, expense spends. */
export function cashHistorySigned(row: BudgetTransactionRow): number {
  const value = Math.abs(row.amount);
  return row.flow === "income" ? value : -value;
}

export function cashHistoryKind(row: BudgetTransactionRow): CashHistoryKind {
  if (isBudgetAccountTransferCategory(row.category)) {
    return row.flow === "income" ? "withdrawal" : "deposit";
  }
  return "expense";
}

function chronological(a: BudgetTransactionRow, b: BudgetTransactionRow) {
  return (
    a.date.slice(0, 10).localeCompare(b.date.slice(0, 10)) ||
    a.createdAt.localeCompare(b.createdAt) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Build the Verlauf for the face wallets. `balance` is their summed face;
 * opening is whatever the listed rows do not explain, so opening plus rows
 * equals that face.
 */
export function buildCashHistoryLedger(input: {
  rows: readonly BudgetTransactionRow[];
  balance: number;
  walletAccountId: string | null;
  /** Every wallet in the face. Omit for the single `walletAccountId`. */
  walletAccountIds?: readonly string[];
  open: readonly CashOpenWithdrawal[];
}): CashHistoryLedger {
  const rows = input.rows
    .filter((row) => row.splitRole !== "identity")
    .sort(chronological);
  const faceIds = input.walletAccountIds
    ? new Set(input.walletAccountIds)
    : null;
  const openKeys = new Map<string, number>();
  for (const item of input.open) {
    const onFace = faceIds
      ? faceIds.has(item.walletAccountId)
      : item.walletAccountId === input.walletAccountId;
    if (!onFace) continue;
    const key = `${item.date}|${round2(item.amount)}`;
    openKeys.set(key, (openKeys.get(key) ?? 0) + 1);
  }
  const sum = rows.reduce((acc, row) => acc + cashHistorySigned(row), 0);
  const opening = round2(input.balance - sum);
  let running = opening;
  let withdrawals = 0;
  let expenses = 0;
  const entries: CashHistoryEntry[] = [];
  for (const row of rows) {
    const signed = round2(cashHistorySigned(row));
    running = round2(running + signed);
    if (signed > 0) withdrawals += signed;
    else expenses += signed;
    const kind = cashHistoryKind(row);
    let open = false;
    if (kind === "withdrawal") {
      const key = `${row.date.slice(0, 10)}|${round2(Math.abs(row.amount))}`;
      const left = openKeys.get(key) ?? 0;
      if (left > 0) {
        open = true;
        openKeys.set(key, left - 1);
      }
    }
    entries.push({ row, kind, signed, running, open });
  }
  return {
    opening,
    withdrawals: round2(withdrawals),
    expenses: round2(expenses),
    entries: entries.reverse(),
  };
}
