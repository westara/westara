/**
 * Display-only labels for Übersicht “Letzte Transaktionen”.
 * Stored symbols, names, quantities, and prices stay unchanged.
 */

import { formatHoldingLegendParts } from "@/lib/captain/bridge/bridge-allocation-legend-shared";
import {
  displayCfdBookSymbol,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import {
  formatMoney,
  formatQty,
  formatSignedMoney,
} from "@/lib/captain/core/formatters";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

/**
 * Session and venue suffixes stripped for display.
 * Share-class marks (BRK.B) are not in this set.
 */
const TRADE_DISPLAY_SUFFIXES = new Set([
  "RTH",
  "EXT",
  "PRE",
  "POST",
  "AH",
  "DE",
  "PA",
  "AS",
  "MI",
  "SW",
  "L",
  "TO",
  "V",
  "HK",
  "AX",
  "T",
  "MX",
  "SA",
  "VI",
  "BR",
  "MC",
  "IR",
  "ST",
  "HE",
  "CO",
  "OL",
  "LS",
  "IS",
  "F",
  "BE",
  "DU",
  "HM",
  "HA",
  "MU",
  "SG",
  "US",
  "NE",
  "PR",
  "WA",
  "VX",
  "PK",
  "XETRA",
  "XETR",
  "NASDAQ",
  "NYSE",
  "AMEX",
  "LSE",
  "FRA",
  "ETR",
  "AMS",
]);

const BTC_DISPLAY_TICKERS = new Set(["BTC", "XBT", "BITCOIN"]);

/** Narrow no-break space (U+202F) between a figure and its currency sign. */
export const TRADE_NARROW_NBSP = "\u202F";

/**
 * Ticker for the row. `MSTR.RTH` and `MSTR` show as the same instrument.
 * Does not write the stored symbol.
 */
export function displayTradeTicker(symbol: string): string {
  // Two coins, two tickers: BLAKE2b (BTCB2) is XBT, SHA-256 aliases are BTC.
  if (isXbtForkSymbol(symbol)) return "XBT";
  if (isBtcSymbol(symbol)) return "BTC";
  let core = displayCfdBookSymbol(symbol).trim();
  for (let i = 0; i < 3; i++) {
    const dot = core.lastIndexOf(".");
    if (dot <= 0) break;
    const suffix = core.slice(dot + 1).toUpperCase();
    if (!TRADE_DISPLAY_SUFFIXES.has(suffix)) break;
    core = core.slice(0, dot);
  }
  return core.toUpperCase();
}

/**
 * Muted ticker plus the same short name the Allokation card uses.
 * “MSTR” + “Strategy”. The name is omitted when it only repeats the ticker.
 */
export function formatBridgeTradeInstrument(
  symbol: string,
  name: string | null | undefined,
): { ticker: string; name: string | null } {
  const ticker = displayTradeTicker(symbol);
  const parts = formatHoldingLegendParts(ticker, name);
  return { ticker: parts.ticker, name: parts.rest };
}

/** BTC lots read as BTC. Other instruments use the localized share unit. */
export function bridgeTradeQuantityUnit(
  symbol: string,
  sharesLabel: string,
): string {
  const ticker = displayTradeTicker(symbol);
  if (BTC_DISPLAY_TICKERS.has(ticker)) return "BTC";
  return sharesLabel.replace(/[ \t\r\n]+/g, " ").trim();
}

function trimLabel(value: string | null | undefined): string {
  return value?.replace(/[ \t\r\n]+/g, " ").trim() ?? "";
}

/** Space before € / $ becomes a narrow no-break space. Digits stay as formatted. */
export function withNarrowCurrencySpace(formatted: string): string {
  return formatted
    .replace(
      /[\u0020\u00A0\u2007\u2009]+(?=(?:€|\$|£|¥|₿|US\$))/g,
      TRADE_NARROW_NBSP,
    )
    .replace(
      /((?:€|\$|£|¥|₿|US\$))[\u0020\u00A0\u2007\u2009]+/g,
      `$1${TRADE_NARROW_NBSP}`,
    );
}

export function formatBridgeTradeQuantityLabel(input: {
  quantity: number | null | undefined;
  unit: string;
  formatLocale: string;
}): string | null {
  const quantity = input.quantity;
  if (quantity == null || !Number.isFinite(quantity) || quantity === 0) {
    return null;
  }
  const figure = formatQty(Math.abs(quantity), input.formatLocale);
  if (!figure || figure === "—") return null;
  const unit = trimLabel(input.unit);
  return unit ? `${figure} ${unit}` : figure;
}

export function formatBridgeTradePriceLabel(input: {
  price: number | null | undefined;
  currency?: string | null;
  formatLocale: string;
}): string | null {
  const price = input.price;
  if (price == null || !Number.isFinite(price) || price <= 0) return null;
  const currency = input.currency?.trim() || "EUR";
  return withNarrowCurrencySpace(
    formatMoney(Math.abs(price), currency, true, input.formatLocale),
  );
}

/** Signed cash effect. Buys keep the minus. The € is full size in the UI face. */
export function formatBridgeTradeAmountLabel(
  amount: number,
  currency: string,
  formatLocale: string,
): string {
  if (!Number.isFinite(amount)) return "—";
  return withNarrowCurrencySpace(
    formatSignedMoney(amount, currency.trim() || "EUR", formatLocale),
  );
}

/**
 * “Kauf · 10 Stk à 1.763,00 € · eToro · 07.10.2026”.
 * Quantity and price drop out when the caller has neither.
 */
export function formatBridgeTradeSubline(input: {
  typeLabel: string;
  quantityLabel?: string | null;
  priceLabel?: string | null;
  atLabel?: string | null;
  personLabel?: string | null;
  brokerLabel?: string | null;
  dateLabel?: string | null;
}): string {
  const quantityLabel = trimLabel(input.quantityLabel);
  const priceLabel = trimLabel(input.priceLabel);
  const atLabel = trimLabel(input.atLabel) || "à";
  const qtyPrice =
    quantityLabel && priceLabel
      ? `${quantityLabel} ${atLabel} ${priceLabel}`
      : quantityLabel || priceLabel;

  return [
    trimLabel(input.typeLabel),
    qtyPrice,
    trimLabel(input.personLabel),
    trimLabel(input.brokerLabel),
    trimLabel(input.dateLabel),
  ]
    .filter(Boolean)
    .join(" · ");
}
