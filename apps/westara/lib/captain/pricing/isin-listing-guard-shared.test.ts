import { describe, expect, it } from "vitest";

import {
  isinListingMismatchMessage,
  shouldBlockIsinListingMismatch,
} from "@/lib/captain/pricing/isin-listing-guard-shared";

describe("shouldBlockIsinListingMismatch", () => {
  it("allows dual listing BKNG vs PCE1.F when quote name matches Booking", () => {
    expect(
      shouldBlockIsinListingMismatch({
        isinSuggestedTicker: "BKNG",
        resolvedTicker: "PCE1.F",
        instrumentName: "BOOKING HOLDINGS",
        quoteDisplayName: "Booking Holdings Inc.",
      }),
    ).toBe(false);
  });

  it("allows same local symbol across venue forms", () => {
    expect(
      shouldBlockIsinListingMismatch({
        isinSuggestedTicker: "XFRA:PCE1",
        resolvedTicker: "PCE1.F",
        instrumentName: "BOOKING HOLDINGS",
        quoteDisplayName: "Booking Holdings Inc.",
      }),
    ).toBe(false);
  });

  it("blocks wrong-company listing when names disagree", () => {
    expect(
      shouldBlockIsinListingMismatch({
        isinSuggestedTicker: "BKNG",
        resolvedTicker: "SAP.DE",
        instrumentName: "BOOKING HOLDINGS",
        quoteDisplayName: "SAP SE",
      }),
    ).toBe(true);
  });

  it("does not block when suggested ticker is missing", () => {
    expect(
      shouldBlockIsinListingMismatch({
        isinSuggestedTicker: null,
        resolvedTicker: "PCE1.F",
        instrumentName: "BOOKING",
        quoteDisplayName: "Booking Holdings Inc.",
      }),
    ).toBe(false);
  });

  it("blocks ticker mismatch when instrument name is missing (no dual-list trust)", () => {
    expect(
      shouldBlockIsinListingMismatch({
        isinSuggestedTicker: "BKNG",
        resolvedTicker: "SAP.DE",
        instrumentName: null,
        quoteDisplayName: "SAP SE",
      }),
    ).toBe(true);
  });
});

describe("isinListingMismatchMessage", () => {
  it("mentions Yahoo suggestion", () => {
    expect(
      isinListingMismatchMessage("PCE1.F", "US09857L1089", "BKNG"),
    ).toContain("BKNG");
  });
});
