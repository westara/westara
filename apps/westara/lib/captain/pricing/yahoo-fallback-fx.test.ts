/**
 * Quality gate on #31, residual (2): built-in fallback FX rates counted as
 * real FX. CAD 0.68 vs ≈0.6212 = +9.47% on every Canadian price; USD 0.92 vs
 * ≈0.8848 = +3.98%. Real Yahoo client / router code, stubbed HTTP.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  cad: { rate: 0.68, source: "fallback" } as { rate: number; source: string },
  yahooFxUp: true,
}));

vi.mock("@/lib/captain/fx/fx-service", () => ({
  FX_FALLBACK_SOURCE: "fallback",
  getFxRateQuote: async (from: string) =>
    from === "CAD" ? state.cad : { rate: 0, source: "missing" },
}));

const CAD_EUR_REAL = 0.68 / 1.0947;
const USD_EUR_REAL = 0.8848;
/** SHOP.TO close in CAD behind Quality's €131.02. */
const SHOP_CAD = 131.02 / CAD_EUR_REAL;

function chart(meta: Record<string, unknown>) {
  return new Response(JSON.stringify({ chart: { result: [{ meta }] } }), {
    status: 200,
  });
}

beforeEach(() => {
  state.cad = { rate: 0.68, source: "fallback" };
  state.yahooFxUp = true;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL | string) => {
      const url = String(input);
      if (url.includes("SHOP.TO")) {
        return chart({
          regularMarketPrice: SHOP_CAD,
          currency: "CAD",
          longName: "Shopify Inc.",
        });
      }
      if (url.includes("USDEUR%3DX") || url.includes("USDEUR=X")) {
        return state.yahooFxUp
          ? chart({ regularMarketPrice: USD_EUR_REAL, currency: "EUR" })
          : new Response("down", { status: 503 });
      }
      return new Response("not found", { status: 404 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Yahoo quote with a fallback FX rate", () => {
  it("SHOP.TO with the CAD 0.68 fallback: no quote instead of +9.47%", async () => {
    const { fetchYfinanceQuote } = await import(
      "@/lib/captain/pricing/yfinance-client"
    );
    const q = await fetchYfinanceQuote("SHOP.TO", USD_EUR_REAL);
    // Before: priceEur = 210.92 × 0.68 = €143.43 (+9.47%), stored as fresh.
    expect((SHOP_CAD * 0.68) / 131.02 - 1).toBeCloseTo(0.0947, 4);
    expect(q).toBeNull();
  });

  it("SHOP.TO with a real CAD rate is exact", async () => {
    state.cad = { rate: CAD_EUR_REAL, source: "yahoo_fx" };
    const { fetchYfinanceQuote } = await import(
      "@/lib/captain/pricing/yfinance-client"
    );
    const q = await fetchYfinanceQuote("SHOP.TO", USD_EUR_REAL);
    expect(q?.priceEur).toBeCloseTo(131.02, 2);
    expect(q?.nativeCurrency).toBe("CAD");
  });
});

describe("USD/EUR for a keyless refresh", () => {
  const keyless = {
    polygonApiKey: null,
    finnhubApiKey: null,
    alphaVantageApiKey: null,
    coingeckoApiKey: null,
    eurUsdFallback: 0.92,
  } as never;

  it("uses the keyless Yahoo rate (real), not the 0.92 fallback", async () => {
    const { fetchUsdEurRateQuote } = await import(
      "@/lib/captain/pricing/stock-quote-router"
    );
    // Before: fetchUsdEurRate returned 0.92 whenever no Polygon/AV key was set.
    expect(await fetchUsdEurRateQuote(keyless)).toEqual({
      rate: USD_EUR_REAL,
      fallback: false,
    });
  });

  it("flags the 0.92 fallback when no provider answers", async () => {
    state.yahooFxUp = false;
    const { fetchUsdEurRateQuote } = await import(
      "@/lib/captain/pricing/stock-quote-router"
    );
    expect(await fetchUsdEurRateQuote(keyless)).toEqual({
      rate: 0.92,
      fallback: true,
    });
  });
});
