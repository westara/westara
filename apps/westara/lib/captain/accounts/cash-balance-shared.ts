/**
 * One signed cash balance for manual cash accounts (Bargeld / bank_cash).
 *
 * Cash-flow convention, by magnitude so the stored sign never matters:
 * - transfer_in, sell, dividend: + |value|
 * - transfer_out, fee, buy: − |value|
 * - opening_balance: adds its signed value to the running total (a positive
 *   opening adds, a negative one is an overdraft); it never wipes earlier
 *   flows, so a second or late opening cannot silently erase movements
 *
 * No clamp to 0: cash may go negative (50 then out 120 => −70).
 * Used by the Bargeld card, the cash-holding replay (Konten row, net worth,
 * allocation) and the logbook reconcile, so all four show the same number.
 */
import { accountHubAisOwnsCash } from "@/lib/captain/accounts/account-hub-actions-shared";
import { isCashOnHandAccountName } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { ledgerEventSortKey } from "@/lib/captain/ledger/stock-split-shared";

export type CashBalanceEvent = {
  transactionType: string;
  /** Native units (holding replay) or EUR (card). Sign is ignored except for opening_balance. */
  value: number;
  transactionDate: string;
  createdAt?: string | Date | null;
};

const CASH_INFLOW = new Set(["transfer_in", "sell", "dividend"]);
const CASH_OUTFLOW = new Set(["transfer_out", "fee", "buy"]);

/** Signed delta of one non-opening cash event (0 for unknown types). */
export function signedCashDelta(
  transactionType: string,
  value: number,
): number {
  if (!Number.isFinite(value)) return 0;
  const magnitude = Math.abs(value);
  if (CASH_INFLOW.has(transactionType)) return magnitude;
  if (CASH_OUTFLOW.has(transactionType)) return -magnitude;
  return 0;
}

/**
 * Event value for the Bargeld book from a logbook row. `amount_eur` is stored
 * unsigned (upsertOpeningBalanceTransaction), so an opening takes its sign
 * from `quantity`: a card balance or Giro overdraft stays negative.
 */
export function cashWalletLogbookEventValue(row: {
  transactionType: string;
  amountEur: number;
  quantity: number;
}): number {
  if (row.transactionType !== "opening_balance") return row.amountEur;
  const magnitude = Math.abs(row.amountEur);
  return Number.isFinite(row.quantity) && row.quantity < 0
    ? -magnitude
    : magnitude;
}

/** Chronological signed balance; opening_balance adds (signed). Never clamped. */
export function cashAccountBalance(
  events: readonly CashBalanceEvent[],
): number {
  const sorted = [...events].sort((a, b) =>
    ledgerEventSortKey({
      transactionType: a.transactionType,
      quantity: 0,
      price: null,
      amountEur: 0,
      transactionDate: a.transactionDate,
      createdAt: a.createdAt,
    }).localeCompare(
      ledgerEventSortKey({
        transactionType: b.transactionType,
        quantity: 0,
        price: null,
        amountEur: 0,
        transactionDate: b.transactionDate,
        createdAt: b.createdAt,
      }),
    ),
  );
  let balance = 0;
  for (const event of sorted) {
    if (event.transactionType === "opening_balance") {
      if (Number.isFinite(event.value)) balance += event.value;
      continue;
    }
    balance += signedCashDelta(event.transactionType, event.value);
  }
  return Math.round(balance * 1e8) / 1e8;
}

/**
 * Manual EUR Bargeld whose balance is logbook + Haushaltsbuch bookings.
 * Bank-linked / connected cash keeps its bank balance.
 */
export function isManualCashBalanceAccount(input: {
  accountType: string;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  nativeCurrency?: string | null;
  isActive?: boolean | null;
}): boolean {
  if (input.accountType !== "bank_cash") return false;
  if (input.isActive === false) return false;
  const currency = input.nativeCurrency?.trim().toUpperCase() || "EUR";
  if (currency !== "EUR") return false;
  return !accountHubAisOwnsCash(input);
}

/** A bank account Westara knows bookings of, but no balance. */
export type MissingCashBalance = {
  bookingCount: number;
  /** Latest booking (YYYY-MM-DD). */
  lastBookingDate: string | null;
};

/**
 * True when a manual cash account has bookings and nothing that says where it
 * started: no opening balance and no other logbook movement. The sum of its
 * bookings is not a balance, so it stays out of every total.
 * Cash on hand is left out: a wallet starts empty.
 */
export function isCashBalanceMissing(input: {
  bookingCount: number;
  hasLogbook: boolean;
  isPortemonnaie?: boolean | null;
  isLinkedWallet?: boolean;
  name?: string | null;
}): boolean {
  if (input.bookingCount <= 0 || input.hasLogbook) return false;
  if (input.isPortemonnaie === true || input.isLinkedWallet) return false;
  return !isCashOnHandAccountName(input.name);
}

/** Cash symbols a manual EUR Bargeld book may carry (backfill scope). */
export function isManualCashBalanceSymbol(symbol: string): boolean {
  const normalized = symbol.trim().toUpperCase();
  return normalized === "EUR" || normalized === "CASH";
}
