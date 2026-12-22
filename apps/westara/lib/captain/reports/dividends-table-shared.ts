export type DividendColumnPreset = "focus" | "standard" | "full";

export type DividendSortKey =
  | "paymentDate"
  | "name"
  | "symbol"
  | "accountName"
  | "grossEur"
  | "withholdingTax"
  | "netEur";

export const DIVIDEND_SORT_DEFAULT_DESC: readonly DividendSortKey[] = [
  "paymentDate",
  "grossEur",
  "withholdingTax",
  "netEur",
];

export type DividendTableColumnId =
  | "holding"
  | "symbol"
  | "account"
  | "paymentDate"
  | "grossEur"
  | "withholdingTax"
  | "netEur"
  | "currency"
  | "source"
  | "notes";

/** Canonical column keys — labels resolved via `useReportsCopy().dividends.columnLabel`. */
export const DIVIDEND_TABLE_COLUMN_KEYS = [
  "holding",
  "symbol",
  "account",
  "paymentDate",
  "grossEur",
  "withholdingTax",
  "netEur",
  "currency",
  "source",
  "notes",
] as const satisfies readonly DividendTableColumnId[];

export const DIVIDEND_COLUMN_PRESET_KEYS = [
  "focus",
  "standard",
  "full",
] as const satisfies readonly DividendColumnPreset[];

export const DIVIDEND_COLUMN_PRESET_COLUMNS: Record<
  DividendColumnPreset,
  readonly DividendTableColumnId[]
> = {
  focus: ["holding", "paymentDate", "grossEur", "netEur"],
  standard: [
    "holding",
    "paymentDate",
    "account",
    "grossEur",
    "withholdingTax",
    "netEur",
  ],
  full: [
    "holding",
    "symbol",
    "account",
    "paymentDate",
    "grossEur",
    "withholdingTax",
    "netEur",
    "currency",
    "source",
    "notes",
  ],
};

export const DIVIDEND_TABLE_MIN_WIDTH: Record<DividendColumnPreset, string> = {
  focus: "760px",
  standard: "1080px",
  full: "1480px",
};

export const DIVIDEND_COLUMN_PRESET_STORAGE_KEY = "dividend-column-preset";

export function readDividendColumnPreset(): DividendColumnPreset | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const value = sessionStorage.getItem(DIVIDEND_COLUMN_PRESET_STORAGE_KEY);
    if (value === "focus" || value === "standard" || value === "full") {
      return value;
    }
  } catch {
    return null;
  }
  return null;
}

export function writeDividendColumnPreset(preset: DividendColumnPreset): void {
  try {
    sessionStorage.setItem(DIVIDEND_COLUMN_PRESET_STORAGE_KEY, preset);
  } catch {
    // ignore
  }
}
