import { describe, expect, it } from "vitest";

import {
  resolveImportTransactionAmounts,
  transactionNeedsHistoricalFxLookup,
} from "@/lib/captain/import/import-transaction-amounts-shared";

describe("resolveImportTransactionAmounts", () => {
  it("keeps EUR base trades at fx 1", () => {
    expect(
      resolveImportTransactionAmounts({
        amount: 1500,
        amountEurCol: null,
        fxParsed: null,
        quantity: 10,
        price: 150,
        currency: "EUR",
      }),
    ).toEqual({
      amount: 1500,
      amountEur: 1500,
      fxRate: 1,
      needsHistoricalFx: false,
    });
  });

  it("prefers explicit FX Rate from Westara / broker export", () => {
    expect(
      resolveImportTransactionAmounts({
        amount: 1502.5,
        amountEurCol: 1382.3,
        fxParsed: 0.92,
        quantity: 10,
        price: 150.25,
        currency: "USD",
      }),
    ).toMatchObject({
      amount: 1502.5,
      amountEur: 1382.3,
      fxRate: 0.92,
      needsHistoricalFx: false,
    });
  });

  it("derives FX from Amount + Amount EUR when rate missing", () => {
    const result = resolveImportTransactionAmounts({
      amount: 1000,
      amountEurCol: 920,
      fxParsed: null,
      quantity: 1,
      price: 1000,
      currency: "USD",
    });
    expect(result.amount).toBe(1000);
    expect(result.amountEur).toBe(920);
    expect(result.fxRate).toBeCloseTo(0.92, 6);
    expect(result.needsHistoricalFx).toBe(false);
  });

  it("flags historical re-resolve when non-base has amount but no FX", () => {
    expect(
      resolveImportTransactionAmounts({
        amount: 1000,
        amountEurCol: null,
        fxParsed: null,
        quantity: 10,
        price: 100,
        currency: "USD",
      }),
    ).toEqual({
      amount: 1000,
      amountEur: 1000,
      fxRate: 1,
      needsHistoricalFx: true,
    });
  });

  it("uses qty × price when Amount column empty", () => {
    const result = resolveImportTransactionAmounts({
      amount: null,
      amountEurCol: null,
      fxParsed: 0.9,
      quantity: 5,
      price: 200,
      currency: "USD",
    });
    expect(result.amount).toBe(1000);
    expect(result.amountEur).toBeCloseTo(900, 6);
    expect(result.fxRate).toBe(0.9);
  });

  it("asks for a trade-date rate when USD has only the sentinel fx of 1", () => {
    expect(
      transactionNeedsHistoricalFxLookup({ currency: "USD", fxRate: 1 }),
    ).toBe(true);
    expect(
      transactionNeedsHistoricalFxLookup({ currency: "USD", fxRate: null }),
    ).toBe(true);
    expect(
      transactionNeedsHistoricalFxLookup({ currency: "EUR", fxRate: 1 }),
    ).toBe(false);
    expect(
      transactionNeedsHistoricalFxLookup({ currency: "USD", fxRate: 0.92 }),
    ).toBe(false);
  });

  it("respects custom portfolio base", () => {
    expect(
      resolveImportTransactionAmounts({
        amount: 100,
        amountEurCol: null,
        fxParsed: null,
        quantity: 1,
        price: 100,
        currency: "USD",
        baseCurrency: "USD",
      }),
    ).toMatchObject({
      amount: 100,
      amountEur: 100,
      fxRate: 1,
      needsHistoricalFx: false,
    });
  });
});
