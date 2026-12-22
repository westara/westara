import { describe, expect, it } from "vitest";

import {
  logbookFilterQuantityMetaFromAggregates,
  logbookFilterTotalsNeedSplitReplay,
  quantityByCurrencyFromSignedAggregates,
} from "@/lib/captain/reports/logbook-filter-totals-shared";
import { applyReplayNetQuantitiesToFilterTotals } from "@/lib/captain/reports/logbook-quantity-shared";

describe("logbookFilterTotalsNeedSplitReplay", () => {
  it("is false when the filtered type set has no stock_split", () => {
    expect(
      logbookFilterTotalsNeedSplitReplay([
        { transactionType: "buy" },
        { transactionType: "sell" },
        { transactionType: "dividend" },
      ]),
    ).toBe(false);
  });

  it("is true when stock_split is in the filtered type breakdown", () => {
    expect(
      logbookFilterTotalsNeedSplitReplay([
        { transactionType: "buy" },
        { transactionType: "stock_split" },
      ]),
    ).toBe(true);
  });
});

describe("quantityByCurrencyFromSignedAggregates", () => {
  it("adds already-signed SQL qty sums (buy +, sell −)", () => {
    expect(
      quantityByCurrencyFromSignedAggregates([
        {
          transactionType: "buy",
          currency: "EUR",
          totalQuantity: "10",
        },
        {
          transactionType: "sell",
          currency: "EUR",
          totalQuantity: "-4",
        },
        {
          transactionType: "stock_split",
          currency: "EUR",
          totalQuantity: "0",
        },
      ]),
    ).toEqual([{ currency: "EUR", quantity: 6 }]);
  });
});

describe("logbookFilterQuantityMetaFromAggregates", () => {
  it("classifies share books and currencies without a full row dump", () => {
    const meta = logbookFilterQuantityMetaFromAggregates(
      [
        {
          transactionType: "buy",
          currency: "EUR",
          totalQuantity: "10",
        },
      ],
      [{ transactionType: "buy", symbol: "AAPL" }],
    );
    expect(meta.quantityUnit).toBe("shares");
    expect(meta.quantityCurrencies).toEqual(["EUR"]);
    expect(meta.quantityByCurrency).toEqual([
      { currency: "EUR", quantity: 10 },
    ]);
    expect(meta.quantityMetaByType.get("buy")?.quantityUnit).toBe("shares");
  });
});

describe("no-split filter totals keep SQL qty", () => {
  it("leaves SQL grand-total qty when replay is skipped (empty map)", () => {
    const totals = {
      totalQuantity: 40,
      totalFee: 0,
      totalTax: 0,
      totalAmountEur: -100,
      byType: [
        {
          transactionType: "buy",
          count: 1,
          totalQuantity: 40,
          totalFee: 0,
          totalTax: 0,
          totalAmountEur: -100,
          quantityCurrencies: ["EUR"],
          quantityUnit: "shares" as const,
          quantityByCurrency: [{ currency: "EUR", quantity: 40 }],
        },
      ],
      bySymbol: [
        {
          symbol: "AAPL",
          name: "Apple",
          count: 1,
          totalQuantity: 40,
          totalFee: 0,
          totalTax: 0,
          totalAmountEur: -100,
          byType: [],
        },
      ],
      quantityCurrencies: ["EUR"],
      quantityUnit: "shares" as const,
      quantityByCurrency: [{ currency: "EUR", quantity: 40 }],
    };
    expect(
      applyReplayNetQuantitiesToFilterTotals(totals, new Map()).totalQuantity,
    ).toBe(40);
  });
});
