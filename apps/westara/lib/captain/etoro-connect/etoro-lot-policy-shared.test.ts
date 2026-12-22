import { describe, expect, it } from "vitest";

import {
  classifyEtoroLot,
  resolveEtoroTradeSymbol,
  shouldBookCfdSuffix,
} from "@/lib/captain/etoro-connect/etoro-lot-policy-shared";

describe("shouldBookCfdSuffix", () => {
  it("suffixes only crypto CFDs and GOLD/OIL/FX — not equity tickers", () => {
    expect(
      shouldBookCfdSuffix({
        symbol: "BTC",
        name: "Bitcoin",
        assetType: "Crypto",
        settlementType: "cfd",
      }),
    ).toBe(true);
    expect(
      shouldBookCfdSuffix({
        symbol: "ETH",
        name: "Ethereum",
        assetType: "Crypto",
        settlementType: "real",
      }),
    ).toBe(false);
    expect(
      shouldBookCfdSuffix({
        symbol: "GOLD",
        settlementType: "cfd",
      }),
    ).toBe(true);
    expect(
      shouldBookCfdSuffix({
        symbol: "IBIT",
        name: "iShares Bitcoin Trust",
        assetType: "CFDs",
        settlementType: "cfd",
      }),
    ).toBe(false);
    expect(
      shouldBookCfdSuffix({
        symbol: "AAPL",
        name: "Apple",
        assetType: "Stocks",
        settlementType: "cfd",
      }),
    ).toBe(false);
  });
});

describe("resolveEtoroTradeSymbol", () => {
  it("books BTC.CFD / ETH.CFD / GOLD.CFD and keeps IBIT", () => {
    expect(
      resolveEtoroTradeSymbol({
        symbol: "BTC",
        name: "Bitcoin",
        assetType: "Crypto",
        settlementType: "cfd",
      })?.symbol,
    ).toBe("BTC.CFD");
    expect(
      resolveEtoroTradeSymbol({
        symbol: "ETH",
        name: "Ethereum",
        assetType: "Crypto",
        settlementType: "cfd",
      })?.symbol,
    ).toBe("ETH.CFD");
    expect(
      resolveEtoroTradeSymbol({
        symbol: "GOLD",
        settlementType: "cfd",
      })?.symbol,
    ).toBe("GOLD.CFD");
    expect(
      resolveEtoroTradeSymbol({
        symbol: "IBIT",
        name: "iShares Bitcoin Trust",
        assetType: "CFDs",
        settlementType: "cfd",
      })?.symbol,
    ).toBe("IBIT");
  });
});

describe("classifyEtoroLot", () => {
  it("skips leverage, copy, and shorts; admits lev-1 CFDs", () => {
    expect(
      classifyEtoroLot({
        symbol: "AAPL",
        leverage: 5,
        assetType: "Stocks",
      }),
    ).toBe("leverage");
    expect(
      classifyEtoroLot({
        symbol: "AAPL",
        socialTradeId: 9,
        assetType: "Stocks",
      }),
    ).toBe("copy");
    expect(
      classifyEtoroLot({
        symbol: "AAPL",
        direction: "short",
        assetType: "Stocks",
      }),
    ).toBe("cfd");
    expect(
      classifyEtoroLot({
        symbol: "GOLD",
        settlementType: "cfd",
        leverage: 1,
      }),
    ).toBeNull();
    expect(
      classifyEtoroLot(
        {
          symbol: "AAPL",
          socialTradeId: 9,
          leverage: 5,
          assetType: "Stocks",
        },
        { copyBook: true },
      ),
    ).toBeNull();
    expect(
      classifyEtoroLot(
        {
          symbol: "AAPL",
          socialTradeId: 9,
          direction: "short",
          assetType: "Stocks",
        },
        { copyBook: true },
      ),
    ).toBe("cfd");
  });
});
