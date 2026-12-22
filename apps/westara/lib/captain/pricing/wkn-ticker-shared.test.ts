import { describe, expect, it } from "vitest";

import {
  catalogEuListingAliases,
  companyNameHintForSymbol,
  companyNameHintForWkn,
  knownIsinForSymbol,
  knownIsinForWkn,
  knownPricingTickerForSymbol,
  knownPricingTickerForWkn,
  knownTickerForIsin,
  knownTickerForWkn,
  knownWknForSymbol,
  knownWknIdentity,
  listKnownWknIdentities,
} from "@/lib/captain/pricing/wkn-ticker-shared";

describe("knownTickerForWkn", () => {
  it("maps Strategy WKN 722713 to MSTR", () => {
    expect(knownTickerForWkn("722713")).toBe("MSTR");
  });

  it("maps other known WKNs", () => {
    expect(knownTickerForWkn("A0DNH7")).toBe("DN3");
    expect(knownTickerForWkn("A2QGR3")).toBe("TOI");
    expect(knownTickerForWkn("851921")).toBe("OXY");
    expect(knownTickerForWkn("A2QL4H")).toBe("TPL");
    expect(knownTickerForWkn("883121")).toBe("QCOM");
    expect(knownTickerForWkn("886738")).toBe("YPF");
  });

  it("returns null for unknown WKNs", () => {
    expect(knownTickerForWkn("ZZZZZZ")).toBeNull();
  });
});

describe("knownIsinForWkn", () => {
  it("fills Topicus ISIN used on VR position screens", () => {
    expect(knownIsinForWkn("a2qgr3")).toBe("CA89072T1021");
    expect(knownWknIdentity("A2QGR3")).toMatchObject({
      ticker: "TOI",
      isin: "CA89072T1021",
      pricingTicker: "60D.F",
      name: "Topicus",
    });
  });

  it("returns null for unknown or empty WKN", () => {
    expect(knownIsinForWkn("ZZZZZZ")).toBeNull();
    expect(knownIsinForWkn(null)).toBeNull();
    expect(knownIsinForWkn("  ")).toBeNull();
  });
});

describe("reverse catalog ticker → WKN/ISIN", () => {
  it("fills Qualcomm IDs from the captain ticker", () => {
    expect(knownWknForSymbol("QCOM")).toBe("883121");
    expect(knownIsinForSymbol("QCOM")).toBe("US7475251036");
    expect(knownTickerForIsin("US7475251036")).toBe("QCOM");
    expect(knownWknForSymbol("QCI")).toBe("883121");
  });

  it("returns null for unknown tickers", () => {
    expect(knownWknForSymbol("AAPL")).toBeNull();
    expect(knownIsinForSymbol("AAPL")).toBeNull();
    expect(knownTickerForIsin("US0378331005")).toBeNull();
  });
});

describe("knownPricingTickerForWkn / Symbol", () => {
  it("pins EU listings that differ from bare ticker", () => {
    expect(knownPricingTickerForWkn("A2QGR3")).toBe("60D.F");
    expect(knownPricingTickerForWkn("851921")).toBe("OPC.HM");
    expect(knownPricingTickerForWkn("906866")).toBe("AMZ.F");
    expect(knownPricingTickerForWkn("A2QL4H")).toBe("9WY.F");
    expect(knownPricingTickerForWkn("883121")).toBe("QCI.F");
    expect(knownPricingTickerForSymbol("TOI")).toBe("60D.F");
    expect(knownPricingTickerForSymbol("OXY")).toBe("OPC.HM");
    expect(knownPricingTickerForSymbol("OPC")).toBe("OPC.HM");
    expect(knownPricingTickerForSymbol("TPL")).toBe("9WY.F");
    expect(knownPricingTickerForSymbol("9WY")).toBe("9WY.F");
  });

  it("returns null when bare ticker is the feed code", () => {
    expect(knownPricingTickerForWkn("722713")).toBeNull();
    expect(knownPricingTickerForSymbol("MSTR")).toBeNull();
  });
});

describe("companyNameHintForWkn / Symbol", () => {
  it("resolves search names from the catalog", () => {
    expect(companyNameHintForWkn("A0DNH7")).toBe("Metaplanet");
    expect(companyNameHintForWkn("A2QGR3")).toBe("Topicus");
    expect(companyNameHintForWkn("A2QL4H")).toBe("Texas Pacific Land");
    expect(companyNameHintForSymbol("OXY")).toBe("Occidental Petroleum");
    expect(companyNameHintForSymbol("OPC")).toBe("Occidental Petroleum");
    expect(companyNameHintForSymbol("YPF")).toBe("YPF S.A.");
    expect(companyNameHintForWkn("886738")).toBe("YPF S.A.");
    expect(companyNameHintForWkn("unknown")).toBeNull();
  });
});

describe("catalogEuListingAliases", () => {
  it("exports ticker and local-listing keys for resolvePricingTickerSync", () => {
    const aliases = catalogEuListingAliases();
    expect(aliases.TOI).toBe("60D.F");
    expect(aliases.OXY).toBe("OPC.HM");
    expect(aliases.OPC).toBe("OPC.HM");
    expect(aliases.AMZN).toBe("AMZ.F");
    expect(aliases.TPL).toBe("9WY.F");
    expect(aliases["9WY"]).toBe("9WY.F");
  });

  it("lists every catalog entry with a WKN key", () => {
    const all = listKnownWknIdentities();
    expect(all.length).toBeGreaterThanOrEqual(8);
    expect(all.every((row) => row.wkn && row.ticker)).toBe(true);
  });
});
