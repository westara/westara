import { describe, expect, it } from "vitest";

import {
  formatFleetFxTimestamp,
  formatFxRateMultiplier,
  formatFxRatePair,
  isNonBaseFleetCurrency,
  marketValueBalanceToneClass,
  shouldShowMarketValueFxPending,
  shouldShowMarketValueFxTooltip,
} from "@/lib/captain/fleet/market-value-fx-shared";

describe("shouldShowMarketValueFxTooltip", () => {
  it("hides tooltip for base-currency holdings", () => {
    expect(shouldShowMarketValueFxTooltip("EUR", "EUR", 1000, 1)).toBe(false);
  });

  it("shows tooltip for foreign currency with native value and rate", () => {
    expect(shouldShowMarketValueFxTooltip("USD", "EUR", 1500, 0.92)).toBe(true);
  });

  it("hides tooltip when native value or rate is missing", () => {
    expect(shouldShowMarketValueFxTooltip("USD", "EUR", null, 0.92)).toBe(
      false,
    );
    expect(shouldShowMarketValueFxTooltip("USD", "EUR", 1500, undefined)).toBe(
      false,
    );
  });
});

describe("shouldShowMarketValueFxPending", () => {
  it("is true for non-base when rate or native is missing", () => {
    expect(shouldShowMarketValueFxPending("USD", "EUR", null, 0.92)).toBe(true);
    expect(shouldShowMarketValueFxPending("USD", "EUR", 1500, undefined)).toBe(
      true,
    );
  });

  it("is false when full tooltip can show or currency is base", () => {
    expect(shouldShowMarketValueFxPending("USD", "EUR", 1500, 0.92)).toBe(
      false,
    );
    expect(shouldShowMarketValueFxPending("EUR", "EUR", null, null)).toBe(
      false,
    );
  });
});

describe("isNonBaseFleetCurrency", () => {
  it("normalizes case", () => {
    expect(isNonBaseFleetCurrency("usd", "eur")).toBe(true);
    expect(isNonBaseFleetCurrency("eur", "EUR")).toBe(false);
  });
});

describe("formatFxRateMultiplier", () => {
  it("formats household-friendly precision with European grouping", () => {
    expect(formatFxRateMultiplier(0.9234, "de-DE")).toBe("0,9234");
    expect(formatFxRateMultiplier(1.085, "de-DE")).toBe("1,0850");
    expect(formatFxRateMultiplier(150.25, "de-DE")).toBe("150,25");
  });
});

describe("formatFxRatePair", () => {
  it("returns ISO codes and rate label", () => {
    expect(formatFxRatePair("usd", "eur", 0.9234, "de-DE")).toEqual({
      native: "USD",
      base: "EUR",
      rateLabel: "0,9234",
    });
  });
});

describe("formatFleetFxTimestamp", () => {
  it("formats with the provided locale", () => {
    const iso = "2026-08-02T11:35:00.000Z";
    const de = formatFleetFxTimestamp(iso, "de-DE");
    const en = formatFleetFxTimestamp(iso, "en-US");
    expect(de).toBeTruthy();
    expect(en).toBeTruthy();
    expect(de).not.toEqual(en);
  });

  it("returns null for invalid input", () => {
    expect(formatFleetFxTimestamp(null, "en-US")).toBeNull();
    expect(formatFleetFxTimestamp("not-a-date", "en-US")).toBeNull();
  });
});

describe("marketValueBalanceToneClass", () => {
  it("keeps a gold balance gold at zero and above", () => {
    expect(marketValueBalanceToneClass("gold", 670)).toBe(
      "text-[var(--captain-gold)]",
    );
    expect(marketValueBalanceToneClass("gold", 0)).toBe(
      "text-[var(--captain-gold)]",
    );
  });

  it("paints a minus gold balance crimson", () => {
    expect(marketValueBalanceToneClass("gold", -1875.69)).toBe(
      "text-[var(--captain-crimson)]",
    );
  });

  it("leaves a default balance in the foreground", () => {
    expect(marketValueBalanceToneClass("default", -10)).toBe("text-foreground");
  });
});
