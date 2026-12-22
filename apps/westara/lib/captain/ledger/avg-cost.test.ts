import { describe, expect, it } from "vitest";

import {
  applyAvgCostDecrease,
  applyAvgCostIncrease,
  settlementAwareBaseTotal,
  unitCostBaseForIncrease,
  unitCostForIncrease,
} from "@/lib/captain/ledger/avg-cost";

describe("unitCostForIncrease", () => {
  it("prefers explicit price", () => {
    expect(unitCostForIncrease({ price: 50, amountEur: 100 }, 2)).toBe(50);
  });

  it("derives from amount when price missing", () => {
    expect(unitCostForIncrease({ price: null, amountEur: 200 }, 4)).toBe(50);
  });
});

describe("settlementAwareBaseTotal / unitCostBaseForIncrease", () => {
  it("adds fee when amount is Kurswert (gross)", () => {
    // 80 × 75 = 6000 gross; fee 30
    expect(
      settlementAwareBaseTotal({
        amount: 6000,
        feeBase: 30,
        price: 75,
        absQty: 80,
      }),
    ).toBeCloseTo(6030, 2);
    expect(
      unitCostBaseForIncrease(
        { price: 75, amountEur: 6000, fee: 30, feeBase: 30 },
        80,
      ),
    ).toBeCloseTo(6030 / 80, 4);
  });

  it("does not double-count fee when amount is Abrechnungsbetrag (settle)", () => {
    expect(
      settlementAwareBaseTotal({
        amount: 9_045,
        feeBase: 45,
        price: 300,
        absQty: 30,
      }),
    ).toBeCloseTo(9_045, 2);
    expect(
      unitCostBaseForIncrease(
        { price: 300, amountEur: 9_045, fee: 45, feeBase: 45 },
        30,
      ),
    ).toBeCloseTo(9_045 / 30, 4);
  });

  it("ignores native price vs base amount (FX books) and does not double-count fee", () => {
    // USD price 200 × 10 = 2000 native; amountEur 1805 already EUR settle + fees
    expect(
      settlementAwareBaseTotal({
        amount: 1_805,
        feeBase: 5,
        price: 200,
        absQty: 10,
      }),
    ).toBeCloseTo(1_805, 2);
    expect(
      unitCostBaseForIncrease(
        { price: 200, amountEur: 1_805, fee: 5, feeBase: 5 },
        10,
      ),
    ).toBeCloseTo(180.5, 4);
  });

  it("without price, treats amount as settlement (no fee re-add)", () => {
    expect(
      settlementAwareBaseTotal({
        amount: 1_000,
        feeBase: 12,
        price: null,
        absQty: 5,
      }),
    ).toBe(1_000);
  });
});

describe("applyAvgCostIncrease", () => {
  it("folds fees into average cost", () => {
    const next = applyAvgCostIncrease(
      { quantity: 10, avgCost: 100, avgCostBase: 100 },
      { price: 110, amountEur: 1100, fee: 10, feeBase: 10 },
      10,
    );
    expect(next.quantity).toBe(20);
    expect(next.avgCost).toBeCloseTo(105.5, 4);
    expect(next.avgCostBase).toBeCloseTo(105.5, 4);
  });
});

describe("applyAvgCostDecrease", () => {
  it("clears avg cost when position closes", () => {
    const next = applyAvgCostDecrease(
      { quantity: 5, avgCost: 100, avgCostBase: 92 },
      5,
    );
    expect(next).toEqual({ quantity: 0, avgCost: null, avgCostBase: null });
  });
});
