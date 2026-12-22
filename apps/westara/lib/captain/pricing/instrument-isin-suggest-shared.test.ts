import { describe, expect, it } from "vitest";

import {
  applyIsinSuggestion,
  buildIsinSuggestPayload,
  canSuggestInstrumentIsin,
  catalogIsinSuggestResult,
  parseGrokIsinSuggest,
} from "@/lib/captain/pricing/instrument-isin-suggest-shared";

describe("canSuggestInstrumentIsin", () => {
  it("refuses when a valid ISIN is already set", () => {
    expect(
      canSuggestInstrumentIsin({
        currentIsin: "US7475251036",
        name: "Qualcomm",
        wkn: "883121",
      }),
    ).toBe(false);
  });

  it("still suggests when the field is only a placeholder", () => {
    expect(
      canSuggestInstrumentIsin({
        currentIsin: "XXXMETA0DNH7",
        name: "METAPLANET INC.",
        wkn: "A0DNH7",
        symbol: "DN3",
      }),
    ).toBe(true);
  });

  it("allows a name or WKN when ISIN is blank", () => {
    expect(
      canSuggestInstrumentIsin({
        name: "QUALCOMM INC. DL-,0001",
        wkn: "883121",
      }),
    ).toBe(true);
    expect(canSuggestInstrumentIsin({ wkn: "883121" })).toBe(true);
    expect(canSuggestInstrumentIsin({ name: "AB" })).toBe(false);
    expect(canSuggestInstrumentIsin({})).toBe(false);
    expect(canSuggestInstrumentIsin({ symbol: "QCOM" })).toBe(true);
  });
});

describe("buildIsinSuggestPayload", () => {
  it("strips bank tails and never sends a WKN as the name", () => {
    expect(
      buildIsinSuggestPayload({
        name: "QUALCOMM INC. DL-,0001",
        wkn: "883121",
        listing: "QCI.F",
        symbol: "883121",
      }),
    ).toEqual({
      name: "QUALCOMM",
      wkn: "883121",
      listing: "QCI.F",
    });
  });
});

describe("catalogIsinSuggestResult", () => {
  it("resolves Qualcomm WKN from the catalog without Grok", () => {
    const result = catalogIsinSuggestResult({
      wkn: "883121",
      name: "QUALCOMM INC. DL-,0001",
    });
    expect(result).toMatchObject({
      isin: "US7475251036",
      source: "catalog",
      confidence: "high",
      wkn: "883121",
    });
  });

  it("resolves Qualcomm from the captain ticker without Grok", () => {
    expect(catalogIsinSuggestResult({ symbol: "QCOM" })).toMatchObject({
      isin: "US7475251036",
      source: "catalog",
      confidence: "high",
      wkn: "883121",
      listing: "QCI.F",
    });
  });

  it("returns null for an unknown WKN", () => {
    expect(catalogIsinSuggestResult({ wkn: "ZZZZZZ" })).toBeNull();
  });
});

describe("parseGrokIsinSuggest", () => {
  it("keeps a checksum-valid medium/high ISIN", () => {
    expect(
      parseGrokIsinSuggest({
        isin: "US7475251036",
        confidence: "high",
        listing: "qci.f",
      }),
    ).toMatchObject({
      isin: "US7475251036",
      source: "grok",
      confidence: "high",
      listing: "QCI.F",
    });
  });

  it("drops low confidence and bad check digits", () => {
    expect(
      parseGrokIsinSuggest({
        isin: "US7475251036",
        confidence: "low",
      }),
    ).toBeNull();
    expect(
      parseGrokIsinSuggest({
        isin: "US7475251035",
        confidence: "high",
      }),
    ).toBeNull();
  });
});

describe("applyIsinSuggestion", () => {
  it("fills blank ISIN/WKN and never overwrites an existing ISIN", () => {
    expect(
      applyIsinSuggestion(
        { isin: "", wkn: "883121" },
        {
          isin: "US7475251036",
          source: "grok",
          confidence: "medium",
          wkn: "883121",
          listing: "QCI.F",
        },
      ),
    ).toEqual({ isin: "US7475251036", wkn: "883121" });

    expect(
      applyIsinSuggestion(
        { isin: "DE0007164600", wkn: "" },
        {
          isin: "US7475251036",
          source: "grok",
          confidence: "high",
          wkn: "883121",
          listing: null,
        },
      ),
    ).toEqual({ isin: "DE0007164600", wkn: "883121" });

    expect(
      applyIsinSuggestion(
        { isin: "XXXMETA0DNH7", wkn: "A0DNH7" },
        {
          isin: "JP3481200008",
          source: "catalog",
          confidence: "high",
          wkn: "A0DNH7",
          listing: null,
        },
      ),
    ).toEqual({ isin: "JP3481200008", wkn: "A0DNH7" });
  });

  it("fills a blank Price listing from the suggestion", () => {
    expect(
      applyIsinSuggestion(
        { isin: "", wkn: "", pricingTicker: "" },
        {
          isin: "US7475251036",
          source: "catalog",
          confidence: "high",
          wkn: "883121",
          listing: "QCI.F",
        },
      ),
    ).toEqual({
      isin: "US7475251036",
      wkn: "883121",
      pricingTicker: "QCI.F",
    });

    expect(
      applyIsinSuggestion(
        { isin: "", wkn: "", pricingTicker: "QCOM" },
        {
          isin: "US7475251036",
          source: "catalog",
          confidence: "high",
          wkn: "883121",
          listing: "QCI.F",
        },
      ).pricingTicker,
    ).toBe("QCOM");
  });
});
