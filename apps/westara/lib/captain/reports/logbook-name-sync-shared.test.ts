import { describe, expect, it } from "vitest";

import { resolveLinkedSymbolsForNameSync } from "@/lib/captain/reports/logbook-name-sync-shared";

describe("resolveLinkedSymbolsForNameSync", () => {
  it("links WKN logbook symbols to ticker holdings and instruments", () => {
    expect(
      resolveLinkedSymbolsForNameSync("722713", [
        { symbol: "722713", wkn: "722713", pricingTicker: "XETR:MSTR" },
        { symbol: "MSTR", wkn: "722713", pricingTicker: "MSTR" },
      ]).sort(),
    ).toEqual(["722713", "MSTR"]);
  });

  it("links ticker symbols back to WKN instruments", () => {
    expect(
      resolveLinkedSymbolsForNameSync("MSTR", [
        { symbol: "722713", wkn: "722713", pricingTicker: "XETR:MSTR" },
      ]).sort(),
    ).toEqual(["722713", "MSTR"]);
  });

  it("links WKN rows to an existing fleet holding via pricing ticker", () => {
    expect(
      resolveLinkedSymbolsForNameSync(
        "722713",
        [{ symbol: "722713", wkn: "722713", pricingTicker: "XETR:MSTR" }],
        ["MSTR"],
      ).sort(),
    ).toEqual(["722713", "MSTR"]);
  });
});
