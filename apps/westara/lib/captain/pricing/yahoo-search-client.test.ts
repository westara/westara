import { afterEach, describe, expect, it, vi } from "vitest";

import {
  resolveTickerViaYahooSearch,
  searchTickersViaYahoo,
} from "@/lib/captain/pricing/yahoo-search-client";

const yahooFixture = {
  quotes: [
    {
      exchange: "PAR",
      shortname: "AXA",
      quoteType: "EQUITY",
      symbol: "CS.PA",
      longname: "AXA SA",
    },
    {
      exchange: "FRA",
      shortname: "AXA S.A.",
      quoteType: "EQUITY",
      symbol: "AXA.F",
      longname: "AXA SA",
    },
    {
      exchange: "JPX",
      shortname: "AXYZ",
      quoteType: "EQUITY",
      symbol: "1381.T",
      longname: "AXYZ Co., Ltd.",
    },
  ],
};

describe("searchTickersViaYahoo", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns multiple equity matches and prefers EU listings", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => yahooFixture,
      }),
    );

    const results = await searchTickersViaYahoo("AXA", {
      preferEuListing: true,
      limit: 5,
    });

    expect(results).toHaveLength(3);
    expect(results[0]?.symbol).toBe("CS.PA");
    expect(results[0]?.isEu).toBe(true);
    expect(results[0]?.pricingTicker).toBe("XPAR:CS");
    expect(results[1]?.symbol).toBe("AXA.F");
    expect(results[2]?.symbol).toBe("1381.T");
  });

  it("excludes futures symbols from search results", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          quotes: [
            {
              exchange: "NYM",
              quoteType: "FUTURE",
              symbol: "QM=F",
              longname: "E-mini Crude Oil Futures",
            },
            {
              exchange: "HAM",
              quoteType: "EQUITY",
              symbol: "OPC.HM",
              longname: "Occidental Petroleum Corp",
            },
          ],
        }),
      }),
    );

    const results = await searchTickersViaYahoo("QM", {
      preferEuListing: true,
      limit: 5,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.symbol).toBe("OPC.HM");
  });

  it("allows bare symbol queries unlike resolveTickerViaYahooSearch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => yahooFixture,
      }),
    );

    const resolved = await resolveTickerViaYahooSearch("AXA");
    const listed = await searchTickersViaYahoo("AXA", {
      preferEuListing: true,
    });

    expect(resolved).toBeNull();
    expect(listed.length).toBeGreaterThan(0);
  });
});
