import {
  CASH_SETUP_LOOKBACK_DAYS,
  type CashWalletLink,
  cashLinkCutOff,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import { cashDepositNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";

/** A Giro credit that names a deposit word (D2). Never auto-booked. */
/** Logbook external_ref of a booked deposit (wallet transfer_out). */
export const CASH_DEPOSIT_LOGBOOK_REF_PREFIX = "cash-deposit:";

export function cashDepositLogbookExternalRef(budgetTransactionId: string) {
  return `${CASH_DEPOSIT_LOGBOOK_REF_PREFIX}${budgetTransactionId.trim()}`;
}

/** done-when 9: warn only if the wallet would go below 0. */
export function cashDepositOverspend(
  walletBalance: number,
  amount: number,
): number | null {
  const after = Math.round((walletBalance - Math.abs(amount)) * 100) / 100;
  return after < 0 ? after : null;
}

export type CashDepositItem = {
  budgetTransactionId: string;
  date: string;
  amount: number;
  bankAccountId: string;
};

export type CashDepositBooking = {
  id: string;
  userId: string;
  accountId: string | null;
  date: string;
  amount: number;
  flow: string;
  payee: string | null;
  bankPayee: string | null;
  splitRole?: string | null;
};

export type CashDepositBank = {
  id: string;
  userId: string;
  /** accounts.attribution: joint / partner Giros are never offered (D3). */
  attribution?: string | null;
  accountType?: string | null;
};

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * S4 D2/D3/D6, flag on. Deposits on the viewer's own (not joint, not partner)
 * Giro whose text names a deposit word.
 * - With a wallet: `open` holds credits on/after the bank's link cut-off;
 *   each becomes an Offen deposit with the wallet picker.
 * - Without a wallet: `noWalletOffer` holds the recent ones (same 90-day window
 *   as the withdrawal setup offer); the card offers card.createWallet.
 * `assigned` ids (already booked to a wallet) are skipped.
 */
export function cashDepositItems(input: {
  bookings: readonly CashDepositBooking[];
  banks: readonly CashDepositBank[];
  links: readonly CashWalletLink[];
  actorUserId: string;
  hasWallet: boolean;
  today: string;
  assigned?: ReadonlySet<string>;
}): { open: CashDepositItem[]; noWalletOffer: CashDepositItem[] } {
  const banks = new Map(input.banks.map((bank) => [bank.id, bank]));
  const since = addDays(input.today, -CASH_SETUP_LOOKBACK_DAYS);
  const open: CashDepositItem[] = [];
  const noWalletOffer: CashDepositItem[] = [];
  for (const row of input.bookings) {
    if (row.flow !== "income" || row.splitRole === "leg") continue;
    if (input.assigned?.has(row.id)) continue;
    const bank = row.accountId ? banks.get(row.accountId) : undefined;
    if (!bank) continue;
    if (bank.userId !== input.actorUserId || row.userId !== input.actorUserId) {
      continue;
    }
    if (bank.attribution === "joint" || bank.attribution === "partner")
      continue;
    if (!cashDepositNeedle(`${row.payee ?? ""} ${row.bankPayee ?? ""}`))
      continue;
    const date = row.date.slice(0, 10);
    const item = {
      budgetTransactionId: row.id,
      date,
      amount: round2(Math.abs(row.amount)),
      bankAccountId: bank.id,
    };
    if (input.hasWallet) {
      const cutOff = cashLinkCutOff(input.links, bank.id);
      if (cutOff && date >= cutOff) open.push(item);
    } else if (date >= since) {
      noWalletOffer.push(item);
    }
  }
  const byDate = (a: CashDepositItem, b: CashDepositItem) =>
    b.date.localeCompare(a.date);
  return { open: open.sort(byDate), noWalletOffer: noWalletOffer.sort(byDate) };
}
