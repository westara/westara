import { describe, expect, it } from "vitest";

import { allocationTapeCurrency } from "@/lib/captain/bridge/bridge-allocation-tape-shared";

describe("allocationTapeCurrency", () => {
  it("reads the listing for equities and EUR for bitcoin", () => {
    expect(
      allocationTapeCurrency({
        assetClass: "us_equity",
        symbol: "MSTR",
        pricingTicker: "MSTR",
      }),
    ).toBe("USD");
    expect(
      allocationTapeCurrency({
        assetClass: "us_equity",
        symbol: "MSTR",
        pricingTicker: "MSTR.DE",
      }),
    ).toBe("EUR");
    expect(
      allocationTapeCurrency({
        assetClass: "etf",
        symbol: "VWCE",
        pricingTicker: "VWCE.DE",
      }),
    ).toBe("EUR");
    expect(
      allocationTapeCurrency({
        assetClass: "bitcoin",
        symbol: "BTC",
        pricingTicker: null,
      }),
    ).toBe("EUR");
  });

  it("hides a bare ETF and cash rather than inventing USD", () => {
    expect(
      allocationTapeCurrency({
        assetClass: "etf",
        symbol: "VWCE",
        pricingTicker: "VWCE",
      }),
    ).toBeNull();
    expect(
      allocationTapeCurrency({
        assetClass: "cash",
        symbol: "EUR",
        pricingTicker: "EUR",
      }),
    ).toBeNull();
    expect(
      allocationTapeCurrency({
        assetClass: "us_equity",
        symbol: "MSTR",
        pricingTicker: "",
      }),
    ).toBeNull();
  });
});
