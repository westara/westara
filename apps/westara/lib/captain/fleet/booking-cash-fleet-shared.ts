import {
  accountListDisplayValue,
  accountTypeAccentColor,
} from "@/lib/captain/accounts/accounts-settings-shared";
import type { FleetMomentum, FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";

/** Stable fleet id for cash that exists only as Istwerte on a manual box. */
export const BOOKING_CASH_FLEET_ID_PREFIX = "booking-cash:";

/**
 * Split legs repeat the identity amount on the same account.
 * The cash balance is the identity plus unsplit bookings.
 */
export const BOOKING_CASH_EXCLUDED_SPLIT_ROLE = "leg";

export function bookingCashActualCountsTowardBalance(
  splitRole: string | null | undefined,
): boolean {
  return splitRole !== BOOKING_CASH_EXCLUDED_SPLIT_ROLE;
}

/** Statement net for one manual box. Legs are omitted so a split is not doubled. */
export function bookingCashActualsBook(
  rows: readonly {
    flow: string;
    amount: number | string | null;
    splitRole?: string | null;
    date?: string | null;
  }[],
): { net: number; count: number; lastDate: string | null } {
  let net = 0;
  let count = 0;
  let lastDate: string | null = null;
  for (const row of rows) {
    if (!bookingCashActualCountsTowardBalance(row.splitRole)) continue;
    const amount =
      typeof row.amount === "number" ? row.amount : Number(row.amount);
    if (!Number.isFinite(amount)) continue;
    // Sign by flow, not by stored sign.
    net += row.flow === "income" ? Math.abs(amount) : -Math.abs(amount);
    count += 1;
    const date = row.date?.slice(0, 10) ?? null;
    if (date && (!lastDate || date > lastDate)) lastDate = date;
  }
  return { net, count, lastDate };
}

export type BookingCashAccount = {
  id: string;
  name: string;
  ownerLabel: string | null;
  accountType: string;
  nativeCurrency: string | null;
  connectionStatus: string | null;
  hasBankLink: boolean;
  actualsNet: number;
  actualsCount: number;
  /** Latest Istwert date (YYYY-MM-DD). */
  lastActualsDate: string | null;
};

const QUIET_MOMENTUM: FleetMomentum = {
  score: null,
  signal: null,
  rsi14: null,
  macd: null,
  macdSignal: null,
  strength52w: null,
};

function cashCurrency(nativeCurrency: string | null): string {
  const code = nativeCurrency?.trim().toUpperCase() ?? "";
  return code.length === 3 ? code : "EUR";
}

/**
 * Manual Bargeld with no cash holding. Konten already shows the Istwerte net.
 * Anlagen and Übersicht use the same book, so the net has to be a cash row.
 * A bank snapshot or an existing holding stays the balance. Connected cash
 * is left out.
 */
export function bookingCashFleetRows(
  accounts: readonly BookingCashAccount[],
  heldCashAccountIds: ReadonlySet<string>,
): FleetRow[] {
  const rows: FleetRow[] = [];
  for (const account of accounts) {
    if (heldCashAccountIds.has(account.id)) continue;
    if (account.accountType !== "bank_cash") continue;
    const value = accountListDisplayValue({
      accountType: account.accountType,
      holdingsValue: 0,
      positionCount: 0,
      actualsNet: account.actualsNet,
      actualsCount: account.actualsCount,
      connectionStatus: account.connectionStatus,
      hasBankLink: account.hasBankLink,
    });
    if (!Number.isFinite(value) || Math.abs(value) <= POSITION_QTY_EPSILON) {
      continue;
    }
    const currency = cashCurrency(account.nativeCurrency);
    rows.push({
      id: `${BOOKING_CASH_FLEET_ID_PREFIX}${account.id}`,
      symbol: currency,
      name: null,
      accountId: account.id,
      accountName: account.name,
      accountColor: accountTypeAccentColor(account.accountType),
      ownerLabel: account.ownerLabel,
      assetClass: "cash",
      currency,
      quantity: value,
      avgCost: 1,
      costBasis: value,
      // Native cost. enrichHolding converts with the same FX rate as quantity.
      costBasisBase: null,
      lastPrice: 1,
      lastPriceNative: 1,
      marketValue: value,
      unrealizedPnl: 0,
      unrealizedPct: 0,
      sharePnl: 0,
      lastPurchaseDate: account.lastActualsDate,
      dayChangePct: null,
      weightPct: null,
      sector: null,
      roic: null,
      ev: null,
      ebitda: null,
      notes: null,
      pricingTicker: null,
      instrumentIsin: null,
      instrumentWkn: null,
      priceFeedStatus: "na",
      priceUpdatedAt: null,
      momentum: QUIET_MOMENTUM,
      sparklineCloses: [],
    });
  }
  return rows;
}

/**
 * Manual Bargeld with a cash holding: the first cash row of that account
 * carries the shared Bargeld balance (logbook + bookings) so Konten, net
 * worth and allocation match the card. Other cash rows of the account are
 * folded into it. Never clamped; a negative balance stays a row.
 */
export function applyHeldCashBalances(
  rows: readonly FleetRow[],
  heldBalances: ReadonlyMap<string, number>,
): FleetRow[] {
  if (heldBalances.size === 0) return [...rows];
  const done = new Set<string>();
  const out: FleetRow[] = [];
  for (const row of rows) {
    const balance =
      row.assetClass === "cash" ? heldBalances.get(row.accountId) : undefined;
    if (balance === undefined) {
      out.push(row);
      continue;
    }
    if (done.has(row.accountId)) continue;
    done.add(row.accountId);
    if (Math.abs(balance) <= POSITION_QTY_EPSILON) continue;
    out.push({
      ...row,
      quantity: balance,
      costBasis: balance,
      costBasisBase: null,
      lastPrice: 1,
      lastPriceNative: 1,
      marketValue: balance,
      unrealizedPnl: 0,
      unrealizedPct: 0,
    });
  }
  return out;
}
