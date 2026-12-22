import { describe, expect, it } from "vitest";

import {
  calculateUnusedMonthsRefund,
  calculateWithdrawalRefund,
  countUnusedFullMonths,
} from "@/lib/billing/contract-refund-shared";

describe("calculateWithdrawalRefund", () => {
  const base = {
    payments: [{ amountPaidCents: 9900, refundedCents: 0, currency: "eur" }],
    currentPeriodPriceCents: 9900,
    currentPeriodStart: new Date("2026-09-01T00:00:00Z"),
    currentPeriodEnd: new Date("2027-09-01T00:00:00Z"),
    paidServiceStart: new Date("2026-09-01T00:00:00Z"),
    receivedAt: new Date("2026-09-11T00:00:00Z"),
  };

  it("full refund for every current consent version (no Wertersatz)", () => {
    const calc = calculateWithdrawalRefund({
      ...base,
      consentVersion: "2026-08-12-v3",
    });
    expect(calc.method).toBe("full_refund");
    expect(calc.refundCents).toBe(9900);
    expect(calc.wertersatzCents).toBe(0);
    // pro-rata value still shown to ops
    expect(calc.daysUsed).toBe(10);
    expect(calc.proRataValueCents).toBe(Math.round((9900 * 10) / 365));
  });

  it("subtracts already refunded amounts", () => {
    const calc = calculateWithdrawalRefund({
      ...base,
      payments: [
        { amountPaidCents: 9900, refundedCents: 900, currency: "eur" },
      ],
      consentVersion: null,
    });
    expect(calc.refundCents).toBe(9000);
  });

  it("trial days cost nothing", () => {
    const calc = calculateWithdrawalRefund({
      ...base,
      paidServiceStart: new Date("2026-09-15T00:00:00Z"),
      consentVersion: null,
    });
    expect(calc.daysUsed).toBe(0);
  });
});

describe("unused full months (yearly)", () => {
  it("counts whole months between end and paid-through", () => {
    expect(
      countUnusedFullMonths(
        new Date("2026-11-30T22:59:59Z"),
        new Date("2027-03-01T00:00:00Z"),
      ),
    ).toBe(3);
    expect(
      countUnusedFullMonths(
        new Date("2027-03-02T00:00:00Z"),
        new Date("2027-03-01T00:00:00Z"),
      ),
    ).toBe(0);
  });

  it("refunds 1/12 of the yearly price per unused month", () => {
    const calc = calculateUnusedMonthsRefund({
      interval: "year",
      yearlyPriceCents: 12000,
      currency: "eur",
      endAt: new Date("2026-11-30T22:59:59Z"),
      paidThrough: new Date("2027-03-01T00:00:00Z"),
    });
    expect(calc?.unusedFullMonths).toBe(3);
    expect(calc?.refundCents).toBe(3000);
  });

  it("anniversary end dates give exact whole months (1/12 each)", () => {
    const calc = calculateUnusedMonthsRefund({
      interval: "year",
      yearlyPriceCents: 9999,
      currency: "eur",
      endAt: new Date("2026-11-01T00:00:00Z"),
      paidThrough: new Date("2027-03-01T00:00:00Z"),
    });
    expect(calc?.unusedFullMonths).toBe(4);
    expect(calc?.refundCents).toBe(4 * Math.round(9999 / 12));
  });

  it("monthly plans get nothing", () => {
    expect(
      calculateUnusedMonthsRefund({
        interval: "month",
        yearlyPriceCents: 999,
        currency: "eur",
        endAt: new Date(),
        paidThrough: new Date(),
      }),
    ).toBeNull();
  });
});
