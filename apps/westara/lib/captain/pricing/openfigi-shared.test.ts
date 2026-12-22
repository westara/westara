import { describe, expect, it } from "vitest";

import { pickOpenFigiListing } from "@/lib/captain/pricing/openfigi-shared";

describe("pickOpenFigiListing", () => {
  it("maps exchCode to the Yahoo suffix", () => {
    expect(
      pickOpenFigiListing([
        { ticker: "BNP", exchCode: "FP", marketSector: "Equity" },
      ]),
    ).toMatchObject({ pricingTicker: "BNP.PA", isEu: true });
  });

  it("prefers an EU listing over US, and Xetra over other EU venues", () => {
    const picked = pickOpenFigiListing([
      { ticker: "SAP", exchCode: "UN", marketSector: "Equity" },
      { ticker: "SAP", exchCode: "GF", marketSector: "Equity" },
      { ticker: "SAP", exchCode: "GY", marketSector: "Equity" },
    ]);
    expect(picked?.pricingTicker).toBe("SAP.DE");
  });

  it("falls back to a US listing with a bare ticker", () => {
    expect(
      pickOpenFigiListing([
        { ticker: "BRK/B", exchCode: "UN", marketSector: "Equity" },
      ]),
    ).toMatchObject({ pricingTicker: "BRK-B", isEu: false });
  });

  it("ignores non-equity and unknown venues", () => {
    expect(
      pickOpenFigiListing([
        { ticker: "X", exchCode: "GY", marketSector: "Corp" },
        { ticker: "Y", exchCode: "ZZ", marketSector: "Equity" },
        { exchCode: "GY", marketSector: "Equity" },
      ]),
    ).toBeNull();
  });
});
