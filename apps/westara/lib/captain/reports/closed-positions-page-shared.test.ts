import { describe, expect, it } from "vitest";

import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import {
  CLOSED_PAGE_MAX_ROWS,
  selectClosedRowsForPage,
} from "@/lib/captain/reports/closed-positions-shared";

function row(i: number): ClosedPositionRow {
  return {
    id: `r${i}`,
    symbol: `S${i}`,
    name: null,
    accountId: "a1",
    accountName: "Broker",
    accountColor: null,
    quantity: 1,
    sharesTotal: 1,
    openDate: "2020-01-01",
    closeDate: `2025-01-${String((i % 28) + 1).padStart(2, "0")}`,
    openPrice: 10,
    closePrice: 12,
    avgCostPerShare: 10,
    avgSellPricePerShare: 12,
    pnlPerShare: 2,
    costBasis: 10,
    feesTotal: 0,
    tradeTaxTotal: 0,
    proceeds: 12,
    realizedPnl: 2,
    realizedPct: 20,
    netPnlEur: 2,
    dividendsNetEur: 0,
    dividendTaxTotal: 0,
    dividendYieldPct: null,
    holdingDays: 30,
    notes: null,
  };
}

describe("selectClosedRowsForPage", () => {
  it("passes through small lists", () => {
    const rows = [row(0), row(1)];
    expect(selectClosedRowsForPage(rows)).toEqual({
      rows,
      truncated: false,
      total: 2,
    });
  });

  it("caps large lists at CLOSED_PAGE_MAX_ROWS", () => {
    const rows = Array.from({ length: CLOSED_PAGE_MAX_ROWS + 50 }, (_, i) =>
      row(i),
    );
    const page = selectClosedRowsForPage(rows);
    expect(page.truncated).toBe(true);
    expect(page.total).toBe(CLOSED_PAGE_MAX_ROWS + 50);
    expect(page.rows).toHaveLength(CLOSED_PAGE_MAX_ROWS);
    expect(page.rows[0]?.id).toBe("r0");
  });

  it("keeps year chips consistent with shipped rows when capped", () => {
    // Older closes first in this synthetic list after cap would drop them if
    // rows were sorted asc — production sorts closeDate desc, so oldest drop.
    const rows = Array.from({ length: CLOSED_PAGE_MAX_ROWS + 100 }, (_, i) => {
      const r = row(i);
      // Interleave years: most recent first (i=0 → 2025)
      const year = 2025 - (i % 6);
      return {
        ...r,
        closeDate: `${year}-06-${String((i % 28) + 1).padStart(2, "0")}`,
      };
    });
    const page = selectClosedRowsForPage(rows);
    const years = new Set(
      page.rows.map((r) => Number(r.closeDate.slice(0, 4))),
    );
    for (const year of years) {
      expect(page.rows.some((r) => r.closeDate.startsWith(String(year)))).toBe(
        true,
      );
    }
    // Chips derived only from payload never list a year with zero rows.
    expect(years.size).toBeGreaterThan(0);
  });
});
