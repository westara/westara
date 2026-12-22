import { describe, expect, it } from "vitest";

import {
  buildFeedMarkSoftNotes,
  buildListingSearchQueries,
  buildListingSearchQuery,
  companyNameHintForWkn,
  defaultListingSearchSeed,
  isDefaultEuListingGuess,
  listingDiffersFromLogbook,
  shouldPreferCompanyNameListingSearch,
  simplifySecurityNameForSearch,
} from "@/lib/captain/pricing/instrument-search-shared";

describe("buildListingSearchQuery", () => {
  it("prefers listing input, then name, then ISIN/WKN, then symbol", () => {
    expect(
      buildListingSearchQuery({
        listingInput: "CS.PA",
        instrumentName: "AXA SA",
        displaySymbol: "axy",
      }),
    ).toBe("CS.PA");

    expect(
      buildListingSearchQuery({
        instrumentName: "AXA SA",
        displaySymbol: "axy",
        isin: "FR0000120578",
      }),
    ).toBe("AXA SA");

    expect(
      buildListingSearchQuery({
        displaySymbol: "axy",
        isin: "FR0000120578",
      }),
    ).toBe("FR0000120578");

    expect(
      buildListingSearchQueries({
        displaySymbol: "axy",
        wkn: "855705",
      }),
    ).toEqual(["axy"]);

    expect(buildListingSearchQuery({ displaySymbol: "axy" })).toBe("axy");
  });

  it("skips WKN and futures listing inputs; prefers Occidental for OXY/WKN", () => {
    expect(
      buildListingSearchQueries({
        listingInput: "QM=F",
        instrumentName: "OXY",
        displaySymbol: "851921",
        wkn: "851921",
      }),
    ).toEqual(["Occidental Petroleum", "OXY"]);

    expect(
      buildListingSearchQuery({
        listingInput: "QM=F",
        displaySymbol: "851921",
        wkn: "851921",
      }),
    ).toBe("Occidental Petroleum");
  });

  it("prefers company name when logbook symbol would mislead (OXY → OPC)", () => {
    expect(
      buildListingSearchQuery({
        listingInput: "OXY",
        instrumentName: "Occidental Petroleum",
        displaySymbol: "OXY",
      }),
    ).toBe("Occidental Petroleum");

    expect(
      buildListingSearchQuery({
        instrumentName: "Occidental Petroleum",
        displaySymbol: "OXY",
        wkn: "851921",
      }),
    ).toBe("Occidental Petroleum");
  });
});

describe("listing helpers", () => {
  it("detects logbook vs listing mismatch", () => {
    expect(listingDiffersFromLogbook("OXY", "OPC.HM")).toBe(true);
    expect(listingDiffersFromLogbook("SAP", "SAP.DE")).toBe(false);
    expect(listingDiffersFromLogbook("SAP", "XETR:SAP")).toBe(false);
  });

  it("flags default XETR guesses", () => {
    expect(isDefaultEuListingGuess("", "OXY")).toBe(true);
    expect(isDefaultEuListingGuess("XETR:OXY", "OXY")).toBe(true);
    expect(isDefaultEuListingGuess("OPC.HM", "OXY")).toBe(false);
  });

  it("detects when company-name search should win", () => {
    expect(
      shouldPreferCompanyNameListingSearch({
        displaySymbol: "OXY",
        instrumentName: "Occidental Petroleum",
        listingInput: "OXY",
      }),
    ).toBe(true);
    expect(
      shouldPreferCompanyNameListingSearch({
        displaySymbol: "SAP",
        instrumentName: "SAP SE",
        listingInput: "SAP.DE",
      }),
    ).toBe(false);
  });
});

describe("WKN and name search seeds", () => {
  it("expands known WKNs to company names", () => {
    expect(companyNameHintForWkn("A0DNH7")).toBe("Metaplanet");
    expect(companyNameHintForWkn("A2QGR3")).toBe("Topicus");
    expect(companyNameHintForWkn("unknown")).toBeNull();
  });

  it("simplifies bank security names for Yahoo without orphan trailing dots", () => {
    expect(
      simplifySecurityNameForSearch("METAPLANET INC. REGISTERED SHARES O.N."),
    ).toBe("METAPLANET");
    expect(
      simplifySecurityNameForSearch("TOPICUS.COM REGISTERED SHARES O.N."),
    ).toBe("TOPICUS.COM");
    // Trailing legal-period cleanup may drop the final "." — still a clean query.
    expect(simplifySecurityNameForSearch("AXA S.A.")).toMatch(/^AXA S\.A\.?$/);
    // Must not seed the search box as "FOO ." / "BAR ."
    expect(
      simplifySecurityNameForSearch("FOO INC. REGISTERED SHARES O.N."),
    ).not.toMatch(/\.\s*$|\s\./);
    expect(simplifySecurityNameForSearch("TEXAS PAC.LD CORP. DL-,01")).toBe(
      "TEXAS PAC.LD",
    );
    expect(simplifySecurityNameForSearch("LATECOERE S.A. INH.EO-,01")).toMatch(
      /^LATECOERE/i,
    );
    expect(
      simplifySecurityNameForSearch("LATECOERE S.A. INH.EO-,01"),
    ).not.toMatch(/EO|INH|01/i);
  });

  it("seeds search from WKN without requiring company name", () => {
    expect(
      defaultListingSearchSeed({
        displaySymbol: "A0DNH7",
        wkn: "A0DNH7",
      }),
    ).toBe("Metaplanet");

    expect(
      defaultListingSearchSeed({
        displaySymbol: "A2QGR3",
        instrumentName: "TOPICUS.COM REGISTERED SHARES O.N.",
      }),
    ).toMatch(/topicus/i);

    expect(
      defaultListingSearchSeed({
        displaySymbol: "A2QL4H",
        wkn: "A2QL4H",
        instrumentName: "TEXAS PAC.LD CORP. DL-,01",
      }),
    ).toBe("Texas Pacific Land");
  });
});

describe("buildFeedMarkSoftNotes", () => {
  it("notes logbook vs listing symbol and non-EUR listing", () => {
    const notes = buildFeedMarkSoftNotes({
      logbookSymbol: "A0DNH7",
      feedTicker: "MTPLF",
      nativeCurrency: "USD",
      portfolioCurrency: "EUR",
      assetClass: "eu_equity",
      isEuListing: false,
    });
    expect(notes.some((n) => n.spec?.code === "symbol_listing_diff")).toBe(
      true,
    );
    expect(notes.some((n) => n.message.includes("A0DNH7"))).toBe(true);
    expect(notes.some((n) => n.spec?.code === "fx_listing")).toBe(true);
    expect(notes.some((n) => n.message.includes("USD"))).toBe(true);
    expect(notes.some((n) => n.spec?.code === "non_eu_listing")).toBe(true);
    expect(notes.some((n) => n.tone === "caution")).toBe(true);
  });

  it("stays quiet for matching EU EUR listing", () => {
    const notes = buildFeedMarkSoftNotes({
      logbookSymbol: "SAP",
      feedTicker: "SAP.DE",
      nativeCurrency: "EUR",
      portfolioCurrency: "EUR",
      assetClass: "eu_equity",
      isEuListing: true,
    });
    // SAP vs SAP.DE is same listing root — no symbol note
    expect(
      notes.filter((n) => n.spec?.code === "symbol_listing_diff"),
    ).toHaveLength(0);
    expect(notes.filter((n) => n.spec?.code === "fx_listing")).toHaveLength(0);
  });
});
