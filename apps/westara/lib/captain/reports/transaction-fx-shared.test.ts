import { describe, expect, it } from "vitest";

import { FxRateMissingError } from "@/lib/captain/fx/fx-shared";
import {
  buildLogbookFxSettlementPreview,
  formatLockedFxRateLabel,
  logbookTradeUsesLockedFx,
  resolveBtcExchangeOpeningBaseAmounts,
  resolveTransactionBaseAmounts,
} from "@/lib/captain/reports/transaction-fx-shared";

describe("resolveBtcExchangeOpeningBaseAmounts", () => {
  it("stores amounts in portfolio base without FX conversion", () => {
    expect(
      resolveBtcExchangeOpeningBaseAmounts({
        baseCurrency: "EUR",
        amountBase: 60000,
        fee: 5,
        tax: 2,
      }),
    ).toEqual({
      currency: "EUR",
      fxRate: 1,
      amountNative: 60000,
      amountBase: 60000,
      feeBase: 5,
      taxBase: 2,
    });
  });

  it("normalizes negative amounts to absolute base values", () => {
    const result = resolveBtcExchangeOpeningBaseAmounts({
      baseCurrency: "eur",
      amountBase: -1000,
    });
    expect(result.amountBase).toBe(1000);
    expect(result.currency).toBe("EUR");
    expect(result.fxRate).toBe(1);
  });
});

describe("resolveTransactionBaseAmounts", () => {
  it("returns identity amounts for base currency", async () => {
    const result = await resolveTransactionBaseAmounts({
      currency: "EUR",
      transactionDate: "2026-01-15",
      amountNative: 1000,
      fee: 5,
      tax: 2,
      getHistoricalFxRate: async () => 0.92,
    });

    expect(result).toEqual({
      currency: "EUR",
      fxRate: 1,
      amountNative: 1000,
      amountBase: 1000,
      feeBase: 5,
      taxBase: 2,
    });
  });

  it("converts foreign currency using historical FX", async () => {
    const result = await resolveTransactionBaseAmounts({
      currency: "USD",
      transactionDate: "2026-01-15",
      amountNative: 100,
      fee: 1,
      tax: 0,
      getHistoricalFxRate: async () => 0.92,
    });

    expect(result.currency).toBe("USD");
    expect(result.fxRate).toBe(0.92);
    expect(result.amountBase).toBeCloseTo(92, 4);
    expect(result.feeBase).toBeCloseTo(0.92, 4);
  });

  it("accepts a quote with source", async () => {
    const result = await resolveTransactionBaseAmounts({
      currency: "USD",
      transactionDate: "2026-01-15",
      amountNative: 100,
      getHistoricalFxRate: async () => ({ rate: 0.9, source: "db" }),
    });
    expect(result.amountBase).toBeCloseTo(90, 6);
  });

  it("throws instead of booking native as base when the rate is missing", async () => {
    await expect(
      resolveTransactionBaseAmounts({
        currency: "JPY",
        transactionDate: "2020-03-01",
        amountNative: 1_000_000,
        getHistoricalFxRate: async () => ({ rate: 1, source: "missing" }),
      }),
    ).rejects.toBeInstanceOf(FxRateMissingError);
  });

  it("throws on a non-positive numeric rate", async () => {
    await expect(
      resolveTransactionBaseAmounts({
        currency: "JPY",
        transactionDate: "2020-03-01",
        amountNative: 10,
        getHistoricalFxRate: async () => Number.NaN,
      }),
    ).rejects.toBeInstanceOf(FxRateMissingError);
  });

  it("keeps an explicit locked rate without lookup", async () => {
    const result = await resolveTransactionBaseAmounts({
      currency: "JPY",
      transactionDate: "2020-03-01",
      amountNative: 1000,
      fxRate: 0.006,
      getHistoricalFxRate: async () => ({ rate: 1, source: "missing" }),
    });
    expect(result.amountBase).toBeCloseTo(6, 6);
  });
});

describe("locked FX labels", () => {
  it("detects non-base trade currency", () => {
    expect(logbookTradeUsesLockedFx("USD", "EUR")).toBe(true);
    expect(logbookTradeUsesLockedFx("EUR", "EUR")).toBe(false);
  });

  it("formats locked rate for form provenance", () => {
    expect(formatLockedFxRateLabel(0.92, "USD", "EUR")).toBe(
      "1 USD = 0.92 EUR",
    );
    expect(formatLockedFxRateLabel(1, "EUR", "EUR")).toBeNull();
  });
});

describe("buildLogbookFxSettlementPreview", () => {
  it("skips when trade currency matches base", () => {
    expect(
      buildLogbookFxSettlementPreview({
        currency: "EUR",
        portfolioBase: "EUR",
        estAmount: 1000,
        fee: 5,
        tax: 2,
        cashImpact: -1007,
        fxRate: 0.9,
      }),
    ).toMatchObject({ applies: false, fxRate: null, cashImpactBase: null });
  });

  it("marks FX without base amounts when rate unknown", () => {
    const result = buildLogbookFxSettlementPreview({
      currency: "CAD",
      portfolioBase: "EUR",
      estAmount: 44_566.68,
      fee: 10,
      tax: 0,
      cashImpact: -44_576.68,
      fxRate: null,
    });
    expect(result.applies).toBe(true);
    expect(result.fxRate).toBeNull();
    expect(result.amountBase).toBeNull();
    expect(result.cashImpactBase).toBeNull();
  });

  it("scales native legs to base when rate is locked", () => {
    const result = buildLogbookFxSettlementPreview({
      currency: "CAD",
      portfolioBase: "EUR",
      estAmount: 100,
      fee: 2,
      tax: 1,
      cashImpact: -103,
      fxRate: 0.68,
    });
    expect(result.applies).toBe(true);
    expect(result.fxRate).toBe(0.68);
    expect(result.fxRateLabel).toBe("1 CAD = 0.68 EUR");
    expect(result.amountBase).toBeCloseTo(68, 6);
    expect(result.feeBase).toBeCloseTo(1.36, 6);
    expect(result.taxBase).toBeCloseTo(0.68, 6);
    expect(result.cashImpactBase).toBeCloseTo(-70.04, 6);
  });
});
