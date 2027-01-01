import { isBtcExchangeAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
  formatQty,
} from "@/lib/captain/core/formatters";
import type { TransactionType } from "@/lib/captain/core/types";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { numberFormatLocale } from "@/lib/i18n/config";

export { isBtcExchangeAccountType };

export function isBtcExchangeOpeningBalanceForm(
  accountType: string | null | undefined,
  transactionType: TransactionType | string,
  symbol: string,
): boolean {
  return (
    isBtcExchangeAccountType(accountType) &&
    transactionType === "opening_balance" &&
    symbol.trim().toUpperCase() === "BTC"
  );
}

export function btcOpeningQuantityLabel(): string {
  return "BTC amount";
}

export function btcOpeningPriceLabel(
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const code = baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  return `Price per BTC (${code})`;
}

export function btcOpeningTotalLabel(
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const code = baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  return `Total paid (${code})`;
}

export function btcOpeningFinancialsHint(
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const code = baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  return `Fill two fields — the third is calculated. Amounts in ${code}`;
}

export function btcOpeningBaseCurrencyHint(
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const code = baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  return `Amounts in ${code}`;
}

export function btcOpeningPreviewFooter(): string {
  return "Sets the BTC holding and cost — not a cash deposit";
}

/** Force portfolio base on submit — price and amount fields are base-denominated. */
export function normalizeBtcExchangeOpeningSubmitValues<
  T extends {
    currency: string;
    transactionType: TransactionType | string;
    symbol: string;
  },
>(values: T, accountType: string | null | undefined, baseCurrency: string): T {
  if (
    !isBtcExchangeOpeningBalanceForm(
      accountType,
      values.transactionType,
      values.symbol,
    )
  ) {
    return values;
  }
  const base = baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  return { ...values, symbol: "BTC", currency: base };
}

export function formatBtcQuantityAsSats(
  btc: number | null | undefined,
  formatLocale: string,
): string | null {
  if (btc == null || !Number.isFinite(btc) || btc <= 0) return null;
  const sats = Math.round(btc * 1e8);
  return `${new Intl.NumberFormat(numberFormatLocale(formatLocale), { maximumFractionDigits: 0 }).format(sats)} sats`;
}

export function formatBtcOpeningPreviewRows(input: {
  quantity: number | null;
  price: number | null;
  total: number | null;
  baseCurrency: string;
  formatLocale?: string;
}): {
  quantity: string;
  price: string;
  total: string;
  sats: string | null;
} {
  const code =
    input.baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const formatLocale = input.formatLocale ?? DEFAULT_FORMAT_LOCALE;
  return {
    quantity:
      input.quantity != null
        ? `${formatQty(input.quantity, formatLocale)} BTC`
        : "—",
    price:
      input.price != null
        ? formatMoney(input.price, code, true, formatLocale)
        : "—",
    total:
      input.total != null
        ? formatMoney(input.total, code, true, formatLocale)
        : "—",
    sats: formatBtcQuantityAsSats(input.quantity, formatLocale),
  };
}

/** Display price/total in portfolio base when editing legacy foreign-currency rows. */
export function btcOpeningBasePriceFromRow(input: {
  quantity: number;
  amountBase: number;
  storedPrice: number | null;
  rowCurrency: string;
  baseCurrency: string;
}): number | null {
  const base =
    input.baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const rowCurrency = input.rowCurrency.trim().toUpperCase() || base;
  const absQty = Math.abs(input.quantity);
  if (absQty <= 0) return input.storedPrice;

  if (rowCurrency === base) {
    return input.storedPrice;
  }

  const baseAmount = Math.abs(input.amountBase);
  return baseAmount / absQty;
}
