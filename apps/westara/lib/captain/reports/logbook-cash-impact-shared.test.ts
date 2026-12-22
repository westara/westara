import { describe, expect, it } from "vitest";
import { estimateLogbookCashImpact } from "@/lib/captain/reports/logbook-form-shared";

describe("estimateLogbookCashImpact", () => {
  it("treats buys and fees as outflow", () => {
    expect(estimateLogbookCashImpact("buy", 100, 1, 2)).toBe(-103);
    expect(estimateLogbookCashImpact("fee", 5, 0, 0)).toBe(-5);
  });

  it("treats sells and dividends as inflow", () => {
    expect(estimateLogbookCashImpact("sell", 100, 1, 0)).toBe(99);
    expect(estimateLogbookCashImpact("dividend", 10, 0, 1)).toBe(9);
  });

  it("is zero for stock splits", () => {
    expect(estimateLogbookCashImpact("stock_split", 100, 0, 0)).toBe(0);
  });

  it("returns null without amount", () => {
    expect(estimateLogbookCashImpact("buy", null, 1, 1)).toBeNull();
  });
});
