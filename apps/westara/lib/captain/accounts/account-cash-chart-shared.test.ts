import { describe, expect, it } from "vitest";

import { accountCashChartSeed } from "@/lib/captain/accounts/account-cash-chart-shared";

describe("accountCashChartSeed", () => {
  it("seeds a EUR Giro on a USD home with the EUR saldo, not the USD hero", () => {
    const seed = accountCashChartSeed({
      nativeCode: "EUR",
      baseCode: "USD",
      totalValue: 1_085,
      nativeCashBalance: 1_000,
    });
    expect(seed).toEqual({ currency: "EUR", balance: 1_000 });
  });

  it("draws no seed when only the home-currency figure is known", () => {
    for (const baseCode of ["USD", "CHF", "GBP", "CAD"]) {
      const seed = accountCashChartSeed({
        nativeCode: "EUR",
        baseCode,
        totalValue: 1_085,
        nativeCashBalance: null,
      });
      expect(seed.currency).toBe("EUR");
      expect(Number.isNaN(seed.balance)).toBe(true);
    }
  });

  it("seeds a USD cash account on a EUR home in USD", () => {
    const seed = accountCashChartSeed({
      nativeCode: "USD",
      baseCode: "EUR",
      totalValue: 920,
      nativeCashBalance: 1_000,
    });
    expect(seed).toEqual({ currency: "USD", balance: 1_000 });
  });

  it("keeps the hero value when account and home currency match", () => {
    expect(
      accountCashChartSeed({
        nativeCode: "EUR",
        baseCode: "eur",
        totalValue: 2_500,
      }),
    ).toEqual({ currency: "EUR", balance: 2_500 });
  });

  it("prefers the native cash quantity even on a same-currency account", () => {
    expect(
      accountCashChartSeed({
        nativeCode: "CHF",
        baseCode: "CHF",
        totalValue: 2_600,
        nativeCashBalance: 2_500,
      }),
    ).toEqual({ currency: "CHF", balance: 2_500 });
  });

  it("falls back to EUR for an unknown account currency", () => {
    expect(
      accountCashChartSeed({
        nativeCode: null,
        baseCode: "EUR",
        totalValue: 10,
      }),
    ).toEqual({ currency: "EUR", balance: 10 });
  });
});
