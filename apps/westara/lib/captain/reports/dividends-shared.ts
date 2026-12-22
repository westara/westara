/** Client-safe dividend report types. */

export type DividendSource = "logbook" | "import";

export type DividendRow = {
  id: string;
  symbol: string;
  name: string | null;
  accountId: string;
  accountName: string;
  accountColor: string | null;
  accountType?: string | null;
  paymentDate: string;
  amount: number;
  currency: string;
  /** Gross dividend in EUR. */
  amountEur: number;
  withholdingTax: number;
  netEur: number;
  notes: string | null;
  source: DividendSource;
};

export type DividendTotals = {
  count: number;
  grossEur: number;
  withholdingEur: number;
  netEur: number;
  uniqueSymbols: number;
  withholdingPct: number | null;
};

export type DividendYearSummary = {
  year: number;
  count: number;
  grossEur: number;
  withholdingEur: number;
  netEur: number;
  topSymbol: string | null;
  topSymbolNetEur: number;
};

export type DividendTopPayer = {
  symbol: string;
  netEur: number;
  count: number;
};

export type DividendReportTotals = {
  allTime: DividendTotals;
  ytdYear: number;
  ytd: DividendTotals;
  topPayer: DividendTopPayer | null;
};
