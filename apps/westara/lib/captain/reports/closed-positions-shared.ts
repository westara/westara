export type ClosedPositionRow = {
  id: string;
  symbol: string;
  name: string | null;
  accountId: string;
  accountName: string;
  accountColor: string | null;
  accountType?: string | null;
  quantity: number;
  sharesTotal: number;
  openDate: string | null;
  closeDate: string;
  openPrice: number | null;
  closePrice: number | null;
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
  notes: string | null;
};

/**
 * Soft cap on closed rows shipped to the closed report page.
 * Callers should pass rows already sorted by closeDate desc.
 */
export const CLOSED_PAGE_MAX_ROWS = 2_000;

export function selectClosedRowsForPage(
  rows: ClosedPositionRow[],
  max = CLOSED_PAGE_MAX_ROWS,
): { rows: ClosedPositionRow[]; truncated: boolean; total: number } {
  if (rows.length <= max) {
    return { rows, truncated: false, total: rows.length };
  }
  return {
    rows: rows.slice(0, max),
    truncated: true,
    total: rows.length,
  };
}
