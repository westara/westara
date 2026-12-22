import { describe, expect, it } from "vitest";

import { buildWknSymbolRemap } from "@/lib/captain/fleet/holdings-symbol-heal-shared";

describe("buildWknSymbolRemap", () => {
  it("merges WKN logbook symbol into fleet ticker when pricing ticker matches holding", () => {
    const remap = buildWknSymbolRemap({
      instruments: [
        {
          symbol: "722713",
          wkn: "722713",
          pricingTicker: "XETR:MSTR",
        },
      ],
      holdings: [{ symbol: "MSTR", name: "Strategy" }],
      transactions: [
        {
          symbol: "722713",
          name: "STRATEGY INC. REG.SHARES CLASS A NEW DL-,001",
        },
        { symbol: "MSTR", name: "Strategy" },
      ],
    });

    expect(remap.get("722713")).toBe("MSTR");
  });

  it("prefers non-WKN instrument symbol when multiple share the same WKN", () => {
    const remap = buildWknSymbolRemap({
      instruments: [
        { symbol: "722713", wkn: "722713", pricingTicker: "" },
        { symbol: "MSTR", wkn: "722713", pricingTicker: "MSTR" },
      ],
      holdings: [{ symbol: "MSTR", name: "Strategy" }],
      transactions: [{ symbol: "722713", name: "Strategy Inc" }],
    });

    expect(remap.get("722713")).toBe("MSTR");
  });

  it("links WKN transactions to a ticker holding via matching security names", () => {
    const remap = buildWknSymbolRemap({
      instruments: [],
      holdings: [{ symbol: "MSTR", name: "strategy" }],
      transactions: [
        {
          symbol: "722713",
          name: "STRATEGY INC. REG.SHARES CLASS A NEW DL-,001",
        },
      ],
    });

    expect(remap.get("722713")).toBe("MSTR");
  });

  it("merges WKN rows onto a ticker holding when only transaction names overlap", () => {
    const remap = buildWknSymbolRemap({
      instruments: [],
      holdings: [
        {
          symbol: "722713",
          name: "STRATEGY INC. REG.SHARES CLASS A NEW DL-,001",
        },
        { symbol: "MSTR", name: "strategy" },
      ],
      transactions: [
        {
          symbol: "722713",
          name: "STRATEGY INC. REG.SHARES CLASS A NEW DL-,001",
        },
        { symbol: "MSTR", name: "strategy" },
      ],
    });

    expect(remap.get("722713")).toBe("MSTR");
  });

  it("merges Strategy WKN trades into an existing MSTR fleet holding on the same account", () => {
    const remap = buildWknSymbolRemap({
      instruments: [],
      holdings: [{ symbol: "MSTR", accountId: "acct-1", quantity: 660 }],
      transactions: [
        { symbol: "MSTR", accountId: "acct-1", name: "STRATEGY" },
        { symbol: "722713", accountId: "acct-1", name: "STRATEGY" },
      ],
    });

    expect(remap.get("722713")).toBe("MSTR");
  });

  it("does not merge unrelated WKN into the only ticker holding on an account", () => {
    const remap = buildWknSymbolRemap({
      instruments: [],
      holdings: [
        {
          symbol: "TOI",
          name: "TOPICUS",
          accountId: "acct-1",
          quantity: 500,
        },
      ],
      transactions: [
        { symbol: "TOI", accountId: "acct-1", name: "TOPICUS" },
        { symbol: "A2JEXP", accountId: "acct-1", name: "BOOKING HOLDINGS" },
      ],
    });

    expect(remap.get("A2JEXP")).toBeUndefined();
  });

  it("returns empty map when only one symbol uses the WKN", () => {
    const remap = buildWknSymbolRemap({
      instruments: [{ symbol: "722713", wkn: "722713", pricingTicker: "" }],
      holdings: [],
      transactions: [{ symbol: "722713", name: "Strategy Inc" }],
    });

    expect(remap.size).toBe(0);
  });
});
