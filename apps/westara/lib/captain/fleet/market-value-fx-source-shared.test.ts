import { describe, expect, it } from "vitest";
import {
  ecbReferenceDateForRate,
  fxRateInfoForCurrency,
  shouldShowFxStaleLine,
  summarizeDisplayedFxPairs,
} from "@/lib/captain/fleet/market-value-fx-shared";
import { buildFxRateInfoMap } from "@/lib/captain/fx/fx-shared";

const quote = (
  fromCurrency: string,
  source: string,
  stale: boolean,
  asOfDate = "2026-10-02",
) => ({ fromCurrency, source, stale, asOfDate });

// USD live, CAD stale stored rate, GBP ECB reference, CHF missing.
const info = buildFxRateInfoMap([
  quote("USD", "live", false),
  quote("CAD", "db", true, "2026-09-20"),
  quote("GBP", "ecb_reference", true, "2026-10-02"),
  quote("CHF", "missing", true),
]);

describe("per-rate FX source", () => {
  it("maps only resolved currencies and keeps the ECB observation date", () => {
    expect(Object.keys(info).sort()).toEqual(["CAD", "GBP", "USD"]);
    expect(ecbReferenceDateForRate(info.GBP)).toBe("2026-10-02");
    expect(ecbReferenceDateForRate(info.USD)).toBeNull();
    expect(ecbReferenceDateForRate(info.CAD)).toBeNull();
  });

  it("never treats base currency as a looked-up rate", () => {
    expect(fxRateInfoForCurrency(info, "EUR", "EUR")).toBeNull();
    expect(fxRateInfoForCurrency(info, "gbp", "EUR")).toBe(info.GBP);
  });

  it("keeps a live row without note or stale line when another pair is ECB", () => {
    const rate = fxRateInfoForCurrency(info, "USD", "EUR");
    expect(ecbReferenceDateForRate(rate)).toBeNull();
    expect(shouldShowFxStaleLine(true, rate)).toBe(false);
  });

  it("keeps the stale line for a stale stored row without an ECB note", () => {
    const rate = fxRateInfoForCurrency(info, "CAD", "EUR");
    expect(ecbReferenceDateForRate(rate)).toBeNull();
    expect(shouldShowFxStaleLine(false, rate)).toBe(true);
  });

  it("shows the note and hides only its own stale line for an ECB row", () => {
    const rate = fxRateInfoForCurrency(info, "GBP", "EUR");
    expect(ecbReferenceDateForRate(rate)).toBe("2026-10-02");
    expect(shouldShowFxStaleLine(true, rate)).toBe(false);
  });

  it("follows the page flag for a currency with no known source", () => {
    expect(shouldShowFxStaleLine(true, null)).toBe(true);
    expect(shouldShowFxStaleLine(false, null)).toBe(false);
  });
});

describe("summarizeDisplayedFxPairs", () => {
  const usd = { native: "USD", kind: "fiat" as const };
  const cad = { native: "CAD", kind: "fiat" as const };
  const gbp = { native: "GBP", kind: "fiat" as const };

  it("notes only ECB pairs and keeps stale while a non-ECB pair is stale", () => {
    expect(summarizeDisplayedFxPairs([usd, cad, gbp], info, true)).toEqual({
      ecbDates: ["2026-10-02"],
      showStale: true,
    });
  });

  it("no note and no stale line for a live pair next to an unshown ECB pair", () => {
    expect(summarizeDisplayedFxPairs([usd], info, true)).toEqual({
      ecbDates: [],
      showStale: false,
    });
  });

  it("ECB-only pairs show the note and no stale line", () => {
    expect(summarizeDisplayedFxPairs([gbp], info, true)).toEqual({
      ecbDates: ["2026-10-02"],
      showStale: false,
    });
  });

  it("falls back to the page flag when no source is known", () => {
    expect(summarizeDisplayedFxPairs([usd], null, true).showStale).toBe(true);
  });
});
