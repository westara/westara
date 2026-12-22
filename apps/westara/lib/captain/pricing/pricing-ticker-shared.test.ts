import { describe, expect, it } from "vitest";
import { isValidEuPricingTicker } from "@/lib/captain/pricing/instrument-shared";
import {
  classifyIdentifier,
  detectMarket,
  isConcretePricingListing,
  isDerivativeYahooSymbol,
  polygonTickerCandidates,
  resolvePricingTickerSync,
  stockQuoteTickerCandidates,
  toPolygonTicker,
  toYfinanceSymbol,
  yfinanceTickerCandidates,
} from "@/lib/captain/pricing/pricing-ticker-shared";

describe("detectMarket", () => {
  it("detects EU from Yahoo suffix tickers", () => {
    expect(detectMarket("PCE1.DE")).toBe("EU");
    expect(detectMarket("SAP.DE")).toBe("EU");
    expect(detectMarket("TTE.PA")).toBe("EU");
  });

  it("detects EU from venue prefixes", () => {
    expect(detectMarket("XETR:SAP")).toBe("EU");
    expect(detectMarket("XPAR:TTE")).toBe("EU");
  });

  it("detects US equities", () => {
    expect(detectMarket("AAPL", "us_equity")).toBe("US");
    expect(detectMarket("MSTR")).toBe("US");
  });

  it("detects bitcoin via asset class", () => {
    expect(detectMarket("BTC", "bitcoin")).toBe("CRYPTO");
  });
});

describe("toYfinanceSymbol", () => {
  it("maps XETRA venue prefixes to .DE suffix", () => {
    expect(toYfinanceSymbol("XETR:SAP")).toBe("SAP.DE");
    expect(toYfinanceSymbol("XETR:PCE1")).toBe("PCE1.DE");
    expect(toYfinanceSymbol("XETR:OXY.DE")).toBe("OXY.DE");
  });

  it("maps Paris listings to .PA suffix", () => {
    expect(toYfinanceSymbol("XPAR:TTE")).toBe("TTE.PA");
  });

  it("keeps Yahoo suffix tickers unchanged", () => {
    expect(toYfinanceSymbol("SAP.DE")).toBe("SAP.DE");
    expect(toYfinanceSymbol("PCE1.DE")).toBe("PCE1.DE");
  });
});

describe("toPolygonTicker", () => {
  it("maps Yahoo suffix tickers to venue prefixes", () => {
    expect(toPolygonTicker("SAP.DE")).toBe("XETR:SAP");
    expect(toPolygonTicker("TTE.PA")).toBe("XPAR:TTE");
  });
});

describe("resolvePricingTickerSync", () => {
  it("resolves TotalEnergies alias to Paris listing", () => {
    expect(resolvePricingTickerSync("TOTALENERGIES", "eu_equity")).toBe(
      "XPAR:TTE",
    );
    expect(resolvePricingTickerSync("TTE", "eu_equity")).toBe("XPAR:TTE");
  });

  it("defaults bare EU symbols to XETR venue", () => {
    expect(resolvePricingTickerSync("SAP", "eu_equity")).toBe("XETR:SAP");
    expect(resolvePricingTickerSync("PCE1", "eu_equity")).toBe("XETR:PCE1");
  });

  it("maps OXY logbook label to Hamburg listing OPC.HM", () => {
    expect(resolvePricingTickerSync("OXY", "eu_equity")).toBe("OPC.HM");
  });

  it("maps Texas Pacific Land locals to Frankfurt 9WY.F", () => {
    expect(resolvePricingTickerSync("TPL", "eu_equity")).toBe("9WY.F");
    expect(resolvePricingTickerSync("9WY", "eu_equity")).toBe("9WY.F");
    expect(resolvePricingTickerSync("XFRA:9WY", "eu_equity")).toBe("XFRA:9WY");
    expect(resolvePricingTickerSync("9WY.F", "eu_equity")).toBe("9WY.F");
  });

  it("rejects Yahoo futures symbols", () => {
    expect(isDerivativeYahooSymbol("QM=F")).toBe(true);
    expect(isDerivativeYahooSymbol("OPC.HM")).toBe(false);
  });

  it("accepts Hamburg suffix as valid EU listing", () => {
    expect(isValidEuPricingTicker("OPC.HM")).toBe(true);
    expect(toYfinanceSymbol("OPC.HM")).toBe("OPC.HM");
  });

  it("does not prefix WKN or ISIN with a venue", () => {
    expect(resolvePricingTickerSync("851921", "eu_equity")).toBeNull();
    expect(resolvePricingTickerSync("DE0007164600", "eu_equity")).toBeNull();
  });

  it("preserves Yahoo suffix tickers", () => {
    expect(resolvePricingTickerSync("SAP.DE", "eu_equity")).toBe("SAP.DE");
  });
});

describe("classifyIdentifier", () => {
  it("classifies ISIN and WKN patterns", () => {
    expect(classifyIdentifier("DE0007164600")).toBe("isin");
    expect(classifyIdentifier("716460")).toBe("wkn");
    expect(classifyIdentifier("SAP.DE")).toBe("symbol");
    expect(classifyIdentifier("TOTALENERGIES")).toBe("name");
  });

  it("treats digit-leading Frankfurt locals as symbols, not names", () => {
    expect(classifyIdentifier("9WY")).toBe("symbol");
    expect(classifyIdentifier("1COV")).toBe("symbol");
    expect(classifyIdentifier("8TRA")).toBe("symbol");
    expect(classifyIdentifier("XFRA:9WY")).toBe("symbol");
    expect(classifyIdentifier("9WY.F")).toBe("symbol");
    expect(classifyIdentifier("A2QL4H")).toBe("wkn");
  });
});

describe("isConcretePricingListing", () => {
  it("keeps venue-prefixed digit-leading locals concrete", () => {
    expect(isConcretePricingListing("XFRA:9WY")).toBe(true);
    expect(isConcretePricingListing("9WY.F")).toBe(true);
    expect(isConcretePricingListing("XETR:SAP")).toBe(true);
  });

  it("rejects WKN-shaped and prose listings", () => {
    expect(isConcretePricingListing("XETR:A2QL4H")).toBe(false);
    expect(isConcretePricingListing("XETR:851921")).toBe(false);
    expect(isConcretePricingListing("TEXAS PACIFIC LAND")).toBe(false);
  });
});

describe("polygonTickerCandidates", () => {
  it("returns US symbols unchanged", () => {
    expect(polygonTickerCandidates("aapl", "us_equity")).toEqual(["AAPL"]);
  });

  it("adds EU exchange prefixes for eu_equity", () => {
    const candidates = polygonTickerCandidates("sap", "eu_equity");
    expect(candidates[0]).toBe("SAP");
    expect(candidates).toContain("XETR:SAP");
    expect(candidates).toContain("XFRA:SAP");
  });

  it("keeps prefixed tickers as-is", () => {
    expect(polygonTickerCandidates("XETR:SAP", "eu_equity")).toEqual([
      "XETR:SAP",
    ]);
  });

  it("includes polygon mapping for Yahoo suffix tickers", () => {
    expect(polygonTickerCandidates("SAP.DE", "eu_equity")).toContain(
      "XETR:SAP",
    );
    expect(polygonTickerCandidates("SAP.DE", "eu_equity")).toContain("SAP.DE");
  });
});

describe("yfinanceTickerCandidates", () => {
  it("includes Yahoo symbols for EU listings", () => {
    const candidates = yfinanceTickerCandidates("SAP", "eu_equity", "XETR:SAP");
    expect(candidates).toContain("SAP.DE");
  });

  it("covers PCE1.DE and SAP.DE directly", () => {
    expect(yfinanceTickerCandidates("PCE1", "etf", "PCE1.DE")).toContain(
      "PCE1.DE",
    );
    expect(yfinanceTickerCandidates("SAP", "eu_equity", "SAP.DE")).toContain(
      "SAP.DE",
    );
  });

  it("expands Topicus XETR:60D to 60D.F and never bare TOI", () => {
    const candidates = yfinanceTickerCandidates("TOI", "eu_equity", "XETR:60D");
    expect(candidates[0]).toBe("60D.DE");
    expect(candidates).toContain("60D.F");
    expect(candidates).not.toContain("TOI");
  });

  it("maps EU logbook TOI / Topicus away from US oncology TOI", () => {
    expect(resolvePricingTickerSync("TOI", "eu_equity")).toBe("60D.F");
    expect(resolvePricingTickerSync("TOPICUS", "eu_equity")).toBe("60D.F");
  });

  it("prefers Frankfurt before Xetra in same-local expansion order", () => {
    const candidates = yfinanceTickerCandidates("TOI", "eu_equity", "XETR:60D");
    // Explicit XETR maps to 60D.DE first, then expansion hits 60D.F next.
    expect(candidates[0]).toBe("60D.DE");
    expect(candidates[1]).toBe("60D.F");
  });
});

describe("stockQuoteTickerCandidates", () => {
  it("routes EU tickers to yfinance-first candidates", () => {
    const routes = stockQuoteTickerCandidates({
      symbol: "SAP",
      assetClass: "eu_equity",
      pricingTicker: "SAP.DE",
    });
    expect(routes.market).toBe("EU");
    expect(routes.yfinance).toContain("SAP.DE");
    expect(routes.polygon).toContain("SAP.DE");
  });

  it("routes US tickers without EU market flag", () => {
    const routes = stockQuoteTickerCandidates({
      symbol: "AAPL",
      assetClass: "us_equity",
      pricingTicker: "AAPL",
    });
    expect(routes.market).toBe("US");
    expect(routes.yfinance).toContain("AAPL");
  });
});
