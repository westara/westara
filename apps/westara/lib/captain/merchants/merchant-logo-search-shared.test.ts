import { describe, expect, it } from "vitest";

import { parseMerchantLogoSearchCandidates } from "@/lib/captain/merchants/merchant-logo-search-shared";

describe("parseMerchantLogoSearchCandidates", () => {
  it("keeps five ranked hits and drops a bad or repeated domain", () => {
    const rows = [
      { name: "Norma", domain: "norma.de", logo_url: "https://img.logo.dev/x" },
      { name: "Norma", domain: "www.norma.de" },
      { name: "Sparkasse", domain: "sparkasse.de" },
      { name: " ", domain: "empty.example" },
      { name: "Logo.dev", domain: "logo.dev" },
      { name: "Six", domain: "six.example" },
      { name: "Seven", domain: "seven.example" },
      { name: "Eight", domain: "eight.example" },
      { name: "Nine", domain: "nine.example" },
    ];
    expect(parseMerchantLogoSearchCandidates(200, { data: rows })).toEqual({
      outcome: "hits",
      candidates: [
        { name: "Norma", domain: "norma.de" },
        { name: "Sparkasse", domain: "sparkasse.de" },
        { name: "Six", domain: "six.example" },
        { name: "Seven", domain: "seven.example" },
        { name: "Eight", domain: "eight.example" },
      ],
    });
  });

  it("treats an empty list as no brand and a rate limit as unavailable", () => {
    expect(parseMerchantLogoSearchCandidates(200, { data: [] })).toEqual({
      outcome: "none",
      candidates: [],
    });
    expect(parseMerchantLogoSearchCandidates(429, null)).toEqual({
      outcome: "unavailable",
      candidates: [],
    });
    expect(parseMerchantLogoSearchCandidates(200, { data: "nope" })).toEqual({
      outcome: "unavailable",
      candidates: [],
    });
  });
});
