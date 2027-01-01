/**
 * The last cash spending for the wallet card.
 * An Ausgabe is booked in two places: as a part of the withdrawal it was
 * paid from, and on the wallet itself once no withdrawal is left. Both count.
 */
import {
  isBudgetAccountTransferCategory,
  isBudgetCashSpentCategory,
} from "@/lib/captain/budget/budget-categories-shared";

export const CASH_RECENT_SPEND_LIMIT = 3;

/** Older than this, the wallet is not in use and the card is one line. */
export const CASH_RECENT_SPEND_DAYS = 60;

export type CashRecentSpend = {
  id: string;
  date: string;
  /** Always positive: euros spent. */
  amount: number;
  category: string;
  note: string | null;
};

type SpendRow = {
  id: string;
  accountId: string | null;
  date: string;
  amount: number;
  flow: string;
  category: string;
  splitRole: string | null;
  splitParentId?: string | null;
  notes?: string | null;
};

export function recentCashSpends(input: {
  /** Newest first, as the overview reads them. */
  bookings: readonly SpendRow[];
  walletIds: ReadonlySet<string>;
  /** Split withdrawals. Their parts are cash spending. */
  withdrawalIds: ReadonlySet<string>;
  /** First day that still counts, ISO. */
  since: string;
}): CashRecentSpend[] {
  const out: CashRecentSpend[] = [];
  for (const row of input.bookings) {
    if (row.flow !== "expense" || row.splitRole === "identity") continue;
    if (row.date.slice(0, 10) < input.since) continue;
    if (isBudgetAccountTransferCategory(row.category)) continue;
    // The rest of a withdrawal the app booked by itself.
    if (isBudgetCashSpentCategory(row.category)) continue;
    const parent = row.splitRole === "leg" ? (row.splitParentId ?? null) : null;
    const fromWithdrawal = parent != null && input.withdrawalIds.has(parent);
    const fromWallet =
      row.accountId != null && input.walletIds.has(row.accountId);
    if (!fromWithdrawal && !fromWallet) continue;
    const amount = Math.abs(row.amount);
    if (amount === 0) continue;
    out.push({
      id: row.id,
      date: row.date.slice(0, 10),
      amount,
      category: row.category,
      note: row.notes?.trim() || null,
    });
    if (out.length === CASH_RECENT_SPEND_LIMIT) break;
  }
  return out;
}
