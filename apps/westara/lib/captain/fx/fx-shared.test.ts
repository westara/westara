import { describe, expect, it } from "vitest";

import {
  amountInBaseCurrency,
  FxRateMissingError,
  fxDbRateTooOld,
  fxRatesToDisplayMap,
  fxStaticFallbackAllowed,
  historicalFxKey,
  isFxRateMissingError,
  isoDaysBetween,
  portfolioCurrenciesDiffer,
  SUPPORTED_CURRENCIES,
  triangulateRate,
} from "@/lib/captain/fx/fx-shared";

describe("fx staleness guards", () => {
  it("counts whole days between ISO dates", () => {
    expect(isoDaysBetween("2026-01-01", "2026-01-11")).toBe(10);
    expect(isoDaysBetween("bad", "2026-01-11")).toBeNull();
  });

  it("flags stored rates more than 10 days before the target", () => {
    expect(fxDbRateTooOld("2026-01-01", "2026-01-11")).toBe(false);
    expect(fxDbRateTooOld("2026-01-01", "2026-01-12")).toBe(true);
    expect(fxDbRateTooOld("2019-03-01", "2026-01-12")).toBe(true);
  });

  it("allows static BTC fallback only near today", () => {
    expect(
      fxStaticFallbackAllowed("BTC", "EUR", "2026-09-25", "2026-09-28"),
    ).toBe(true);
    expect(
      fxStaticFallbackAllowed("BTC", "EUR", "2019-06-01", "2026-09-28"),
    ).toBe(false);
    expect(
      fxStaticFallbackAllowed("EUR", "BTC", "2026-08-01", "2026-09-28"),
    ).toBe(false);
  });

  it("keeps fiat static fallback for historical dates", () => {
    expect(
      fxStaticFallbackAllowed("USD", "EUR", "2019-06-01", "2026-09-28"),
    ).toBe(true);
  });

  it("builds normalized prefetch keys", () => {
    expect(historicalFxKey(" usd", "eur", "2026-01-15T10:00:00Z")).toBe(
      "USD:EUR:2026-01-15",
    );
  });

  it("recognizes the typed missing-rate error", () => {
    const err = new FxRateMissingError("JPY", "EUR", "2020-01-01");
    expect(isFxRateMissingError(err)).toBe(true);
    expect(err.fromCurrency).toBe("JPY");
    expect(isFxRateMissingError(new Error("other"))).toBe(false);
  });
});

describe("fx-shared", () => {
  it("includes BTC in supported currencies", () => {
    expect(SUPPORTED_CURRENCIES).toContain("BTC");
  });

  it("maps stored rates onto display currency and skips a stale hole", () => {
    const rows = [
      {
        fromCurrency: "USD",
        toCurrency: "EUR",
        asOfDate: "2026-09-09",
        rate: 0.9,
      },
      {
        fromCurrency: "USD",
        toCurrency: "EUR",
        asOfDate: "2026-10-01",
        rate: 0.85,
      },
      {
        fromCurrency: "USD",
        toCurrency: "EUR",
        asOfDate: "2026-10-09",
        rate: 0.8,
      },
      {
        fromCurrency: "USD",
        toCurrency: "GBP",
        asOfDate: "2026-10-09",
        rate: 0.7,
      },
      {
        fromCurrency: "GBP",
        toCurrency: "EUR",
        asOfDate: "2026-10-09",
        rate: 1.15,
      },
    ];
    const eur = fxRatesToDisplayMap(
      rows,
      [
        { currency: "USD", date: "2026-10-09" },
        { currency: "USD", date: "2026-09-09" },
        { currency: "EUR", date: "2026-10-09" },
      ],
      "EUR",
    );
    expect(eur.get("USD:EUR:2026-10-09")).toBe(0.8);
    expect(eur.get("USD:EUR:2026-09-09")).toBe(0.9);
    expect(eur.get("EUR:EUR:2026-10-09")).toBe(1);
    // Sep 9 is 11 days before Sep 20, past the 10-day gap.
    const gap = fxRatesToDisplayMap(
      rows,
      [{ currency: "USD", date: "2026-09-20" }],
      "EUR",
    );
    expect(gap.has("USD:EUR:2026-09-20")).toBe(false);
    const direct = fxRatesToDisplayMap(
      rows,
      [{ currency: "USD", date: "2026-10-09" }],
      "GBP",
    );
    expect(direct.get("USD:GBP:2026-10-09")).toBe(0.7);
    const crossed = fxRatesToDisplayMap(
      rows.filter((row) => row.toCurrency !== "GBP"),
      [{ currency: "USD", date: "2026-10-09" }],
      "GBP",
    );
    expect(crossed.get("USD:GBP:2026-10-09")).toBeCloseTo(0.8 / 1.15, 8);
  });

  it("triangulates USD to BTC via EUR hub", () => {
    const hub = new Map([
      ["USD", 0.92],
      ["BTC", 95_000],
    ]);
    const rate = triangulateRate("USD", "BTC", hub);
    expect(rate).toBeCloseTo(0.92 / 95_000, 10);
  });

  it("treats a missing rate as unknown, never 1", () => {
    const rates = new Map<string, number>([["USD", 0.92]]);
    expect(portfolioCurrenciesDiffer("JPY", "EUR")).toBe(true);
    expect(portfolioCurrenciesDiffer("EUR", "EUR")).toBe(false);
    expect(portfolioCurrenciesDiffer("", "EUR")).toBe(false);
    expect(amountInBaseCurrency(100, "EUR", "EUR", rates)).toBe(100);
    expect(amountInBaseCurrency(100, "USD", "EUR", rates)).toBe(92);
    expect(amountInBaseCurrency(10_000_000, "JPY", "EUR", rates)).toBeNull();
    expect(amountInBaseCurrency(0, "JPY", "EUR", rates)).toBe(0);
    expect(
      amountInBaseCurrency(100, "CHF", "EUR", new Map([["CHF", 0]])),
    ).toBeNull();
    expect(amountInBaseCurrency(Number.NaN, "USD", "EUR", rates)).toBeNull();
  });
});
