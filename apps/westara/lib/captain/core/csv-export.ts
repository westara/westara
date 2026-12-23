/** Client-safe CSV builders and download helper — no database imports. */

import { formatAccountPositionsColumn } from "@/lib/captain/accounts/accounts-positions-format-shared";
import { accountListEventsCount } from "@/lib/captain/accounts/accounts-settings-shared";
import { displayFleetHoldingNotes } from "@/lib/captain/fleet/fleet-consolidation-shared";
import {
  formatLogbookExportNumber,
  formatLogbookExportType,
  LOGBOOK_CSV_HEADERS,
  type LogbookCsvExportRow,
  toLogbookCsvExportRow,
} from "@/lib/captain/reports/logbook-export-shared";

const CSV_FORMULA_LEAD = /^[=+\-@\t\r]/;
const CSV_PLAIN_SIGNED_NUMBER = /^[-+][\d.,\s]*%?$/;

/** Prefix `'` so spreadsheets don't evaluate user text as a formula. */
export function neutralizeCsvFormula(value: string): string {
  if (!CSV_FORMULA_LEAD.test(value)) return value;
  if (CSV_PLAIN_SIGNED_NUMBER.test(value)) return value;
  return `'${value}`;
}

export function csvCell(value: string | number | null | undefined): string {
  if (value == null) return '""';
  const text =
    typeof value === "number" ? String(value) : neutralizeCsvFormula(value);
  return `"${text.replace(/"/g, '""')}"`;
}

/** UTF-8 BOM so Excel (DE/EN) opens special characters correctly. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type FleetCsvRow = {
  symbol: string;
  name: string | null;
  accountName: string;
  assetClass: string;
  quantity: number;
  avgCost: number | null;
  lastPurchaseDate: string | null;
  sharePnl: number | null;
  costBasis: number | null;
  lastPrice: number | null;
  dayChangePct: number | null;
  marketValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPct: number | null;
  weightPct: number | null;
  sector: string | null;
  roic: number | null;
  ev: number | null;
  ebitda: number | null;
  notes: string | null;
  momentum: {
    score: number | null;
    signal: string | null;
  };
};

export type AccountsCsvRow = {
  name: string;
  accountType: string;
  ownerLabel: string | null;
  nativeCurrency: string;
  institutionName: string | null;
  positionCount: number;
  btcQuantity?: number;
  xbtQuantity?: number;
  network?: string | null;
  transactionCount: number;
  actualsCount?: number;
  totalValue: number;
  /** Loan with no known Restschuld — export a blank Wert instead of 0. */
  loanBalanceKnown?: boolean;
  /** Bank account with bookings but no balance: blank as well. */
  balanceMissing?: unknown;
  cashValue: number;
  equitiesValue: number;
  btcValue: number;
  isActive: boolean;
};

/** Accounts hub CSV — one row per broker/wallet with treasury split. */
export function accountsRowsToCsv(
  rows: AccountsCsvRow[],
  typeLabels: Record<string, string> = {},
): string {
  const headers = [
    "Account",
    "Type",
    "Owner",
    "Currency",
    "Institution",
    "Positions",
    "Events",
    "Total Value",
    "Cash",
    "Equities",
    "BTC",
    "Active",
  ];
  const lines = rows.map((row) =>
    [
      row.name,
      typeLabels[row.accountType] ?? row.accountType,
      row.ownerLabel ?? "",
      row.nativeCurrency,
      row.institutionName ?? "",
      formatAccountPositionsColumn({
        accountType: row.accountType,
        positionCount: row.positionCount,
        btcQuantity: row.btcQuantity ?? 0,
        xbtQuantity: row.xbtQuantity ?? 0,
        network: row.network,
      }),
      accountListEventsCount(row),
      row.loanBalanceKnown === false || row.balanceMissing
        ? ""
        : row.totalValue.toFixed(2),
      row.balanceMissing ? "" : row.cashValue.toFixed(2),
      row.equitiesValue.toFixed(2),
      row.btcValue.toFixed(2),
      row.isActive ? "yes" : "no",
    ]
      .map(csvCell)
      .join(","),
  );
  return [headers.join(","), ...lines].join("\n");
}

export function fleetRowsToCsv(rows: FleetCsvRow[]): string {
  const headers = [
    "Symbol",
    "Name",
    "Account",
    "Asset Class",
    "Quantity",
    "Avg Cost",
    "Last Purchase",
    "Share P&L",
    "Cost Basis",
    "Last Price",
    "Day %",
    "Market Value",
    "Unrealized P&L",
    "Unrealized %",
    "Weight %",
    "Sector",
    "ROIC",
    "EV",
    "EBITDA",
    "Momentum Score",
    "Momentum Signal",
    "Position notes",
  ];

  const lines = rows.map((row) =>
    [
      row.symbol,
      row.name ?? "",
      row.accountName,
      row.assetClass,
      row.quantity,
      row.avgCost?.toFixed(4) ?? "",
      row.lastPurchaseDate ?? "",
      row.sharePnl?.toFixed(2) ?? "",
      row.costBasis?.toFixed(2) ?? "",
      row.lastPrice?.toFixed(4) ?? "",
      row.dayChangePct?.toFixed(2) ?? "",
      row.marketValue?.toFixed(2) ?? "",
      row.unrealizedPnl?.toFixed(2) ?? "",
      row.unrealizedPct?.toFixed(2) ?? "",
      row.weightPct?.toFixed(2) ?? "",
      row.sector ?? "",
      row.roic?.toFixed(2) ?? "",
      row.ev?.toFixed(2) ?? "",
      row.ebitda?.toFixed(2) ?? "",
      row.momentum.score?.toFixed(2) ?? "",
      row.momentum.signal ?? "",
      displayFleetHoldingNotes(row.notes) ?? "",
    ]
      .map(csvCell)
      .join(","),
  );

  return [headers.join(","), ...lines].join("\n");
}

/** @deprecated Prefer LogbookCsvExportRow — kept for call-site typing. */
export type LogbookCsvRow = LogbookCsvExportRow;

/**
 * Reimport-stable logbook CSV.
 * Amount = native trade currency; Amount EUR = locked base; FX Rate frozen at trade date.
 */
export function logbookRowsToCsv(
  rows: Parameters<typeof toLogbookCsvExportRow>[0][],
): string {
  const lines = rows.map((raw) => {
    const row = toLogbookCsvExportRow(raw);
    return [
      row.id,
      row.transactionDate,
      row.accountName,
      row.symbol,
      row.name ?? "",
      formatLogbookExportType(row.transactionType),
      formatLogbookExportNumber(row.quantity, 8),
      formatLogbookExportNumber(row.price, 6),
      formatLogbookExportNumber(row.amount, 2, { fixed: true }),
      formatLogbookExportNumber(row.amountEur, 2, { fixed: true }),
      formatLogbookExportNumber(row.fxRate, 6),
      formatLogbookExportNumber(row.fee, 2, { fixed: true }),
      formatLogbookExportNumber(row.tax, 2, { fixed: true }),
      row.currency,
      row.exchange ?? "",
      row.externalRef?.trim() ?? "",
      row.notes ?? "",
    ]
      .map(csvCell)
      .join(",");
  });

  return [LOGBOOK_CSV_HEADERS.join(","), ...lines].join("\n");
}

export type RadarCsvRow = {
  symbol: string;
  name: string | null;
  accountName: string;
  assetClass: string;
  compositeScore: number | null;
  signal: string | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  strength52w: number | null;
  marketValue: number | null;
  weightPct: number | null;
};

export function radarRowsToCsv(rows: RadarCsvRow[]): string {
  const headers = [
    "Rank",
    "Symbol",
    "Name",
    "Account",
    "Asset Class",
    "Composite Score",
    "Signal",
    "RSI 14",
    "MACD",
    "MACD Signal",
    "MACD Histogram",
    "52w Strength",
    "Market Value EUR",
    "Weight %",
  ];

  const lines = rows.map((row, i) =>
    [
      i + 1,
      row.symbol,
      row.name ?? "",
      row.accountName,
      row.assetClass,
      row.compositeScore?.toFixed(1) ?? "",
      row.signal ?? "",
      row.rsi14?.toFixed(2) ?? "",
      row.macd?.toFixed(4) ?? "",
      row.macdSignal?.toFixed(4) ?? "",
      row.macdHistogram?.toFixed(4) ?? "",
      row.strength52w?.toFixed(2) ?? "",
      row.marketValue?.toFixed(2) ?? "",
      row.weightPct?.toFixed(2) ?? "",
    ]
      .map(csvCell)
      .join(","),
  );

  return [headers.join(","), ...lines].join("\n");
}

export type ClosedCsvRow = {
  name: string | null;
  symbol: string;
  accountName: string;
  closeDate: string;
  openDate: string | null;
  sharesTotal: number;
  avgCostPerShare: number | null;
  avgSellPricePerShare: number | null;
  pnlPerShare: number | null;
  costBasis: number | null;
  feesTotal: number;
  tradeTaxTotal: number;
  proceeds: number | null;
  realizedPnl: number | null;
  realizedPct: number | null;
  netPnlEur: number;
  dividendsNetEur: number;
  dividendTaxTotal: number;
  dividendYieldPct: number | null;
  holdingDays: number | null;
};

export function closedRowsToCsv(rows: ClosedCsvRow[]): string {
  const headers = [
    "Holding",
    "Ticker",
    "Account",
    "Close Date",
    "Open Date",
    "Shares",
    "Avg Cost/SH",
    "Sell Price/SH",
    "P&L/SH",
    "Cost Basis EUR",
    "Fees Total",
    "Trade Tax Total",
    "Gross Closed EUR",
    "P&L Total",
    "P&L %",
    "Net P&L Total",
    "Dividends Net",
    "Dividend Tax",
    "Div % Net",
    "Holding Days",
  ];
  const lines = rows.map((row) =>
    [
      row.name ?? "",
      row.symbol,
      row.accountName,
      row.closeDate,
      row.openDate ?? "",
      row.sharesTotal,
      row.avgCostPerShare?.toFixed(4) ?? "",
      row.avgSellPricePerShare?.toFixed(4) ?? "",
      row.pnlPerShare?.toFixed(4) ?? "",
      row.costBasis?.toFixed(2) ?? "",
      row.feesTotal.toFixed(2),
      row.tradeTaxTotal.toFixed(2),
      row.proceeds?.toFixed(2) ?? "",
      row.realizedPnl?.toFixed(2) ?? "",
      row.realizedPct?.toFixed(2) ?? "",
      row.netPnlEur.toFixed(2),
      row.dividendsNetEur.toFixed(2),
      row.dividendTaxTotal.toFixed(2),
      row.dividendYieldPct?.toFixed(2) ?? "",
      row.holdingDays ?? "",
    ]
      .map(csvCell)
      .join(","),
  );
  return [headers.join(","), ...lines].join("\n");
}

export type DividendCsvRow = {
  name: string | null;
  symbol: string;
  accountName: string;
  paymentDate: string;
  grossEur: number;
  withholdingTax: number;
  netEur: number;
  source: "logbook" | "import";
};

export function dividendsRowsToCsv(rows: DividendCsvRow[]): string {
  const headers = [
    "Holding",
    "Ticker",
    "Account",
    "Payment Date",
    "Gross EUR",
    "Withholding Tax",
    "Net EUR",
    "Source",
  ];
  const lines = rows.map((row) =>
    [
      row.name ?? "",
      row.symbol,
      row.accountName,
      row.paymentDate,
      row.grossEur.toFixed(2),
      row.withholdingTax.toFixed(2),
      row.netEur.toFixed(2),
      row.source,
    ]
      .map(csvCell)
      .join(","),
  );
  return [headers.join(","), ...lines].join("\n");
}

export type RealizedYearCsvRow = {
  year: number;
  sells: number;
  winners: number;
  losers: number;
  totalGrossPnl: number;
  totalNetPnl: number;
  grossPct: number | null;
  netPct: number | null;
  avgHoldingDays: number | null;
};

/** Calendar-year realized P&L rollup for Export → CSV. */
export function realizedYearsToCsv(rows: RealizedYearCsvRow[]): string {
  const headers = [
    "Year",
    "Sells",
    "Winners",
    "Losers",
    "Gross P&L EUR",
    "Net P&L EUR",
    "Gross %",
    "Net %",
    "Avg Hold Days",
  ];
  const lines = [...rows]
    .sort((a, b) => b.year - a.year)
    .map((row) =>
      [
        row.year,
        row.sells,
        row.winners,
        row.losers,
        row.totalGrossPnl.toFixed(2),
        row.totalNetPnl.toFixed(2),
        row.grossPct?.toFixed(2) ?? "",
        row.netPct?.toFixed(2) ?? "",
        row.avgHoldingDays != null ? Math.round(row.avgHoldingDays) : "",
      ]
        .map(csvCell)
        .join(","),
    );
  return [headers.join(","), ...lines].join("\n");
}

export type BudgetCsvRow = {
  year: number;
  month: number;
  category: string;
  planned: number;
  actual: number;
  variance: number;
};

export type YearEndAumCsvRow = {
  year: number;
  asOfDate: string;
  stocksEur: number | null;
  btcEur: number | null;
  cashEur: number | null;
  taxRefundEur: number | null;
  totalAum: number;
  yoyChangePct: number | null;
};

export type YearEndRowsToCsvOptions = {
  /**
   * Cash column header. Default "Cash EUR" for import-stable re-exports.
   * Prefer "Cash EUR" / "Cash (EUR)" style so year-end import keeps mapping.
   */
  cashHeader?: string;
};

export function yearEndRowsToCsv(
  rows: YearEndAumCsvRow[],
  options?: YearEndRowsToCsvOptions,
): string {
  const cashHeader = options?.cashHeader?.trim() || "Cash EUR";
  const headers = [
    "Year",
    "As Of Date",
    "Stocks EUR",
    "BTC EUR",
    cashHeader,
    "Tax Refund EUR",
    "Total AUM EUR",
    "YoY %",
  ];

  const lines = rows.map((row) =>
    [
      row.year,
      row.asOfDate,
      row.stocksEur?.toFixed(2) ?? "",
      row.btcEur?.toFixed(2) ?? "",
      row.cashEur?.toFixed(2) ?? "",
      row.taxRefundEur?.toFixed(2) ?? "",
      row.totalAum.toFixed(2),
      row.yoyChangePct?.toFixed(2) ?? "",
    ]
      .map(csvCell)
      .join(","),
  );

  return [headers.join(","), ...lines].join("\n");
}

export function budgetRowsToCsv(rows: BudgetCsvRow[]): string {
  return [
    "Year,Month,Category,Planned,Actual,Variance",
    ...rows.map((row) =>
      [
        row.year,
        row.month,
        row.category,
        row.planned.toFixed(2),
        row.actual.toFixed(2),
        row.variance.toFixed(2),
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}
