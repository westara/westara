import { describe, expect, it } from "vitest";

import {
  deriveLogbookUnitPrice,
  resolveLogbookDisplayPrice,
} from "@/lib/captain/reports/logbook-unit-price-shared";

describe("deriveLogbookUnitPrice", () => {
  it("prefers explicit price", () => {
    expect(
      deriveLogbookUnitPrice({
        quantity: 2,
        amountBase: 100,
        explicitPrice: 55,
      }),
    ).toBe(55);
  });

  it("derives EUR per BTC from base total", () => {
    expect(
      deriveLogbookUnitPrice({
        quantity: 0.06540065,
        amountBase: 3800,
        explicitPrice: null,
      }),
    ).toBeCloseTo(3800 / 0.06540065, 2);
  });

  it("derives FX-style rate for multi-fiat cash", () => {
    expect(
      deriveLogbookUnitPrice({
        quantity: 150,
        amountBase: 130.02,
        explicitPrice: null,
      }),
    ).toBeCloseTo(0.8668, 3);
  });

  it("derives 1 for same-base cash", () => {
    expect(
      deriveLogbookUnitPrice({
        quantity: 100,
        amountBase: 100,
        explicitPrice: null,
      }),
    ).toBe(1);
  });

  it("returns null when qty or base missing", () => {
    expect(deriveLogbookUnitPrice({ quantity: 0, amountBase: 100 })).toBeNull();
    expect(deriveLogbookUnitPrice({ quantity: 1, amountBase: 0 })).toBeNull();
  });
});

describe("resolveLogbookDisplayPrice", () => {
  it("fills empty Kurs from amount and quantity", () => {
    expect(
      resolveLogbookDisplayPrice({
        price: null,
        quantity: 0.0952588,
        amountEur: 9025.34,
      }),
    ).toBeCloseTo(9025.34 / 0.0952588, 2);
  });
});
