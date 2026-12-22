import {
  DEFAULT_PORTFOLIO_BASE,
  FxRateMissingError,
} from "@/lib/captain/fx/fx-shared";

export type HistoricalFxQuoteLike = { rate: number; source?: string };

export type TransactionBaseAmounts = {
  currency: string;
  fxRate: number;
  amountNative: number;
  amountBase: number;
  feeBase: number;
  taxBase: number;
};

/** True when trade currency differs from portfolio base (FX was/will be locked). */
export function logbookTradeUsesLockedFx(
  tradeCurrency: string | null | undefined,
  portfolioBase: string = DEFAULT_PORTFOLIO_BASE,
): boolean {
  const c = (tradeCurrency ?? "").trim().toUpperCase();
  const b = (portfolioBase ?? DEFAULT_PORTFOLIO_BASE).trim().toUpperCase();
  return Boolean(c) && c !== b;
}

/** Format locked FX for form provenance (native → base). */
export function formatLockedFxRateLabel(
  fxRate: number | null | undefined,
  tradeCurrency: string,
  portfolioBase: string = DEFAULT_PORTFOLIO_BASE,
): string | null {
  if (!logbookTradeUsesLockedFx(tradeCurrency, portfolioBase)) return null;
  const rate =
    fxRate != null && Number.isFinite(fxRate) && fxRate > 0 ? fxRate : null;
  if (rate == null) return null;
  const c = tradeCurrency.trim().toUpperCase();
  const b = portfolioBase.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const formatted =
    rate >= 100
      ? rate.toFixed(2)
      : rate >= 1
        ? rate.toFixed(4)
        : rate.toFixed(6);
  return `1 ${c} = ${formatted.replace(/\.?0+$/, "") || "0"} ${b}`;
}

/**
 * Structured base-currency settlement for the logbook impact preview rail.
 * Surfaces locked trade-date FX (native → portfolio base) when editing non-base trades.
 */
export type LogbookFxSettlementPreview = {
  applies: boolean;
  fxRate: number | null;
  fxRateLabel: string | null;
  amountBase: number | null;
  feeBase: number | null;
  taxBase: number | null;
  cashImpactBase: number | null;
};

function scaleByFx(
  value: number | null | undefined,
  fxRate: number,
): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value * fxRate;
}

/**
 * When trade currency ≠ portfolio base, surface native→base settlement.
 * Rate may be null on create (convert-on-save); base amounts only when rate known.
 */
export function buildLogbookFxSettlementPreview(input: {
  currency: string;
  portfolioBase?: string;
  estAmount: number | null;
  fee: number;
  tax: number;
  cashImpact: number | null;
  fxRate?: number | null;
}): LogbookFxSettlementPreview {
  const base =
    (input.portfolioBase ?? DEFAULT_PORTFOLIO_BASE).trim().toUpperCase() ||
    DEFAULT_PORTFOLIO_BASE;
  const currency = input.currency.trim().toUpperCase() || base;
  const applies = logbookTradeUsesLockedFx(currency, base);
  if (!applies) {
    return {
      applies: false,
      fxRate: null,
      fxRateLabel: null,
      amountBase: null,
      feeBase: null,
      taxBase: null,
      cashImpactBase: null,
    };
  }

  const rate =
    input.fxRate != null && Number.isFinite(input.fxRate) && input.fxRate > 0
      ? input.fxRate
      : null;
  const fxRateLabel = formatLockedFxRateLabel(rate, currency, base);

  return {
    applies: true,
    fxRate: rate,
    fxRateLabel,
    amountBase: rate != null ? scaleByFx(input.estAmount, rate) : null,
    feeBase: rate != null && input.fee > 0 ? scaleByFx(input.fee, rate) : null,
    taxBase: rate != null && input.tax > 0 ? scaleByFx(input.tax, rate) : null,
    cashImpactBase: rate != null ? scaleByFx(input.cashImpact, rate) : null,
  };
}

/** BTC exchange opening balance — form amounts are already portfolio base. */
export function resolveBtcExchangeOpeningBaseAmounts(input: {
  baseCurrency: string;
  amountBase: number;
  fee?: number;
  tax?: number;
}): TransactionBaseAmounts {
  const base =
    input.baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const amount = Math.abs(input.amountBase);
  const fee = input.fee ?? 0;
  const tax = input.tax ?? 0;
  return {
    currency: base,
    fxRate: 1,
    amountNative: amount,
    amountBase: amount,
    feeBase: fee,
    taxBase: tax,
  };
}

/**
 * Resolve FX and base-denominated amounts for a transaction write.
 * Throws FxRateMissingError when no rate exists — never books native as base.
 */
export async function resolveTransactionBaseAmounts(input: {
  currency: string;
  transactionDate: string;
  amountNative: number;
  fee?: number;
  tax?: number;
  fxRate?: number | null;
  baseCurrency?: string;
  getHistoricalFxRate: (
    from: string,
    to: string,
    date: string,
  ) => Promise<number | HistoricalFxQuoteLike>;
}): Promise<TransactionBaseAmounts> {
  const base = (input.baseCurrency ?? DEFAULT_PORTFOLIO_BASE).toUpperCase();
  const currency = input.currency.trim().toUpperCase() || base;
  const fee = input.fee ?? 0;
  const tax = input.tax ?? 0;

  if (currency === base) {
    return {
      currency: base,
      fxRate: 1,
      amountNative: input.amountNative,
      amountBase: input.amountNative,
      feeBase: fee,
      taxBase: tax,
    };
  }

  let fxRate: number;
  if (input.fxRate != null && input.fxRate > 0) {
    fxRate = input.fxRate;
  } else {
    const looked = await input.getHistoricalFxRate(
      currency,
      base,
      input.transactionDate,
    );
    const quote = typeof looked === "number" ? { rate: looked } : looked;
    if (
      quote.source === "missing" ||
      !Number.isFinite(quote.rate) ||
      quote.rate <= 0
    ) {
      throw new FxRateMissingError(currency, base, input.transactionDate);
    }
    fxRate = quote.rate;
  }

  return {
    currency,
    fxRate,
    amountNative: input.amountNative,
    amountBase: input.amountNative * fxRate,
    feeBase: fee * fxRate,
    taxBase: tax * fxRate,
  };
}
