import { describe, expect, it } from "vitest";

import {
  buildImportInstrumentSetup,
  collectImportInstrumentCandidates,
  mapImportAssetClass,
  matchExistingImportInstrument,
  planIsinBackfillFromKnownWkn,
} from "@/lib/captain/import/import-instruments-shared";

describe("import instruments shared", () => {
  it("maps Bitcoin from exchange and symbol", () => {
    expect(mapImportAssetClass(undefined, "BTC", "Kraken")).toBe("bitcoin");
    expect(mapImportAssetClass("us_equity", "BTC", null)).toBe("bitcoin");
    expect(mapImportAssetClass(undefined, "BTC.CFD")).toBe("bitcoin");
    expect(mapImportAssetClass(undefined, "ETH", "Kraken")).toBe("us_equity");
    expect(mapImportAssetClass(undefined, "ETH.CFD")).toBe("us_equity");
  });

  it("maps EUR and bank_cash accounts to cash", () => {
    expect(mapImportAssetClass(undefined, "EUR", null)).toBe("cash");
    expect(mapImportAssetClass(undefined, "USD", null, "bank_cash")).toBe(
      "cash",
    );
  });

  it("builds pricing ticker for US equity", () => {
    const setup = buildImportInstrumentSetup({ symbol: "AAPL" });
    expect(setup).toMatchObject({
      symbol: "AAPL",
      assetClass: "us_equity",
      pricingTicker: "AAPL",
      isin: null,
      wkn: null,
      coingeckoId: null,
    });
  });

  it("keeps us_equity when only an ISIN field is present (not a DE WKN book)", () => {
    // US books ship ISIN too — must not flip to XETR:AAPL / Europe-listed.
    const setup = buildImportInstrumentSetup({
      symbol: "AAPL",
      isin: "US0378331005",
    });
    expect(setup).toMatchObject({
      symbol: "AAPL",
      assetClass: "us_equity",
      pricingTicker: "AAPL",
      isin: "US0378331005",
      wkn: null,
    });
  });

  it("sets a CoinGecko id for an eToro crypto row and not for an eToro stock", () => {
    expect(
      buildImportInstrumentSetup({
        symbol: "LINK",
        assetClass: "us_equity",
        accountName: "eToro",
        etoroAssetType: "Crypto",
      }),
    ).toMatchObject({
      symbol: "LINK",
      assetClass: "us_equity",
      isin: null,
      coingeckoId: "chainlink",
    });
    expect(
      buildImportInstrumentSetup({
        symbol: "LTC",
        assetClass: "us_equity",
        accountName: "eToro",
      }),
    ).toMatchObject({
      assetClass: "us_equity",
      coingeckoId: "litecoin",
    });
    expect(
      buildImportInstrumentSetup({
        symbol: "AAPL",
        assetClass: "us_equity",
        accountName: "eToro",
        etoroAssetType: "Stocks",
      })?.coingeckoId,
    ).toBeNull();
    expect(
      buildImportInstrumentSetup({
        symbol: "SOL",
        assetClass: "us_equity",
        accountName: "eToro",
        etoroAssetType: "Stocks",
        isin: "US75971T3014",
      })?.coingeckoId,
    ).toBeNull();
    expect(
      buildImportInstrumentSetup({
        symbol: "LINK",
        assetClass: "us_equity",
        accountName: "Comdirect Depot",
      })?.coingeckoId,
    ).toBeNull();
  });

  it("builds coingecko id for BTC", () => {
    const setup = buildImportInstrumentSetup({
      symbol: "BTC",
      exchange: "Kraken",
    });
    expect(setup).toMatchObject({
      assetClass: "bitcoin",
      pricingTicker: "BTC",
      coingeckoId: "bitcoin",
    });
  });

  it("treats BTC.CFD as bitcoin with a bitcoin CoinGecko id", () => {
    const setup = buildImportInstrumentSetup({ symbol: "BTC.CFD" });
    expect(setup).toMatchObject({
      symbol: "BTC.CFD",
      assetClass: "bitcoin",
      coingeckoId: "bitcoin",
    });
  });

  it("prefers holdings asset class over inference", () => {
    const candidates = collectImportInstrumentCandidates({
      transactions: [{ symbol: "BTC", exchange: "Kraken" }],
      holdings: [{ symbol: "BTC", name: "Bitcoin", assetClass: "bitcoin" }],
    });
    expect(candidates).toHaveLength(1);
    const setup = buildImportInstrumentSetup(candidates[0]);
    expect(setup?.assetClass).toBe("bitcoin");
  });

  it("carries ISIN and WKN from holdings into setup", () => {
    const setup = buildImportInstrumentSetup({
      symbol: "SAP",
      assetClass: "eu_equity",
      isin: "DE0007164600",
      wkn: "716460",
    });
    expect(setup).toMatchObject({
      symbol: "SAP",
      isin: "DE0007164600",
      wkn: "716460",
      pricingTicker: "XETR:SAP",
    });
  });

  it("merges a nickname row and a remapped WKN onto one candidate", () => {
    const candidates = collectImportInstrumentCandidates({
      transactions: [
        {
          symbol: "QUAL",
          name: "Qualcomm",
          wkn: "883121",
          isin: "US7475251036",
        },
        {
          symbol: "883121",
          name: "QUALCOMM INC.",
          wkn: "883121",
        },
      ],
      holdings: [],
    });
    expect(candidates).toEqual([
      expect.objectContaining({
        symbol: "QUAL",
        wkn: "883121",
        isin: "US7475251036",
      }),
    ]);
  });

  it("merges identifiers when collecting import candidates", () => {
    const candidates = collectImportInstrumentCandidates({
      transactions: [{ symbol: "SAP", isin: "DE0007164600" }],
      holdings: [
        {
          symbol: "SAP",
          name: "SAP SE",
          assetClass: "eu_equity",
          wkn: "716460",
        },
      ],
    });
    expect(candidates).toEqual([
      expect.objectContaining({
        symbol: "SAP",
        isin: "DE0007164600",
        wkn: "716460",
      }),
    ]);
  });

  it("skips cash instruments", () => {
    expect(
      buildImportInstrumentSetup({ symbol: "EUR", assetClass: "cash" }),
    ).toBeNull();
  });

  it("seeds EU Price listing from catalogued WKN (not empty feed)", () => {
    const setup = buildImportInstrumentSetup({
      symbol: "851921",
      name: "Occidental Petroleum",
      wkn: "851921",
    });
    expect(setup).toMatchObject({
      symbol: "OXY",
      assetClass: "eu_equity",
      // Catalog OXY + EU alias OPC.HM — not bare US OXY / empty.
      pricingTicker: "OPC.HM",
      wkn: "851921",
      // Catalogued ISIN fills even when VB CSV only had WKN.
      isin: "US6745991058",
    });
  });

  it("fills catalogued ISIN and EU listing for Topicus WKN-only VB rows", () => {
    const setup = buildImportInstrumentSetup({
      symbol: "A2QGR3",
      name: "TOPICUS.COM REGISTERED SHARES O.N.",
      wkn: "A2QGR3",
    });
    expect(setup).toMatchObject({
      symbol: "TOI",
      wkn: "A2QGR3",
      isin: "CA89072T1021",
      assetClass: "eu_equity",
      // Catalog TOI + EU alias — not bare US TOI (wrong company).
      pricingTicker: "60D.F",
    });
  });

  it("joins a catalog ticker onto an existing nickname by ISIN", () => {
    const setup = buildImportInstrumentSetup({
      symbol: "883121",
      wkn: "883121",
      isin: "US7475251036",
    });
    expect(setup?.symbol).toBe("QCOM");
    expect(
      matchExistingImportInstrument(setup ?? { symbol: "QCOM" }, [
        { symbol: "QUAL", isin: "US7475251036", wkn: "883121" },
        { symbol: "883121", wkn: "883121", isin: null },
      ])?.symbol,
    ).toBe("QUAL");
  });

  it("reuses a leftover WKN instrument when no nickname exists", () => {
    expect(
      matchExistingImportInstrument(
        { symbol: "QCOM", wkn: "883121", isin: "US7475251036" },
        [{ symbol: "883121", wkn: "883121", isin: "US7475251036" }],
      )?.symbol,
    ).toBe("883121");
  });

  it("keeps an existing captain nickname and still stamps WKN/ISIN", () => {
    const setup = buildImportInstrumentSetup({
      symbol: "QUAL",
      name: "QUALCOMM INC.",
      wkn: "883121",
      isin: "US7475251036",
    });
    expect(setup).toMatchObject({
      symbol: "QUAL",
      wkn: "883121",
      isin: "US7475251036",
    });
  });

  it("persists reverse-catalog WKN/ISIN when CSV only shipped QCOM", () => {
    const setup = buildImportInstrumentSetup({
      symbol: "QCOM",
      name: "QUALCOMM INC.",
    });
    expect(setup).toMatchObject({
      symbol: "QCOM",
      wkn: "883121",
      isin: "US7475251036",
      assetClass: "eu_equity",
      pricingTicker: "QCI.F",
    });
  });

  it("keeps EU listing market when captain ticker remaps a depot WKN", () => {
    // User typed OXY in the instrument map; WKN/ISIN still on the trade.
    const setup = buildImportInstrumentSetup({
      symbol: "OXY",
      name: "Occidental Petroleum",
      wkn: "851921",
      isin: "US6745991058",
    });
    expect(setup).toMatchObject({
      symbol: "OXY",
      assetClass: "eu_equity",
      pricingTicker: "OPC.HM",
      wkn: "851921",
      isin: "US6745991058",
    });
  });

  it("plans ISIN backfill without overwriting existing ISINs", () => {
    expect(
      planIsinBackfillFromKnownWkn([
        {
          symbol: "A2QGR3",
          wkn: "A2QGR3",
          isin: null,
          pricingTicker: "TOI",
        },
        {
          symbol: "MSTR",
          wkn: "722713",
          isin: "US5949724083",
          pricingTicker: "MSTR",
        },
        {
          symbol: "UNKNOWN",
          wkn: "ZZZZZZ",
          isin: null,
          pricingTicker: "X",
        },
        {
          symbol: "NOFEED",
          wkn: "A2QGR3",
          isin: null,
          pricingTicker: "",
        },
        {
          symbol: "QCOM",
          wkn: null,
          isin: null,
          pricingTicker: "QCOM",
        },
      ]),
    ).toEqual([
      {
        symbol: "A2QGR3",
        isin: "CA89072T1021",
        wkn: "A2QGR3",
      },
      {
        symbol: "QCOM",
        isin: "US7475251036",
        wkn: "883121",
      },
    ]);
  });
});
