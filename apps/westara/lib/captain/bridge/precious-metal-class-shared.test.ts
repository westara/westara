import { describe, expect, it } from "vitest";

import { classifyTreasuryBucket } from "@/lib/captain/bridge/treasury-shared";

import { preciousMetalClassFromInstrument } from "./precious-metal-class-shared";

describe("preciousMetalClassFromInstrument", () => {
  it("classifies a known gold ETC by ISIN", () => {
    expect(
      preciousMetalClassFromInstrument({
        isin: "de000a0s9gb0",
        name: "Deutsche Börse Commodities",
        assetClass: "eu_equity",
        symbol: "4GLD",
      }),
    ).toEqual({ metal: "gold", form: "certificate_etc" });
  });

  it("classifies silver, platinum, and palladium ISINs", () => {
    expect(
      preciousMetalClassFromInstrument({
        isin: "JE00B1VS3333",
        assetClass: "etf",
      })?.metal,
    ).toBe("silver");
    expect(
      preciousMetalClassFromInstrument({
        isin: "IE00B4NCWG09",
        assetClass: "etf",
      })?.metal,
    ).toBe("silver");
    expect(
      preciousMetalClassFromInstrument({
        isin: "JE00B1VS2W53",
        assetClass: "etf",
      })?.metal,
    ).toBe("platinum");
    expect(
      preciousMetalClassFromInstrument({
        isin: "JE00B1VS3002",
        assetClass: "etf",
      })?.metal,
    ).toBe("palladium");
  });

  it("accepts a clear product name when the ISIN is missing", () => {
    expect(
      preciousMetalClassFromInstrument({
        name: "Xetra-Gold",
        assetClass: "eu_equity",
      }),
    ).toEqual({ metal: "gold", form: "certificate_etc" });
    expect(
      preciousMetalClassFromInstrument({
        name: "iShares Physical Silver ETC",
        assetClass: "etf",
      })?.metal,
    ).toBe("silver");
    expect(
      preciousMetalClassFromInstrument({
        name: "WisdomTree Physical Platinum ETC",
        assetClass: "etf",
      })?.metal,
    ).toBe("platinum");
    expect(
      preciousMetalClassFromInstrument({
        name: "physisches Palladium ETC",
        assetClass: "etf",
      })?.metal,
    ).toBe("palladium");
  });

  it("leaves miner shares and miner ETFs in the listing class", () => {
    expect(
      preciousMetalClassFromInstrument({
        name: "VanEck Gold Miners UCITS ETF",
        assetClass: "etf",
        symbol: "GDX",
      }),
    ).toBeNull();
    expect(
      preciousMetalClassFromInstrument({
        name: "Newmont Corporation",
        assetClass: "us_equity",
        symbol: "NEM",
      }),
    ).toBeNull();
    expect(
      preciousMetalClassFromInstrument({
        name: "Barrick Gold Corporation",
        assetClass: "us_equity",
        symbol: "GOLD",
      }),
    ).toBeNull();
    expect(
      preciousMetalClassFromInstrument({
        name: "Agnico Eagle Mines",
        assetClass: "us_equity",
      }),
    ).toBeNull();
  });

  it("does not treat the ticker GOLD or a gold-share ETF as bullion", () => {
    expect(
      preciousMetalClassFromInstrument({
        symbol: "GOLD",
        name: "GOLD",
        assetClass: "us_equity",
      }),
    ).toBeNull();
    expect(
      preciousMetalClassFromInstrument({
        name: "SPDR Gold Shares",
        assetClass: "etf",
        symbol: "GLD",
      }),
    ).toBeNull();
  });

  it("ignores cash and Bitcoin even with a gold name", () => {
    expect(
      preciousMetalClassFromInstrument({
        name: "Xetra-Gold",
        assetClass: "cash",
        isin: "DE000A0S9GB0",
      }),
    ).toBeNull();
    expect(
      preciousMetalClassFromInstrument({
        name: "Physical Gold ETC",
        assetClass: "bitcoin",
        symbol: "BTC",
      }),
    ).toBeNull();
  });
});

describe("treasury bucket for a gold ETC", () => {
  it("stays in securities, with the quote book", () => {
    expect(
      classifyTreasuryBucket({
        symbol: "4GLD",
        assetClass: "eu_equity",
        marketValue: 1000,
      }),
    ).toBe("equities");
  });
});
