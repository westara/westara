/** Import parser column keys and row/cell helpers (moved from import-parser.ts). */

import { mapAccountType } from "@/lib/captain/accounts/accounts-settings-shared";
import type {
  AccountType,
  ImportIssueSeverity,
  ImportValidationError,
  MomentumSignal,
} from "@/lib/captain/core/types";
import {
  importCellString,
  pickImportRowValue,
} from "@/lib/captain/import/import-parser-shared";

// ─── Sheet aliases (workbook tabs + common variants) ──────────────────────

export const TAB_ALIASES = {
  accounts: ["accounts", "account"],
  holdings: ["holdings", "holding", "portfolio"],
  transactions: [
    "transactions",
    "transaction",
    "log",
    "logbook",
    "transaction log",
  ],
  closed: ["closed", "closed positions", "closed position"],
  dividends: ["dividends", "dividend"],
  budget: ["budget"],
  aum: ["aum", "aum summary", "summary", "aum summary "],
  momentum: ["momentum", "signals"],
} as const;

// ─── Column keys per workbook spec ────────────────────────────────────────────

export const COL = {
  account: ["Account", "account", "Account Name"],
  name: [
    "Name",
    "name",
    "Security Name",
    "Security",
    "Wertpapier",
    "Bezeichnung",
    "Wertpapierbezeichnung",
  ],
  symbol: ["Symbol", "symbol", "Ticker", "Kürzel"],
  isin: ["ISIN", "isin", "Isin"],
  wkn: ["WKN", "wkn", "Wkn", "Wertpapierkennnummer"],
  type: [
    "Type",
    "type",
    "Transaction Type",
    "Typ",
    "Art",
    "Transaktionstyp",
    "Vorgang",
    "Geschäftsart",
  ],
  owner: ["Owner", "owner"],
  currency: ["Currency", "currency", "CCY", "Währung"],
  qty: ["Qty", "Quantity", "quantity", "Shares", "StückNominal"],
  avgCost: ["Avg Cost", "AvgCost", "Average Cost", "avg_cost"],
  costBasis: ["Cost Basis", "CostBasis", "cost_basis"],
  lastPrice: ["Last Price", "LastPrice", "last_price", "Price"],
  marketValue: ["Market Value", "MarketValue", "market_value", "Value"],
  unrealizedPnl: [
    "Unrealized P&L",
    "Unrealized PnL",
    "Unrealized P/L",
    "unrealized_pnl",
  ],
  unrealizedPct: ["Unrealized %", "Unrealized Pct", "unrealized_pct"],
  weightPct: ["Weight %", "Weight", "weight_pct"],
  sector: ["Sector", "sector"],
  roic: ["ROIC", "roic"],
  ev: ["EV", "ev"],
  ebitda: ["EBITDA", "ebitda"],
  notes: ["Notes", "notes", "Comment"],
  externalRef: [
    "External Ref",
    "ExternalRef",
    "external_ref",
    "Position ID",
    "PositionID",
    "position_id",
    "Order ID",
    "OrderID",
    "order_id",
    "Transaction ID",
    "TransactionID",
    "transaction_id",
    "Reference",
    "Ref",
    "Auftragsnummer",
    "Auftrags-Nr.",
    "Auftrags-Nr",
    "Auftrags Nr.",
    "Ordernummer",
  ],
  exchange: [
    "Exchange",
    "exchange",
    "Börse",
    "Boerse",
    "Venue",
    "Market",
    "Bourse",
  ],
  date: ["Date", "date", "Transaction Date"],
  price: ["Price", "price", "Unit Price", "Ausfkurs"],
  amount: [
    "Amount",
    "amount",
    "Total",
    "Kurswert",
    "Act.Amount",
    // Prefer native "Amount" when both exist; "Amount EUR" is Westara export base.
  ],
  /** Portfolio-base amount from Westara logbook export (optional). */
  amountEur: [
    "Amount Base",
    "Amount EUR",
    "Amount Eur",
    "amount_eur",
    "Amount (EUR)",
    "Amount (Base)",
  ],
  fee: ["Fee", "fee", "Fees", "Gebühr", "Gebuehr", "Spesen"],
  tax: [
    "Tax",
    "tax",
    "Withholding Tax",
    "Withholding",
    "withholding_tax",
    "Quellensteuer",
    "Kapitalertragsteuer",
    "KESt",
    "Abgeltungssteuer",
    "Steuer",
    "Steuern",
    "Steuern in EUR",
  ],
  fx: ["FX", "Fx Rate", "fx_rate", "FX Rate", "FxRate"],
  openDate: ["Open Date", "OpenDate", "open_date"],
  closeDate: ["Close Date", "CloseDate", "close_date"],
  openPrice: ["Open Price", "OpenPrice", "open_price"],
  closePrice: ["Close Price", "ClosePrice", "close_price"],
  proceeds: ["Proceeds", "proceeds"],
  realizedPnl: ["Realized P&L", "Realized PnL", "Realized P/L", "realized_pnl"],
  realizedPct: ["Realized %", "realized_pct"],
  holdingDays: ["Holding Days", "HoldingDays", "holding_days"],
  paymentDate: ["Payment Date", "PaymentDate", "payment_date", "Date"],
  withholdingTax: ["Withholding Tax", "Withholding", "withholding_tax"],
  year: ["Year", "year"],
  month: ["Month", "month"],
  category: ["Category", "category"],
  planned: ["Planned", "planned", "Budget"],
  actual: ["Actual", "actual", "Spent"],
  totalAum: ["Total AUM", "TotalAUM", "AUM", "total_aum"],
  dayChange: ["Day Change", "DayChange", "day_change"],
  dayChangePct: ["Day Change %", "Day Change Pct", "day_change_pct"],
  btcWeight: ["BTC %", "BTC Weight", "btc_weight", "BTC % Weight"],
  assetClass: ["Asset Class", "AssetClass", "asset_class", "Class"],
  /** eToro "Asset type". Not the buy/sell Type column. */
  assetType: ["Asset Type", "Asset type"],
  rsi: ["RSI", "RSI_14", "rsi_14"],
  macd: ["MACD", "macd"],
  macdSignal: ["MACD Signal", "macd_signal"],
  macdHistogram: ["MACD Histogram", "macd_histogram"],
  strength52w: ["52w Strength", "52w", "strength_52w", "52 Week Strength"],
  score: ["Score", "Momentum", "composite_score", "Momentum Score"],
} as const;

// ─── Utilities (pure helpers live in import-parser-shared) ────────────────

export function normalizeTab(name: string) {
  return name.trim().toLowerCase();
}

export function findSheet(
  sheetNames: readonly string[],
  keys: readonly string[],
): string | undefined {
  return sheetNames.find((name) => keys.includes(normalizeTab(name)));
}

export function sheetToRows(
  sheets: Record<string, Record<string, unknown>[]>,
  sheetName?: string,
): Record<string, unknown>[] {
  if (!sheetName) return [];
  return sheets[sheetName] ?? [];
}

export const pick = pickImportRowValue;
export const str = importCellString;

export function transactionSecurityName(
  nameRaw: string | undefined,
  symbol: string,
  inferredFrom?: string,
): string | undefined {
  const name = (nameRaw?.trim() || inferredFrom?.trim() || "").trim();
  if (!name) return undefined;
  if (name.toUpperCase() === symbol.toUpperCase()) return undefined;
  return name;
}

export function scoreToSignal(score: number): MomentumSignal {
  if (score >= 70) return "strong";
  if (score >= 40) return "neutral";
  return "weak";
}

export function inferAccountMeta(name: string): {
  accountType: AccountType;
  ownerLabel?: string;
} {
  return { accountType: mapAccountType(undefined, name) };
}

export function isEmptyRow(row: Record<string, unknown>) {
  return Object.values(row).every((v) => v == null || String(v).trim() === "");
}

export function pushImportError(
  errors: ImportValidationError[],
  error: Omit<ImportValidationError, "severity" | "fix"> & {
    severity?: ImportIssueSeverity;
    fix?: string;
  },
) {
  errors.push({
    ...error,
    severity:
      error.severity ??
      (error.tab.toLowerCase().includes("holding") ? "blocking" : "warning"),
  });
}

// ─── Parse multi-sheet import JSON document ────────────────────────────────
