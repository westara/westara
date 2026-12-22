/**
 * Multi-sheet import template — one example row per supported tab (logbook is primary).
 * Emitted as westara.import JSON.
 */

import {
  encodeWestaraImportDocument,
  isWestaraImportDocument,
} from "@/lib/captain/import/westara-import-document-shared";

export const TEMPLATE_CASH_EUR = 5_000;
export const TEMPLATE_BTC_VALUE_EUR = 32_500;
/** US equity row — required for Radar E2E (BTC/cash alone are not scannable). */
export const TEMPLATE_EQUITY_VALUE_EUR = 1_500;
/**
 * Declared USD→EUR on the template buy (native amount × this rate).
 * A fresh database has no trade-date USD rate. The static fallback is not a
 * bookable rate, so the row must carry its own rate or the buy is skipped
 * and Radar has no equity.
 */
export const TEMPLATE_USD_EUR_FX = 0.92;
export const TEMPLATE_AUM_EUR =
  TEMPLATE_CASH_EUR + TEMPLATE_BTC_VALUE_EUR + TEMPLATE_EQUITY_VALUE_EUR;
export const TEMPLATE_HOLDINGS_COUNT = 3;
export const TEMPLATE_TRANSACTIONS_COUNT = 3;

export const TEMPLATE_ACCOUNT_NAMES = ["Brokerage", "Bank Cash"] as const;

export function buildWestaraImportTemplate(): ArrayBuffer {
  return encodeWestaraImportDocument({
    Accounts: [
      {
        Name: "Brokerage",
        Type: "Bank Portfolio",
        Owner: "Primary",
        Currency: "EUR",
      },
      {
        Name: "Bank Cash",
        Type: "Bank Cash",
        Owner: "Primary",
        Currency: "EUR",
      },
    ],
    Holdings: [
      {
        Symbol: "AAPL",
        Name: "Apple Inc.",
        Account: "Brokerage",
        Qty: 10,
        "Avg Cost": 150,
        "Last Price": 150,
        "Market Value": TEMPLATE_EQUITY_VALUE_EUR,
        "Asset Class": "us_equity",
        Score: 65,
      },
      {
        Symbol: "BTC",
        Name: "Bitcoin",
        Account: "Brokerage",
        Qty: 0.5,
        "Avg Cost": 42000,
        "Last Price": 65000,
        "Market Value": TEMPLATE_BTC_VALUE_EUR,
        "Asset Class": "bitcoin",
        Score: 70,
      },
      {
        Symbol: "EUR",
        Name: "Cash",
        Account: "Bank Cash",
        Qty: TEMPLATE_CASH_EUR,
        "Avg Cost": 1,
        "Last Price": 1,
        "Market Value": TEMPLATE_CASH_EUR,
        "Asset Class": "cash",
      },
    ],
    Transactions: [
      {
        Date: "2026-01-15",
        Account: "Brokerage",
        Symbol: "AAPL",
        Name: "Apple Inc.",
        Type: "Buy",
        Qty: 10,
        Price: 150,
        Amount: TEMPLATE_EQUITY_VALUE_EUR,
        Fee: 1,
        Tax: 0,
        Exchange: "NASDAQ",
        Currency: "USD",
        "FX Rate": TEMPLATE_USD_EUR_FX,
      },
      {
        Date: "2026-01-10",
        Account: "Brokerage",
        Symbol: "BTC",
        Name: "Bitcoin",
        Type: "Buy",
        Qty: 0.5,
        Price: 42000,
        Amount: 21000,
        Fee: 5,
        Tax: 0,
        Exchange: "Kraken",
        Currency: "EUR",
      },
      {
        Date: "2026-01-01",
        Account: "Bank Cash",
        Symbol: "EUR",
        Name: "Cash",
        Type: "Opening Balance",
        Qty: TEMPLATE_CASH_EUR,
        Price: 1,
        Amount: TEMPLATE_CASH_EUR,
        Fee: 0,
        Tax: 0,
        Exchange: "",
        Currency: "EUR",
      },
    ],
    Budget: [
      {
        Year: 2026,
        Month: 1,
        Category: "Investing",
        Planned: 2000,
        Actual: 1850,
      },
    ],
    AUM: [
      {
        Date: "2026-01-31",
        "Total AUM": TEMPLATE_AUM_EUR,
        "Day Change": 120,
        "BTC %":
          Math.round((TEMPLATE_BTC_VALUE_EUR / TEMPLATE_AUM_EUR) * 1000) / 10,
      },
    ],
    "Year-end AUM": [
      {
        Year: 2022,
        Stocks: 0,
        BTC: 18_000,
        Cash: 3_000,
        "Tax Refund": 0,
        "Total AUM": 21_000,
      },
      {
        Year: 2023,
        Stocks: 0,
        BTC: 22_000,
        Cash: 3_500,
        "Tax Refund": 500,
        "Total AUM": 26_000,
      },
      {
        Year: 2024,
        Stocks: 0,
        BTC: 28_000,
        Cash: 4_500,
        "Tax Refund": 0,
        "Total AUM": 32_500,
      },
      {
        Year: 2025,
        Stocks: TEMPLATE_EQUITY_VALUE_EUR,
        BTC: TEMPLATE_BTC_VALUE_EUR,
        Cash: TEMPLATE_CASH_EUR,
        "Tax Refund": 0,
        "Total AUM": TEMPLATE_AUM_EUR,
      },
    ],
  });
}

/** True when buffer is a valid multi-sheet Westara import JSON document. */
export function isValidWestaraImportBuffer(
  buffer: ArrayBuffer | Uint8Array,
): boolean {
  const ab =
    buffer instanceof Uint8Array
      ? buffer.buffer.slice(
          buffer.byteOffset,
          buffer.byteOffset + buffer.byteLength,
        )
      : buffer;
  return isWestaraImportDocument(ab as ArrayBuffer);
}
