import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fx/fx-service", () => ({
  getFxRateQuote: vi.fn(),
}));

import { getFxRateQuote } from "@/lib/captain/fx/fx-service";
import {
  defaultYahooEurRateResolver,
  fetchYfinanceQuote,
} from "@/lib/captain/pricing/yfinance-client";

const mockedFx = vi.mocked(getFxRateQuote);

/** ECB 30 Sep 2026: EUR per 1 unit. */
const EUR_PER: Record<string, number> = {
  USD: 1 / 1.1355,
  CHF: 1 / 0.9478,
  GBP: 1 / 0.85463,
  CAD: 1 / 1.6105,
  JPY: 1 / 178.27,
};
const USD_EUR = EUR_PER.USD;

function yahooResponse(meta: Record<string, unknown>) {
  return new Response(JSON.stringify({ chart: { result: [{ meta }] } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubYahoo(meta: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => yahooResponse(meta)),
  );
}

describe("fetchYfinanceQuote EUR conversion", () => {
  beforeEach(() => {
    mockedFx.mockImplementation(async (from: string, to = "EUR") => {
      const rate = EUR_PER[from];
      return {
        fromCurrency: from,
        toCurrency: to,
        rate: rate ?? 1,
        asOfDate: "2026-10-01",
        source: rate ? "polygon" : "missing",
        fetchedAt: "2026-10-01T08:00:00.000Z",
        stale: !rate,
      };
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("Quality repro: Nestlé NESN.SW €69.60 → ≈€79.33 (EURUSD 1.1294, EURCHF 0.9437)", async () => {
    const usdEurLive = 1 / 1.1294;
    const chfEurLive = 1 / 0.9437;
    mockedFx.mockImplementation(async (from: string, to = "EUR") => ({
      fromCurrency: from,
      toCurrency: to,
      rate: from === "CHF" ? chfEurLive : 1,
      asOfDate: "2026-10-01",
      source: from === "CHF" ? "polygon" : "missing",
      fetchedAt: "2026-10-01T08:40:00.000Z",
      stale: from !== "CHF",
    }));
    stubYahoo({ currency: "CHF", regularMarketPrice: 74.86 });
    const q = await fetchYfinanceQuote("NESN.SW", usdEurLive);
    // Old hard-coded factor: 74.86 × usdEur × 1.05.
    expect(74.86 * usdEurLive * 1.05).toBeCloseTo(69.6, 1);
    expect(q?.priceEur).toBeCloseTo(79.33, 1);
  });

  it("Quality repro: SHOP.TO no longer reads +42% (CAD priced as USD)", async () => {
    const usdEurLive = 1 / 1.1294;
    stubYahoo({ currency: "CAD", regularMarketPrice: 210.92 });
    const q = await fetchYfinanceQuote("SHOP.TO", usdEurLive);
    const correct = 210.92 / 1.6105;
    const old = 210.92 * usdEurLive;
    expect(old / correct).toBeCloseTo(1.426, 2);
    expect((q?.priceEur ?? 0) / correct).toBeCloseTo(1, 6);
  });

  it("NOK/DKK/HKD (which passed the 10× guard) get no quote without a real rate", async () => {
    for (const [ccy, sym, px] of [
      ["NOK", "EQNR.OL", 262.4],
      ["DKK", "NOVO-B.CO", 361.5],
      ["HKD", "0700.HK", 512],
    ] as const) {
      stubYahoo({ currency: ccy, regularMarketPrice: px });
      expect(await fetchYfinanceQuote(sym, USD_EUR)).toBeNull();
    }
  });

  it("prices a CHF (SIX) quote with the FX-service CHF→EUR rate", async () => {
    stubYahoo({ currency: "CHF", regularMarketPrice: 74.88 });
    const q = await fetchYfinanceQuote("NESN.SW", USD_EUR);
    // Before: 74.88 × 0.8807 × 1.05 = €69.24 (−12.4%).
    expect(q?.priceEur).toBeCloseTo(79.0, 1);
    expect(q?.nativeCurrency).toBe("CHF");
  });

  it("carries when the listing last traded, or null", async () => {
    stubYahoo({
      currency: "EUR",
      regularMarketPrice: 100,
      regularMarketTime: 1_766_595_600,
    });
    expect(
      (await fetchYfinanceQuote("SAP.DE", USD_EUR))?.marketTime?.toISOString(),
    ).toBe("2025-12-24T17:00:00.000Z");
    stubYahoo({ currency: "EUR", regularMarketPrice: 100 });
    expect(
      (await fetchYfinanceQuote("SAP.DE", USD_EUR))?.marketTime,
    ).toBeNull();
  });

  it("treats London GBp as pence (÷100) before FX", async () => {
    stubYahoo({ currency: "GBp", regularMarketPrice: 3520 });
    const q = await fetchYfinanceQuote("SHEL.L", USD_EUR);
    // Before: 3520 × 0.8807 × 1.17 = €3,627 (~88×).
    expect(q?.priceEur).toBeCloseTo(41.19, 1);
    expect(q?.nativeCurrency).toBe("GBP");
    expect(q?.priceNative).toBeCloseTo(35.2, 6);
  });

  it("prices JPY and CAD with their own rates, not as USD", async () => {
    stubYahoo({ currency: "JPY", regularMarketPrice: 2925 });
    const jpy = await fetchYfinanceQuote("7203.T", USD_EUR);
    // Before: 2925 × 0.8807 = €2,576 (~157×).
    expect(jpy?.priceEur).toBeCloseTo(16.41, 1);

    stubYahoo({ currency: "CAD", regularMarketPrice: 210.92 });
    const cad = await fetchYfinanceQuote("SHOP.TO", USD_EUR);
    // Before: 210.92 × 0.8807 = €185.76 (+42%).
    expect(cad?.priceEur).toBeCloseTo(130.97, 1);
  });

  it("returns no quote when the FX service has no rate", async () => {
    stubYahoo({ currency: "SEK", regularMarketPrice: 120 });
    const q = await fetchYfinanceQuote("VOLV-B.ST", USD_EUR);
    expect(q).toBeNull();
  });

  it("returns no quote when Yahoo omits the currency", async () => {
    stubYahoo({ regularMarketPrice: 50 });
    expect(await fetchYfinanceQuote("XYZ", USD_EUR)).toBeNull();
  });

  it("keeps USD on the caller's USD/EUR rate without an FX lookup", async () => {
    stubYahoo({ currency: "USD", regularMarketPrice: 100 });
    const q = await fetchYfinanceQuote("AAPL", USD_EUR);
    expect(q?.priceEur).toBeCloseTo(88.07, 2);
    expect(mockedFx).not.toHaveBeenCalled();
  });

  it("returns EUR quotes unchanged", async () => {
    stubYahoo({ currency: "EUR", regularMarketPrice: 63.2 });
    const q = await fetchYfinanceQuote("SAP.DE", USD_EUR);
    expect(q?.priceEur).toBe(63.2);
  });

  it("does not convert USD with the static fallback, and still converts GBP", async () => {
    const fallback = defaultYahooEurRateResolver(0.92, {
      usdEurIsFallback: true,
    });
    expect(await fallback("USD")).toBeNull();
    expect(await fallback("EUR")).toBe(1);
    expect(await fallback("GBP")).toBeCloseTo(EUR_PER.GBP, 6);
  });
});
