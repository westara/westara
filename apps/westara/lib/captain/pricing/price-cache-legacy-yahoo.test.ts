import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fx/fx-service", () => ({
  getFxRateQuote: vi.fn(async (from: string, to = "EUR") => ({
    fromCurrency: from,
    toCurrency: to,
    rate: from === "GBP" ? 1 / 0.85463 : 1,
    asOfDate: "2026-10-01",
    source: from === "GBP" ? "polygon" : "missing",
    fetchedAt: "2026-10-01T08:00:00.000Z",
    stale: from !== "GBP",
  })),
}));

import {
  decidePriceCacheWrite,
  LEGACY_YAHOO_CACHE_SOURCE,
  trustedPreviousCachePrice,
  YAHOO_FX_CACHE_SOURCE,
} from "@/lib/captain/pricing/price-cache-source-shared";
import { fetchYfinanceQuote } from "@/lib/captain/pricing/yfinance-client";

const USD_EUR = 1 / 1.1294;
/** Old code: 3,520 GBp read as £3,520 × usdEur × 1.17 = €3,646.6 (~88×). */
const LEGACY_GBP_ROW = {
  price: (3520 * USD_EUR * 1.17).toFixed(6),
  source: LEGACY_YAHOO_CACHE_SOURCE,
};

describe("legacy Yahoo price_cache rows do not block the corrected quote", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("legacy GBp row at ×88 + correct new quote → accepted and stored as yfinance_fx", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              chart: {
                result: [
                  { meta: { currency: "GBp", regularMarketPrice: 3520 } },
                ],
              },
            }),
            { status: 200 },
          ),
      ),
    );
    const quote = await fetchYfinanceQuote("SHEL.L", USD_EUR);
    expect(quote?.priceEur).toBeCloseTo(41.19, 1);
    expect(quote?.source).toBe(YAHOO_FX_CACHE_SOURCE);

    const ratio = Number(LEGACY_GBP_ROW.price) / (quote?.priceEur ?? 1);
    expect(ratio).toBeGreaterThan(80);

    // Cron path: no avg-cost hint.
    const decision = decidePriceCacheWrite({
      nextPriceEur: quote?.priceEur ?? 0,
      existing: LEGACY_GBP_ROW,
    });
    expect(decision).toEqual({ action: "write", previousPriceEur: null });
  });

  it("keeps the 10× guard for new-vs-new rows (yfinance_fx and other providers)", () => {
    for (const source of [YAHOO_FX_CACHE_SOURCE, "polygon_last", "finnhub"]) {
      const d = decidePriceCacheWrite({
        nextPriceEur: 3646.6,
        existing: { price: "41.19", source },
      });
      expect(d.action).toBe("reject");
      expect(d.previousPriceEur).toBeCloseTo(41.19, 6);
    }
    expect(
      decidePriceCacheWrite({
        nextPriceEur: 42.0,
        existing: { price: "41.19", source: YAHOO_FX_CACHE_SOURCE },
      }).action,
    ).toBe("write");
  });

  it("still applies the avg-cost reference against a legacy row", () => {
    // Legacy prior ignored, but a quote 88× off the EUR avg cost is rejected.
    expect(
      decidePriceCacheWrite({
        nextPriceEur: 3646.6,
        existing: LEGACY_GBP_ROW,
        avgCostEur: 40,
      }).action,
    ).toBe("reject");
  });

  it("trustedPreviousCachePrice ignores only the legacy source", () => {
    expect(trustedPreviousCachePrice(LEGACY_GBP_ROW)).toBeNull();
    expect(
      trustedPreviousCachePrice({ price: "41.19", source: "yfinance_fx" }),
    ).toBeCloseTo(41.19, 6);
    expect(trustedPreviousCachePrice(undefined)).toBeNull();
  });

  it("price-service stock write path uses the decision (not raw prior price)", () => {
    const src = readFileSync(
      path.join(process.cwd(), "lib/captain/pricing/price-cache-refresh.ts"),
      "utf8",
    );
    // S0: the shared-row guard (legacy `yfinance` rows are still never the
    // reference, see shared-price-guard-shared.test.ts).
    expect(src).toContain("decideSharedPriceWrite({");
    expect(src).not.toContain(
      "const previousPriceBase = num(existing?.price);",
    );
  });
});
