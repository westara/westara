export type ClosedColumnPreset = "focus" | "standard" | "full";

export type ClosedSortKey =
  | "closeDate"
  | "name"
  | "symbol"
  | "accountName"
  | "sharesTotal"
  | "realizedPnl"
  | "realizedPct"
  | "netPnlEur"
  | "dividendsNetEur"
  | "holdingDays"
  | "costBasis"
  | "feesTotal"
  | "tradeTaxTotal";

export const CLOSED_SORT_DEFAULT_DESC: readonly ClosedSortKey[] = [
  "closeDate",
  "sharesTotal",
  "realizedPnl",
  "realizedPct",
  "netPnlEur",
  "dividendsNetEur",
  "costBasis",
  "feesTotal",
  "tradeTaxTotal",
  "holdingDays",
];

export type ClosedTableColumnId =
  | "holding"
  | "symbol"
  | "account"
  | "closeDate"
  | "sharesTotal"
  | "avgCostPerShare"
  | "avgSellPricePerShare"
  | "pnlPerShare"
  | "costBasis"
  | "feesTotal"
  | "tradeTaxTotal"
  | "grossProceeds"
  | "grossPnl"
  | "grossPnlPct"
  | "netPnl"
  | "dividendsNet"
  | "dividendTax"
  | "dividendYieldPct"
  | "holdingDays";

/** Canonical column keys — labels resolved via `useReportsCopy().closed.columnLabel`. */
export const CLOSED_TABLE_COLUMN_KEYS = [
  "holding",
  "symbol",
  "account",
  "closeDate",
  "sharesTotal",
  "avgCostPerShare",
  "avgSellPricePerShare",
  "pnlPerShare",
  "costBasis",
  "feesTotal",
  "tradeTaxTotal",
  "grossProceeds",
  "grossPnl",
  "grossPnlPct",
  "netPnl",
  "dividendsNet",
  "dividendTax",
  "dividendYieldPct",
  "holdingDays",
] as const satisfies readonly ClosedTableColumnId[];

export const CLOSED_COLUMN_PRESET_KEYS = [
  "focus",
  "standard",
  "full",
] as const satisfies readonly ClosedColumnPreset[];

export const CLOSED_COLUMN_PRESET_COLUMNS: Record<
  ClosedColumnPreset,
  readonly ClosedTableColumnId[]
> = {
  focus: [
    "holding",
    "symbol",
    "closeDate",
    "sharesTotal",
    "grossPnl",
    "grossPnlPct",
    "netPnl",
  ],
  standard: [
    "holding",
    "symbol",
    "account",
    "closeDate",
    "sharesTotal",
    "avgCostPerShare",
    "avgSellPricePerShare",
    "grossPnl",
    "grossPnlPct",
    "netPnl",
    "costBasis",
    "feesTotal",
    "holdingDays",
  ],
  full: [
    "holding",
    "symbol",
    "account",
    "closeDate",
    "sharesTotal",
    "avgCostPerShare",
    "avgSellPricePerShare",
    "pnlPerShare",
    "costBasis",
    "feesTotal",
    "tradeTaxTotal",
    "grossProceeds",
    "grossPnl",
    "grossPnlPct",
    "netPnl",
    "dividendsNet",
    "dividendTax",
    "dividendYieldPct",
    "holdingDays",
  ],
};

export const CLOSED_TABLE_MIN_WIDTH: Record<ClosedColumnPreset, string> = {
  focus: "920px",
  standard: "1380px",
  full: "2240px",
};

export const CLOSED_COLUMN_PRESET_STORAGE_KEY = "closed-column-preset";

export function readClosedColumnPreset(): ClosedColumnPreset | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const value = sessionStorage.getItem(CLOSED_COLUMN_PRESET_STORAGE_KEY);
    if (value === "focus" || value === "standard" || value === "full") {
      return value;
    }
  } catch {
    return null;
  }
  return null;
}

export function writeClosedColumnPreset(preset: ClosedColumnPreset): void {
  try {
    sessionStorage.setItem(CLOSED_COLUMN_PRESET_STORAGE_KEY, preset);
  } catch {
    // ignore
  }
}
