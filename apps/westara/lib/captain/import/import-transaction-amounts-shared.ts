/**
 * Pure resolution of native amount / base amount / FX for logbook import rows.
 * Keeps Westara re-export (Amount + Amount EUR + FX Rate) and broker CSVs aligned.
 */

import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export type ResolveImportTransactionAmountsInput = {
  amount: number | null | undefined;
  amountEurCol: number | null | undefined;
  fxParsed: number | null | undefined;
  quantity: number;
  price: number | null | undefined;
  currency: string;
  /** Portfolio base currency (default EUR). */
  baseCurrency?: string;
};

export type ResolveImportTransactionAmountsResult = {
  /** Native cash in trade currency. */
  amount: number;
  /** Portfolio-base amount (column name amount_eur historically). */
  amountEur: number;
  fxRate: number;
  /**
   * When true, persist should re-resolve historical FX as of trade date
   * (fxRate is a sentinel 1 with non-base currency).
   */
  needsHistoricalFx: boolean;
};

/**
 * True when persist must look up a trade-date rate.
 * A non-base row with no rate, or with the sentinel rate 1, is not booked
 * until a real rate exists. An explicit rate other than 1 is the booked rate.
 * Static fallback quotes are not a substitute.
 */
export function transactionNeedsHistoricalFxLookup(
  tx: { currency?: string | null; fxRate?: number | null },
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
): boolean {
  const currency = String(tx.currency ?? baseCurrency).toUpperCase();
  return currency !== baseCurrency && (tx.fxRate == null || tx.fxRate === 1);
}

/**
 * Resolve import amount + FX from CSV/workbook columns.
 * Prefer explicit FX Rate; derive from Amount + Amount EUR when both present;
 * otherwise leave needsHistoricalFx for non-base currencies without FX.
 */
export function resolveImportTransactionAmounts(
  input: ResolveImportTransactionAmountsInput,
): ResolveImportTransactionAmountsResult {
  const base =
    (input.baseCurrency ?? DEFAULT_PORTFOLIO_BASE).trim().toUpperCase() ||
    DEFAULT_PORTFOLIO_BASE;
  const currency = (input.currency || base).trim().toUpperCase() || base;
  const isBase = currency === base;

  const nativeFromQtyPrice =
    Number.isFinite(input.quantity) &&
    input.price != null &&
    Number.isFinite(input.price)
      ? input.quantity * input.price
      : null;

  const amount =
    input.amount != null && Number.isFinite(input.amount)
      ? input.amount
      : (nativeFromQtyPrice ?? 0);

  const amountEurCol =
    input.amountEurCol != null && Number.isFinite(input.amountEurCol)
      ? input.amountEurCol
      : null;
  const fxParsed =
    input.fxParsed != null &&
    Number.isFinite(input.fxParsed) &&
    input.fxParsed > 0
      ? input.fxParsed
      : null;

  if (isBase) {
    const amountEur = amountEurCol ?? amount;
    return {
      amount,
      amountEur,
      fxRate: 1,
      needsHistoricalFx: false,
    };
  }

  if (fxParsed != null) {
    const amountEur = amountEurCol != null ? amountEurCol : amount * fxParsed;
    return {
      amount,
      amountEur,
      fxRate: fxParsed,
      needsHistoricalFx: false,
    };
  }

  if (
    amountEurCol != null &&
    Math.abs(amount) > 0 &&
    Math.abs(amountEurCol) > 0
  ) {
    const derived = Math.abs(amountEurCol) / Math.abs(amount);
    return {
      amount,
      amountEur: amountEurCol,
      fxRate: derived,
      needsHistoricalFx: false,
    };
  }

  // Non-base, no usable FX: leave fxRate=1 so import-persist re-resolves by date.
  return {
    amount,
    amountEur: amountEurCol ?? amount,
    fxRate: 1,
    needsHistoricalFx: true,
  };
}
