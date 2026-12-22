import { describe, expect, it } from "vitest";

import { buildLogbookTradePreview } from "@/lib/captain/reports/logbook-trade-preview-shared";

describe("buildLogbookTradePreview", () => {
  it("builds sell cash impact from amount magnitude", () => {
    const preview = buildLogbookTradePreview({
      transactionType: "sell",
      isStockSplit: false,
      quantity: 2,
      price: 50,
      amount: 100,
      fee: 1,
      tax: 0,
      splitFromQty: null,
      splitToQty: null,
    });
    expect(preview.estAmount).toBe(100);
    expect(preview.cashImpact).toBe(99);
  });

  it("derives amount from qty × price when amount is empty", () => {
    const preview = buildLogbookTradePreview({
      transactionType: "buy",
      isStockSplit: false,
      quantity: 10,
      price: 12,
      amount: null,
      fee: 2,
      tax: 1,
      splitFromQty: null,
      splitToQty: null,
    });
    expect(preview.estAmount).toBe(120);
    expect(preview.cashImpact).toBe(-123);
  });

  it("uses split to-qty and zero cash for stock splits", () => {
    const preview = buildLogbookTradePreview({
      transactionType: "stock_split",
      isStockSplit: true,
      quantity: null,
      price: null,
      amount: null,
      fee: 0,
      tax: 0,
      splitFromQty: 5,
      splitToQty: 125,
    });
    expect(preview.qty).toBe(125);
    expect(preview.splitLabel).toBeTruthy();
    expect(preview.cashImpact).toBe(0);
  });
});
