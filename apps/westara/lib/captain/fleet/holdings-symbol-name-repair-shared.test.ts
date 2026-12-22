import { describe, expect, it } from "vitest";

import {
  planTransactionSymbolRepairsFromNames,
  resolveInstrumentSymbolForSecurityName,
} from "@/lib/captain/fleet/holdings-symbol-heal-shared";

describe("resolveInstrumentSymbolForSecurityName", () => {
  const instruments = [
    { symbol: "TOI", name: "TOPICUS" },
    { symbol: "A2JEXP", name: "BOOKING HOLDINGS", wkn: "A2JEXP" },
    { symbol: "BKNG", name: "BOOKING HOLDINGS" },
  ];

  it("prefers the WKN instrument for duplicate booking names", () => {
    expect(
      resolveInstrumentSymbolForSecurityName("BOOKING HOLDINGS", instruments),
    ).toBe("A2JEXP");
  });

  it("resolves topicus to TOI", () => {
    expect(resolveInstrumentSymbolForSecurityName("TOPICUS", instruments)).toBe(
      "TOI",
    );
  });
});

describe("planTransactionSymbolRepairsFromNames", () => {
  it("plans repairs for mismerged TOI rows", () => {
    const repairs = planTransactionSymbolRepairsFromNames({
      instruments: [
        { symbol: "TOI", name: "TOPICUS" },
        { symbol: "A2JEXP", name: "BOOKING HOLDINGS", wkn: "A2JEXP" },
      ],
      transactions: [
        { symbol: "TOI", name: "TOPICUS" },
        { symbol: "TOI", name: "BOOKING HOLDINGS" },
      ],
    });

    expect(repairs).toEqual([
      {
        fromSymbol: "TOI",
        name: "BOOKING HOLDINGS",
        targetSymbol: "A2JEXP",
      },
    ]);
  });
});
