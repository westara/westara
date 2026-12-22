import { describe, expect, it } from "vitest";

import {
  formatInstrumentIdsLine,
  idsFromListingContext,
  isImportedBankIdTicker,
  symbolIdentifierKindHint,
} from "@/lib/captain/core/identity-shared";

describe("formatInstrumentIdsLine", () => {
  it("labels both WKN and ISIN when both present", () => {
    expect(
      formatInstrumentIdsLine({
        wkn: "a2qgr3",
        isin: "ca89072t1021",
      }),
    ).toBe("WKN A2QGR3 · ISIN CA89072T1021");
  });

  it("returns single labeled id and omits empty", () => {
    expect(formatInstrumentIdsLine({ wkn: "A2QGR3", isin: null })).toBe(
      "WKN A2QGR3",
    );
    expect(formatInstrumentIdsLine({ wkn: null, isin: "US0378331005" })).toBe(
      "ISIN US0378331005",
    );
  });

  it("returns null when neither is set", () => {
    expect(formatInstrumentIdsLine({ wkn: "  ", isin: null })).toBeNull();
  });
});

describe("isImportedBankIdTicker", () => {
  it("treats WKN and ISIN as bank IDs, not nicknames", () => {
    expect(isImportedBankIdTicker("883121")).toBe(true);
    expect(isImportedBankIdTicker("US7475251036")).toBe(true);
    expect(isImportedBankIdTicker("QCOM")).toBe(false);
    expect(isImportedBankIdTicker("9WY")).toBe(false);
  });
});

describe("symbolIdentifierKindHint", () => {
  it("flags WKN-shaped symbols", () => {
    expect(symbolIdentifierKindHint("A2QGR3")).toEqual({ kind: "wkn" });
  });

  it("flags ISIN-shaped symbols", () => {
    expect(symbolIdentifierKindHint("US0378331005")).toEqual({ kind: "isin" });
  });

  it("ignores normal tickers", () => {
    expect(symbolIdentifierKindHint("AAPL")).toBeNull();
    expect(symbolIdentifierKindHint("PCE1")).toBeNull();
  });
});

describe("idsFromListingContext", () => {
  it("backfills ISIN from search query without overwriting", () => {
    expect(
      idsFromListingContext({
        searchQuery: "US0378331005",
        displaySymbol: "AAPL",
        isin: "",
        wkn: "",
        effectiveIsin: "",
        effectiveWkn: "",
      }),
    ).toEqual({ isin: "US0378331005", wkn: "" });

    expect(
      idsFromListingContext({
        searchQuery: "US0378331005",
        displaySymbol: "AAPL",
        isin: "DE0007164600",
        wkn: "",
        effectiveIsin: "",
        effectiveWkn: "",
      }).isin,
    ).toBe("DE0007164600");
  });

  it("backfills WKN from display symbol", () => {
    expect(
      idsFromListingContext({
        searchQuery: "Topicus",
        displaySymbol: "A2QGR3",
        isin: "",
        wkn: "",
        effectiveIsin: "",
        effectiveWkn: "",
      }),
    ).toEqual({ isin: "", wkn: "A2QGR3" });
  });
});
