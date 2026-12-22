import { describe, expect, it } from "vitest";

import { bookedAmountInBase } from "@/lib/captain/ledger/booked-base-amount-shared";

const base = {
  base: null,
  native: 9.95,
  currency: "USD",
  fxRate: 0.9,
  baseCurrency: "EUR",
};

describe("bookedAmountInBase", () => {
  it("prefers the stored base value", () => {
    expect(bookedAmountInBase({ ...base, base: 8.5 })).toBe(8.5);
  });

  it("uses the native value only for a base-currency booking", () => {
    expect(bookedAmountInBase({ ...base, currency: "eur", fxRate: null })).toBe(
      9.95,
    );
  });

  it("converts a foreign booking with its own rate", () => {
    expect(bookedAmountInBase(base)).toBeCloseTo(8.955, 9);
  });

  it("counts a foreign booking without a rate as 0, not as base money", () => {
    expect(bookedAmountInBase({ ...base, fxRate: null })).toBe(0);
    expect(bookedAmountInBase({ ...base, fxRate: 0 })).toBe(0);
    expect(bookedAmountInBase({ ...base, currency: null, fxRate: null })).toBe(
      0,
    );
  });

  it("treats the table's default rate of 1 on a foreign booking as unset", () => {
    // Old CHF import: fee 25, fee_base null, fx_rate left at the default 1.
    expect(
      bookedAmountInBase({ ...base, native: 25, currency: "CHF", fxRate: 1 }),
    ).toBe(0);
    // A base-currency booking at rate 1 is still its own value.
    expect(
      bookedAmountInBase({ ...base, native: 25, currency: "EUR", fxRate: 1 }),
    ).toBe(25);
  });

  it("treats a missing native value as 0", () => {
    expect(bookedAmountInBase({ ...base, native: null })).toBe(0);
  });
});
