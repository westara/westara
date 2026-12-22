import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/pricing/yahoo-search-client", () => ({
  resolveTickerViaYahooSearch: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/pricing/openfigi-client", () => ({
  resolveOpenFigiListing: vi.fn(),
}));
vi.mock("@/lib/captain/pricing/yfinance-client", () => ({
  fetchYfinanceQuote: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/pricing/polygon-client", () => ({
  fetchPolygonQuote: vi.fn(async () => null),
  fetchPolygonUsdEur: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/pricing/finnhub-client", () => ({
  fetchFinnhubQuote: vi.fn(async () => null),
}));

import { resolveOpenFigiListing } from "@/lib/captain/pricing/openfigi-client";
import { resolveStockPricingTicker } from "@/lib/captain/pricing/stock-quote-router";
import { resolveTickerViaYahooSearch } from "@/lib/captain/pricing/yahoo-search-client";

const figi = vi.mocked(resolveOpenFigiListing);
const yahoo = vi.mocked(resolveTickerViaYahooSearch);

beforeEach(() => {
  figi.mockReset();
  yahoo.mockReset();
  yahoo.mockResolvedValue(null);
});

describe("resolveStockPricingTicker + OpenFIGI", () => {
  it("maps an ISIN-only unresolved row when catalog and Yahoo search miss", async () => {
    figi.mockResolvedValue({
      pricingTicker: "ABC.DE",
      exchCode: "GY",
      isEu: true,
    });
    const out = await resolveStockPricingTicker({
      symbol: "Some Name AG",
      assetClass: "eu_equity",
      isin: "DE0007164600",
      name: "Some Name AG",
    });
    expect(out).toBe("ABC.DE");
    expect(figi).toHaveBeenCalledWith({ isin: "DE0007164600", wkn: null });
  });

  it("maps a WKN-shaped explicit ticker", async () => {
    figi.mockResolvedValue({
      pricingTicker: "ABC.DE",
      exchCode: "GY",
      isEu: true,
    });
    const out = await resolveStockPricingTicker({
      symbol: "A1B2C3",
      assetClass: "eu_equity",
      pricingTicker: "A1B2C3",
      wkn: "A1B2C3",
    });
    expect(out).toBe("ABC.DE");
    expect(figi).toHaveBeenCalledWith({ isin: null, wkn: "A1B2C3" });
  });

  it("does not call OpenFIGI when Yahoo search already resolved", async () => {
    yahoo.mockResolvedValue({
      symbol: "SAP.DE",
      pricingTicker: "SAP.DE",
      name: "SAP",
      exchange: "GER",
      isEu: true,
      currency: "EUR",
    });
    const out = await resolveStockPricingTicker({
      symbol: "SAP",
      assetClass: "eu_equity",
      isin: "DE0007164600",
    });
    expect(out).toBe("SAP.DE");
    expect(figi).not.toHaveBeenCalled();
  });

  it("does not call OpenFIGI for a concrete listing or a plain symbol", async () => {
    expect(
      await resolveStockPricingTicker({
        symbol: "SAP",
        assetClass: "eu_equity",
        pricingTicker: "SAP.DE",
        isin: "DE0007164600",
      }),
    ).toBe("SAP.DE");
    expect(figi).not.toHaveBeenCalled();
  });

  it("stays null when OpenFIGI has no listing or throws", async () => {
    figi.mockResolvedValue(null);
    expect(
      await resolveStockPricingTicker({
        symbol: "A1B2C3",
        assetClass: "eu_equity",
        wkn: "A1B2C3",
      }),
    ).toBeNull();
    figi.mockRejectedValue(new Error("boom"));
    expect(
      await resolveStockPricingTicker({
        symbol: "A1B2C3",
        assetClass: "eu_equity",
        wkn: "A1B2C3",
      }),
    ).toBeNull();
  });
});
