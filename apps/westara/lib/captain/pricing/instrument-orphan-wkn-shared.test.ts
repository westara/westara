import { describe, expect, it } from "vitest";

import {
  planOrphanWknInstrumentCleanup,
  resolveCanonicalSymbolForWknInstrument,
} from "@/lib/captain/pricing/instrument-orphan-wkn-shared";

describe("resolveCanonicalSymbolForWknInstrument", () => {
  it("uses catalog ticker for known WKN", () => {
    expect(
      resolveCanonicalSymbolForWknInstrument(
        { symbol: "722713", wkn: "722713" },
        [],
      ),
    ).toBe("MSTR");
  });

  it("prefers sibling QUAL over catalog QCOM for leftover Qualcomm WKN", () => {
    expect(
      resolveCanonicalSymbolForWknInstrument(
        { symbol: "883121", wkn: "883121", isin: "US7475251036" },
        [
          { symbol: "883121", wkn: "883121", isin: "US7475251036" },
          { symbol: "QUAL", wkn: "883121", isin: "US7475251036" },
        ],
      ),
    ).toBe("QUAL");
  });

  it("prefers sibling market symbol with same WKN", () => {
    expect(
      resolveCanonicalSymbolForWknInstrument(
        { symbol: "716460", wkn: "716460" },
        [
          { symbol: "716460", wkn: "716460" },
          { symbol: "SAP", wkn: "716460", isin: "DE0007164600" },
        ],
      ),
    ).toBe("SAP");
  });
});

describe("planOrphanWknInstrumentCleanup", () => {
  it("merge-deletes WKN instrument when captain ticker exists and WKN is not live", () => {
    const actions = planOrphanWknInstrumentCleanup({
      instruments: [
        {
          symbol: "722713",
          wkn: "722713",
          pricingTicker: "XETR:MSTR",
          name: "Strategy",
          isin: "US5949724083",
        },
        {
          symbol: "MSTR",
          wkn: null,
          pricingTicker: "MSTR",
          name: "MicroStrategy",
          isin: null,
        },
      ],
      liveSymbols: ["MSTR"],
    });

    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      kind: "merge_delete",
      orphanSymbol: "722713",
      targetSymbol: "MSTR",
      patchTarget: {
        wkn: "722713",
        isin: "US5949724083",
        pricingTicker: "MSTR",
        name: "MicroStrategy",
      },
    });
  });

  it("merge-deletes leftover 883121 into QUAL, not rename to QCOM", () => {
    const actions = planOrphanWknInstrumentCleanup({
      instruments: [
        {
          symbol: "883121",
          wkn: "883121",
          isin: "US7475251036",
          pricingTicker: "QCI.F",
        },
        {
          symbol: "QUAL",
          wkn: "883121",
          isin: "US7475251036",
          pricingTicker: "QCOM",
        },
      ],
      liveSymbols: ["QUAL"],
    });
    expect(actions).toEqual([
      expect.objectContaining({
        kind: "merge_delete",
        orphanSymbol: "883121",
        targetSymbol: "QUAL",
      }),
    ]);
  });

  it("renames orphan WKN instrument when captain ticker row is missing", () => {
    const actions = planOrphanWknInstrumentCleanup({
      instruments: [
        {
          symbol: "A2QGR3",
          wkn: "A2QGR3",
          pricingTicker: "60D.F",
          isin: "CA89072T1021",
        },
      ],
      liveSymbols: ["TOI"],
    });

    expect(actions).toEqual([
      { kind: "rename", fromSymbol: "A2QGR3", toSymbol: "TOI" },
    ]);
  });

  it("keeps WKN instrument when still live in transactions", () => {
    const actions = planOrphanWknInstrumentCleanup({
      instruments: [{ symbol: "722713", wkn: "722713", pricingTicker: "MSTR" }],
      liveSymbols: ["722713"],
    });
    expect(actions).toEqual([]);
  });

  it("does not delete market symbols even if unused", () => {
    const actions = planOrphanWknInstrumentCleanup({
      instruments: [{ symbol: "MSTR", wkn: "722713", pricingTicker: "MSTR" }],
      liveSymbols: [],
    });
    expect(actions).toEqual([]);
  });

  it("prefers target listing when usable, else orphan listing", () => {
    const withTargetListing = planOrphanWknInstrumentCleanup({
      instruments: [
        {
          symbol: "851921",
          wkn: "851921",
          pricingTicker: "OPC.HM",
        },
        {
          symbol: "OXY",
          wkn: null,
          pricingTicker: "OXY",
        },
      ],
      liveSymbols: ["OXY"],
    });
    expect(withTargetListing[0]).toMatchObject({
      kind: "merge_delete",
      patchTarget: { pricingTicker: "OXY", wkn: "851921" },
    });

    const orphanHasListing = planOrphanWknInstrumentCleanup({
      instruments: [
        {
          symbol: "851921",
          wkn: "851921",
          pricingTicker: "OPC.HM",
        },
        {
          symbol: "OXY",
          wkn: null,
          pricingTicker: "851921",
        },
      ],
      liveSymbols: ["OXY"],
    });
    expect(orphanHasListing[0]).toMatchObject({
      kind: "merge_delete",
      patchTarget: { pricingTicker: "OPC.HM" },
    });
  });
});
