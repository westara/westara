import { describe, expect, it } from "vitest";

import {
  type BulkInstrumentFeedRef,
  collectOldSymbolsForRename,
  hasUsablePricingTicker,
  pickInstrumentFeedSourceForRename,
} from "@/lib/captain/reports/logbook-bulk-instrument-feed-shared";

function feed(
  partial: Partial<BulkInstrumentFeedRef> &
    Pick<BulkInstrumentFeedRef, "symbol" | "pricingTicker">,
): BulkInstrumentFeedRef {
  return {
    name: null,
    assetClass: "eu_equity",
    isin: null,
    wkn: null,
    coingeckoId: null,
    quoteVerifiedAt: null,
    ...partial,
  };
}

describe("hasUsablePricingTicker", () => {
  it("requires a non-empty ticker", () => {
    expect(hasUsablePricingTicker("XETR:MSTR")).toBe(true);
    expect(hasUsablePricingTicker("  ")).toBe(false);
    expect(hasUsablePricingTicker(null)).toBe(false);
  });
});

describe("collectOldSymbolsForRename", () => {
  it("returns distinct previous symbols excluding the new label", () => {
    expect(
      collectOldSymbolsForRename(["870747", "870747", "MSTR"], "MSTR"),
    ).toEqual(["870747"]);
    expect(collectOldSymbolsForRename(["AAPL"], "AAPL")).toEqual([]);
  });
});

describe("pickInstrumentFeedSourceForRename", () => {
  it("still copies when the target listing is only the new nickname default", () => {
    const source = feed({
      symbol: "SOFI",
      pricingTicker: "SOFI",
      quoteVerifiedAt: new Date("2026-08-01"),
    });
    expect(
      pickInstrumentFeedSourceForRename({
        targetSymbol: "SOFITECH",
        target: feed({ symbol: "SOFITECH", pricingTicker: "SOFITECH" }),
        sources: [source],
      }),
    ).toEqual(source);
  });

  it("does not overwrite a target that already has a live listing", () => {
    expect(
      pickInstrumentFeedSourceForRename({
        targetSymbol: "MSTR",
        target: feed({
          symbol: "MSTR",
          pricingTicker: "MSTR",
          quoteVerifiedAt: new Date(),
        }),
        sources: [
          feed({
            symbol: "870747",
            pricingTicker: "XETR:MSTR",
            quoteVerifiedAt: new Date(),
          }),
        ],
      }),
    ).toBeNull();
  });

  it("copies feed from old WKN symbol onto new ticker when target is empty", () => {
    const source = feed({
      symbol: "870747",
      pricingTicker: "XETR:MSTR",
      wkn: "870747",
      quoteVerifiedAt: new Date("2026-01-01"),
    });
    expect(
      pickInstrumentFeedSourceForRename({
        targetSymbol: "MSTR",
        target: null,
        sources: [source],
      }),
    ).toEqual(source);
  });

  it("prefers verified sources among multiple old symbols", () => {
    const unverified = feed({
      symbol: "OLD1",
      pricingTicker: "X",
    });
    const verified = feed({
      symbol: "OLD2",
      pricingTicker: "XETR:SAP",
      quoteVerifiedAt: new Date("2026-02-01"),
    });
    expect(
      pickInstrumentFeedSourceForRename({
        targetSymbol: "SAP",
        target: feed({ symbol: "SAP", pricingTicker: "" }),
        sources: [unverified, verified],
      }),
    ).toEqual(verified);
  });

  it("returns null when no source has a listing", () => {
    expect(
      pickInstrumentFeedSourceForRename({
        targetSymbol: "FOO",
        target: null,
        sources: [feed({ symbol: "BAR", pricingTicker: "  " })],
      }),
    ).toBeNull();
  });
});
