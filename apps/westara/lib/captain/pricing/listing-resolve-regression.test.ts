/**
 * Regression lock for digit-leading EU listings (Texas Pacific Land /
 * WKN A2QL4H / XFRA:9WY).
 *
 * Failed path: 9WY looked like a name → Yahoo searched WKN + bank string
 * "TEXAS PAC.LD CORP. DL-,01" → Latecoere 12J0.F → probe blamed the WKN.
 */
import { describe, expect, it } from "vitest";

import { defaultListingSearchSeed } from "@/lib/captain/pricing/instrument-search-shared";
import {
  classifyIdentifier,
  isConcretePricingListing,
  isResolvedTickerCompatibleWithPricing,
  resolvePricingTickerSync,
  tickerLocalSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import { stockQuoteFailureMessage } from "@/lib/captain/pricing/quote-probe-shared";
import { isSecurityNameCompatible } from "@/lib/captain/pricing/security-name-match-shared";
import {
  knownIsinForWkn,
  knownPricingTickerForWkn,
  knownTickerForWkn,
  listKnownWknIdentities,
} from "@/lib/captain/pricing/wkn-ticker-shared";

const DIGIT_LEADING_LOCALS = ["9WY", "1COV", "8TRA", "2GB", "1U1"] as const;

describe("digit-leading EU listings stay symbols", () => {
  it.each(DIGIT_LEADING_LOCALS)(
    "classifies %s as a symbol, not a name or WKN",
    (local) => {
      expect(classifyIdentifier(local)).toBe("symbol");
      expect(classifyIdentifier(`XFRA:${local}`)).toBe("symbol");
      expect(classifyIdentifier(`${local}.F`)).toBe("symbol");
    },
  );

  it("keeps 6-character German IDs as WKN", () => {
    expect(classifyIdentifier("A2QL4H")).toBe("wkn");
    expect(classifyIdentifier("851921")).toBe("wkn");
    expect(classifyIdentifier("906866")).toBe("wkn");
  });
});

describe("concrete venue listings are not WKN/name searches", () => {
  it("treats XFRA:9WY / 9WY.F as concrete even though 9WY is digit-leading", () => {
    expect(isConcretePricingListing("XFRA:9WY")).toBe(true);
    expect(isConcretePricingListing("9WY.F")).toBe(true);
    expect(isConcretePricingListing("9WY")).toBe(true);
  });

  it("does not treat venue-prefixed WKN/ISIN as a live listing", () => {
    expect(isConcretePricingListing("XETR:A2QL4H")).toBe(false);
    expect(isConcretePricingListing("XETR:851921")).toBe(false);
    expect(isConcretePricingListing("XETR:DE0007164600")).toBe(false);
    expect(isConcretePricingListing("TEXAS PACIFIC LAND")).toBe(false);
  });

  it("rejects a Latecoere hit against the selected 9WY listing", () => {
    expect(isResolvedTickerCompatibleWithPricing("XFRA:9WY", "12J0.F")).toBe(
      false,
    );
    expect(isResolvedTickerCompatibleWithPricing("XFRA:9WY", "9WY.F")).toBe(
      true,
    );
    expect(tickerLocalSymbol("XFRA:9WY")).toBe("9WY");
  });
});

describe("Texas Pacific Land catalog + search seed", () => {
  it("maps WKN A2QL4H to TPL / 9WY.F / ISIN", () => {
    expect(knownTickerForWkn("A2QL4H")).toBe("TPL");
    expect(knownPricingTickerForWkn("A2QL4H")).toBe("9WY.F");
    expect(knownIsinForWkn("A2QL4H")).toBe("US88262P1021");
    expect(resolvePricingTickerSync("TPL", "eu_equity")).toBe("9WY.F");
    expect(resolvePricingTickerSync("9WY", "eu_equity")).toBe("9WY.F");
  });

  it("seeds Yahoo search from the catalog name, not the bank DL-,01 string", () => {
    expect(
      defaultListingSearchSeed({
        displaySymbol: "A2QL4H",
        wkn: "A2QL4H",
        instrumentName: "TEXAS PAC.LD CORP. DL-,01",
      }),
    ).toBe("Texas Pacific Land");
  });
});

describe("bank-name vs quote-name guards", () => {
  it("accepts the German bank label against Yahoo Texas Pacific Land", () => {
    expect(
      isSecurityNameCompatible(
        "TEXAS PAC.LD CORP. DL-,01",
        "Texas Pacific Land Corporation",
      ),
    ).toBe(true);
  });

  it("rejects Latecoere when the book name is Texas Pacific Land", () => {
    expect(
      isSecurityNameCompatible("TEXAS PAC.LD CORP. DL-,01", "Latecoere S.A."),
    ).toBe(false);
    expect(
      isSecurityNameCompatible("Texas Pacific Land", "Latecoere S.A."),
    ).toBe(false);
  });
});

describe("quote-test copy does not blame WKN when a listing is set", () => {
  it("mentions the listing, not WKN resolve, for XFRA:9WY + A2QL4H", () => {
    const message = stockQuoteFailureMessage({
      assetClass: "eu_equity",
      ticker: "XFRA:9WY",
      displaySymbol: "A2QL4H",
      wkn: "A2QL4H",
    });
    expect(message).not.toMatch(/Could not resolve WKN/i);
    expect(message).toMatch(/9WY|XFRA/i);
  });

  it("still explains a bare WKN with no listing", () => {
    const message = stockQuoteFailureMessage({
      assetClass: "eu_equity",
      ticker: "",
      displaySymbol: "A2QL4H",
      wkn: "A2QL4H",
    });
    expect(message).toMatch(/Could not resolve WKN A2QL4H/i);
  });
});

describe("WKN catalog listings stay quotable symbols", () => {
  it("every catalogued Price listing local is a symbol, never WKN/name", () => {
    for (const row of listKnownWknIdentities()) {
      expect(row.wkn).toMatch(/^[A-Z0-9]{6}$/);
      expect(classifyIdentifier(row.wkn)).toBe("wkn");
      if (!row.pricingTicker) continue;
      const local = tickerLocalSymbol(row.pricingTicker);
      expect(
        classifyIdentifier(local),
        `${row.wkn} listing ${row.pricingTicker} local ${local}`,
      ).toBe("symbol");
      expect(isConcretePricingListing(row.pricingTicker)).toBe(true);
      expect(row.name?.trim().length ?? 0).toBeGreaterThan(2);
      expect(row.name).not.toMatch(/DL[-\s,]*\d/i);
    }
  });
});
