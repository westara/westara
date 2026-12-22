import { describe, expect, it } from "vitest";

import type {
  LogbookFilterTotals,
  LogbookTypeTotals,
} from "@/lib/captain/reports/logbook-quantity-shared";
import {
  logbookCashFlowLooksIncomplete,
  logbookFilterNetCashFlowIsHeadlineSafe,
  logbookFilterQuantityIsComparable,
  logbookSummaryHeadlineAmount,
  logbookSummaryHeadlineParts,
  logbookTypeCashFlow,
} from "@/lib/captain/reports/logbook-summary-strip-shared";

function typeTotals(
  transactionType: string,
  count: number,
  totalAmountEur: number,
): LogbookTypeTotals {
  return {
    transactionType,
    count,
    totalQuantity: 0,
    totalFee: 0,
    totalTax: 0,
    totalAmountEur,
    quantityCurrencies: [],
    quantityUnit: "none",
    quantityByCurrency: [],
  };
}

/** Sells far above buys, mixed BTC + shares. Invented numbers. */
const mixedByType: LogbookTypeTotals[] = [
  typeTotals("opening_balance", 1, 5_000),
  typeTotals("buy", 40, -100_000),
  typeTotals("sell", 20, 600_000),
  typeTotals("dividend", 30, 1_500),
  typeTotals("stock_split", 1, 0),
  typeTotals("transfer_in", 3, 2_000),
  typeTotals("transfer_out", 2, -1_000),
];

describe("logbookTypeCashFlow", () => {
  it("takes magnitudes from signed type totals", () => {
    const flow = logbookTypeCashFlow(mixedByType);
    expect(flow.investedEur).toBe(100_000);
    expect(flow.proceedsEur).toBe(600_000);
    expect(flow.dividendsEur).toBe(1_500);
    expect(flow.buyCount).toBe(40);
    expect(flow.sellCount).toBe(20);
    expect(flow.dividendCount).toBe(30);
  });
});

describe("logbookSummaryHeadlineParts", () => {
  it("keeps the invested / proceeds / dividends trio when all three exist", () => {
    expect(
      logbookSummaryHeadlineParts(logbookTypeCashFlow(mixedByType)),
    ).toEqual(["invested", "proceeds", "dividends"]);
  });

  it("omits a leg that is not in the filter", () => {
    const flow = logbookTypeCashFlow([typeTotals("dividend", 4, 120)]);
    expect(logbookSummaryHeadlineParts(flow)).toEqual(["dividends"]);
    expect(logbookSummaryHeadlineAmount(flow, "dividends")).toBe(120);
  });
});

describe("logbookFilterQuantityIsComparable", () => {
  function totals(
    quantityUnit: LogbookFilterTotals["quantityUnit"],
    symbolCount: number,
  ): Pick<LogbookFilterTotals, "quantityUnit" | "bySymbol"> {
    return {
      quantityUnit,
      bySymbol: Array.from({ length: symbolCount }, (_, i) => ({
        symbol: `T${i}`,
        name: null,
        count: 1,
        totalQuantity: 1,
        totalFee: 0,
        totalTax: 0,
        totalAmountEur: 0,
        byType: [],
      })),
    };
  }

  it("hides mixed books and cross-ticker share dumps", () => {
    expect(logbookFilterQuantityIsComparable(totals("mixed", 8))).toBe(false);
    expect(logbookFilterQuantityIsComparable(totals("shares", 15))).toBe(false);
    expect(logbookFilterQuantityIsComparable(totals("none", 0))).toBe(false);
  });

  it("keeps cash, bitcoin, and a single ticker", () => {
    expect(logbookFilterQuantityIsComparable(totals("cash", 2))).toBe(true);
    expect(logbookFilterQuantityIsComparable(totals("bitcoin", 1))).toBe(true);
    expect(logbookFilterQuantityIsComparable(totals("shares", 1))).toBe(true);
  });
});

describe("logbookFilterNetCashFlowIsHeadlineSafe", () => {
  it("rejects a mixed buy/sell tape", () => {
    expect(logbookFilterNetCashFlowIsHeadlineSafe(mixedByType)).toBe(false);
  });

  it("allows a one-direction filter", () => {
    expect(
      logbookFilterNetCashFlowIsHeadlineSafe([typeTotals("buy", 3, -900)]),
    ).toBe(true);
    expect(
      logbookFilterNetCashFlowIsHeadlineSafe([typeTotals("dividend", 8, 40)]),
    ).toBe(true);
  });
});

describe("logbookCashFlowLooksIncomplete", () => {
  const cashFlow = logbookTypeCashFlow(mixedByType);

  it("flags the unscoped sell-heavy book", () => {
    expect(
      logbookCashFlowLooksIncomplete({
        cashFlow,
        yearFilterActive: false,
        typeFilterActive: false,
      }),
    ).toBe(true);
  });

  it("stays quiet when a year or type filter explains the gap", () => {
    expect(
      logbookCashFlowLooksIncomplete({
        cashFlow,
        yearFilterActive: true,
        typeFilterActive: false,
      }),
    ).toBe(false);
    expect(
      logbookCashFlowLooksIncomplete({
        cashFlow,
        yearFilterActive: false,
        typeFilterActive: true,
      }),
    ).toBe(false);
  });

  it("ignores a balanced tape", () => {
    expect(
      logbookCashFlowLooksIncomplete({
        cashFlow: logbookTypeCashFlow([
          typeTotals("buy", 10, -50_000),
          typeTotals("sell", 4, 55_000),
        ]),
        yearFilterActive: false,
        typeFilterActive: false,
      }),
    ).toBe(false);
  });
});

describe("signed opening balance (#392 S2-2)", () => {
  it("keeps a negative card or overdraft opening negative", () => {
    const flow = logbookTypeCashFlow([
      typeTotals("opening_balance", 1, -1_250),
      typeTotals("buy", 1, -4_000),
    ]);
    expect(flow.openingEur).toBe(-1_250);
    expect(
      logbookTypeCashFlow([typeTotals("opening_balance", 1, 5_000)]).openingEur,
    ).toBe(5_000);
  });

  it("a negative opening is not inflow: net is not headline-safe next to proceeds", () => {
    expect(
      logbookFilterNetCashFlowIsHeadlineSafe([
        typeTotals("opening_balance", 1, -1_250),
        typeTotals("sell", 1, 3_000),
      ]),
    ).toBe(false);
    // A lone negative opening points one way.
    expect(
      logbookFilterNetCashFlowIsHeadlineSafe([
        typeTotals("opening_balance", 1, -1_250),
      ]),
    ).toBe(true);
  });

  it("a negative opening is not cost basis for the incomplete-tape hint", () => {
    // Basis is the 20k of buys, so 45k proceeds is ≥2× and ≥25k over. Read
    // as abs(), the -30k debt would add 30k of basis and hide the hint.
    expect(
      logbookCashFlowLooksIncomplete({
        cashFlow: logbookTypeCashFlow([
          typeTotals("opening_balance", 1, -30_000),
          typeTotals("buy", 2, -20_000),
          typeTotals("sell", 3, 45_000),
        ]),
        yearFilterActive: false,
        typeFilterActive: false,
      }),
    ).toBe(true);
  });
});
