import type { ImportSourceAccount } from "@/lib/captain/import/import-source-account-shared";

/** Excel import types for Captain fleet workbooks */

export type AccountType =
  | "bank_cash"
  | "credit_card"
  | "bank_portfolio"
  | "btc_wallet"
  | "btc_exchange"
  | "loan"
  | "membership"
  | "other"
  | "home"
  | "property"
  | "vehicle"
  | "valuable"
  | "receivable";

export type AssetClass =
  | "bitcoin"
  | "us_equity"
  | "eu_equity"
  | "etf"
  | "cash"
  | "other";

export type TransactionType =
  | "buy"
  | "sell"
  | "dividend"
  | "transfer_in"
  | "transfer_out"
  | "stock_split"
  | "fee"
  | "opening_balance";

export type MomentumSignal = "strong" | "neutral" | "weak";

export type ParsedAccount = {
  name: string;
  slug: string;
  accountType: AccountType;
  ownerLabel?: string;
  /** Broker / wallet statement currency. */
  nativeCurrency: string;
  sortOrder: number;
};

export type ParsedHolding = {
  symbol: string;
  name?: string;
  isin?: string;
  wkn?: string;
  accountName: string;
  assetClass: AssetClass;
  currency?: string;
  quantity: number;
  avgCost?: number;
  costBasis?: number;
  lastPrice?: number;
  marketValue?: number;
  unrealizedPnl?: number;
  unrealizedPct?: number;
  weightPct?: number;
  sector?: string;
  roic?: number;
  ev?: number;
  ebitda?: number;
  notes?: string;
  momentumScore?: number;
  momentumSignal?: MomentumSignal;
  row: number;
};

export type ParsedTransaction = {
  accountName: string;
  symbol: string;
  /** Security / company name from the workbook Name column. */
  name?: string;
  /** Set when ticker was inferred from a security name during import. */
  symbolInferredFrom?: string;
  isin?: string;
  wkn?: string;
  /** eToro CSV asset type ("Crypto", "Stocks"). Not the buy/sell type. */
  assetType?: string;
  transactionType: TransactionType;
  quantity: number;
  price?: number;
  amount: number;
  fee?: number;
  tax?: number;
  currency: string;
  fxRate: number;
  amountEur: number;
  feeBase?: number;
  taxBase?: number;
  transactionDate: string;
  exchange?: string;
  notes?: string;
  /** Broker order / position id when present (strengthens import fingerprint). */
  externalRef?: string;
  importHash: string;
  /**
   * Hash without externalRef — matches older imports written before ref support.
   * Only set when externalRef was included in `importHash`.
   */
  importHashLegacy?: string;
  row: number;
};

export type ParsedClosedPosition = {
  accountName: string;
  symbol: string;
  quantity: number;
  openDate?: string;
  closeDate: string;
  openPrice?: number;
  closePrice?: number;
  costBasis?: number;
  proceeds?: number;
  realizedPnl?: number;
  realizedPct?: number;
  holdingDays?: number;
  notes?: string;
  row: number;
};

export type ParsedDividend = {
  accountName: string;
  symbol: string;
  paymentDate: string;
  amount: number;
  currency: string;
  amountEur: number;
  withholdingTax?: number;
  notes?: string;
  row: number;
};

export type ParsedBudgetEntry = {
  year: number;
  month: number;
  category: string;
  planned: number;
  actual: number;
  notes?: string;
  row: number;
};

export type ParsedAumSnapshot = {
  snapshotDate: string;
  totalAum: number;
  totalCost?: number;
  dayChange?: number;
  dayChangePct?: number;
  btcWeight?: number;
  row: number;
};

export type ParsedMomentumSignal = {
  symbol: string;
  assetClass: AssetClass;
  rsi14?: number;
  macd?: number;
  macdSignal?: number;
  macdHistogram?: number;
  strength52w?: number;
  compositeScore: number;
  signal: MomentumSignal;
  row: number;
};

export type ImportIssueSeverity = "blocking" | "warning" | "info";

export type ImportValidationError = {
  tab: string;
  row: number;
  field?: string;
  message: string;
  /** Parsed cell context — what the row already had when validation failed */
  detail?: string;
  severity?: ImportIssueSeverity;
  fix?: string;
};

export type ImportSheetKey =
  | "accounts"
  | "holdings"
  | "transactions"
  | "closed"
  | "dividends"
  | "budget"
  | "aum"
  | "momentum";

export type ImportSheetStatus = "found" | "missing" | "empty";

export type ImportSheetInfo = {
  key: string;
  label: string;
  required: boolean;
  status: ImportSheetStatus;
  tabName: string | null;
  rowCount: number;
};

export type ImportPreviewSummary = {
  blocking: number;
  warnings: number;
  info: number;
  health: "blocked" | "warnings" | "ready";
};

export type ImportRowStatus = "clean" | "info" | "suspicious" | "skipped";

export type ImportRowFlag = {
  code: string;
  /** English fallback — UI formats `code` + `params` via import i18n. */
  message: string;
  field?: string;
  params?: Record<string, string | number>;
};

export type ImportRowManifestEntry = {
  sheet: ImportSheetKey;
  row: number;
  status: ImportRowStatus;
  flags: ImportRowFlag[];
  summary: string;
  willImport: boolean;
  /** Portfolio ticker after resolve (transactions sheet). */
  ticker?: string;
  /** Security name when available. */
  securityName?: string;
  wkn?: string;
  isin?: string;
  /**
   * Instrument identity key (isin:… / wkn:… / sym:…) so the client can
   * overlay captain ticker overrides from the instrument map.
   */
  identityKey?: string;
  /**
   * Fleet account ids that already hold this trade.
   * Empty array means none. Absent means the preview did not check.
   */
  duplicateOnAccountIds?: string[];
};

export type ImportRowManifestStats = {
  clean: number;
  info: number;
  suspicious: number;
  skipped: number;
  importing: number;
};

export type ImportRowManifestBySheet = {
  sheet: ImportSheetKey;
  label: string;
  stats: ImportRowManifestStats;
};

export type ParsedWorkbook = {
  sheetNames: string[];
  accounts: ParsedAccount[];
  holdings: ParsedHolding[];
  transactions: ParsedTransaction[];
  closedPositions: ParsedClosedPosition[];
  dividends: ParsedDividend[];
  budgetEntries: ParsedBudgetEntry[];
  aumSnapshots: ParsedAumSnapshot[];
  momentumSignals: ParsedMomentumSignal[];
  warnings: string[];
  errors: ImportValidationError[];
  /** Broker export identity (depot number, holder, period). Not a fleet account. */
  sourceAccount?: ImportSourceAccount;
};

export type ImportPreview = {
  accounts: number;
  holdings: number;
  transactions: number;
  closedPositions: number;
  dividends: number;
  budgetEntries: number;
  aumSnapshots: number;
  momentumSignals: number;
  totalAum?: number;
  fileName?: string;
  sheetNames: string[];
  sheets: ImportSheetInfo[];
  summary: ImportPreviewSummary;
  warnings: string[];
  errors: ImportValidationError[];
  rowManifest?: ImportRowManifestEntry[];
  rowManifestStats?: ImportRowManifestStats;
  rowManifestBySheet?: ImportRowManifestBySheet[];
  /** Unique workbook account references on parsed transaction rows. */
  transactionAccountKeys?: string[];
  /** Transaction row count per workbook account key. */
  transactionAccountCounts?: Record<string, number>;
  /**
   * Transaction duplicate summary.
   * `existing` = hard skip (import hash, external ref, or economic match).
   * `manual` = soft warn only (legacy symbol soft-match).
   */
  transactionDuplicates?: {
    workbook: number;
    existing: number;
    /** Soft matches — warned, not auto-skipped. */
    manual: number;
    importable: number;
  };
  /**
   * Security identity proposals for the instrument map step
   * (Ticker vs WKN/ISIN). Built server-side with DB refs.
   */
  instrumentMapProposals?: Array<{
    identityKey: string;
    bankSymbol: string;
    name: string | null;
    isin: string | null;
    wkn: string | null;
    proposedTicker: string;
    /** Catalog Price listing seed when known (read-only hint on map UI). */
    proposedPricingTicker: string | null;
    matchKind: "existing" | "new" | "provisional_id" | "ambiguous";
    candidates: string[];
    tradeCount: number;
    remapped: boolean;
    remapSource?: string;
  }>;
  /** Existing portfolio tickers for the instrument map picker. */
  instrumentTickerOptions?: string[];
  /** Depot number, holder, and period read from the broker file. */
  sourceAccount?: ImportSourceAccount;
};

export type ImportProgress = {
  phase: "parsing" | "validating" | "importing" | "completed" | "failed";
  step: string;
  current: number;
  total: number;
};

export type ImportPersistResult = {
  counts: {
    accounts: number;
    holdings: number;
    holdingsRemoved: number;
    transactions: number;
    transactionsSkipped: number;
    closedPositions: number;
    dividends: number;
    budgetEntries: number;
    aumSnapshots: number;
    momentumSignals: number;
    rowsSkippedUnknownAccount: number;
    /** Missing exchange-rate skips, including dividend rows. */
    rowsSkippedMissingFx: number;
  };
  totalAum: number;
  errors: ImportValidationError[];
  message?: string;
};

export type ImportJobPayload = {
  progress?: ImportProgress;
  preview?: ImportPreview;
  persist?: ImportPersistResult;
  message?: string;
  error?: string;
};

export type ImportResult = {
  preview: ImportPreview;
  persist: ImportPersistResult;
};
