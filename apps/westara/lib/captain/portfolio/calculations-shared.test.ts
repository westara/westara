import { describe, expect, it } from "vitest";

import {
  aggregatePortfolio,
  enrichHolding,
  type HoldingInput,
} from "@/lib/captain/portfolio/calculations-shared";

const usdHolding: HoldingInput = {
  id: "1",
  symbol: "AAPL",
  accountId: "acct-1",
  assetClass: "us_equity",
  currency: "USD",
  quantity: 10,
  avgCost: 150,
  costBasis: 1500,
  costBasisBase: 1380,
  lastPrice: 138,
  lastPriceNative: 150,
  marketValue: 1380,
  unrealizedPnl: 0,
  unrealizedPct: 0,
  weightPct: null,
};

describe("enrichHolding", () => {
  it("converts USD market value to EUR base", () => {
    const enriched = enrichHolding(usdHolding, 0.92, 2000);
    expect(enriched.marketValueNative).toBe(1500);
    expect(enriched.marketValueBase).toBeCloseTo(1380, 4);
    expect(enriched.allocationPct).toBeCloseTo(69, 0);
  });
});

describe("aggregatePortfolio", () => {
  it("sums mixed-currency holdings in base currency", () => {
    const eurCash: HoldingInput = {
      ...usdHolding,
      id: "2",
      symbol: "EUR",
      assetClass: "cash",
      currency: "EUR",
      quantity: 500,
      avgCost: 1,
      costBasis: 500,
      costBasisBase: 500,
      lastPrice: 1,
      lastPriceNative: 1,
      marketValue: 500,
    };

    const summary = aggregatePortfolio(
      [usdHolding, eurCash],
      new Map([["USD", 0.92]]),
      "EUR",
    );

    expect(summary.totalMarketValueBase).toBeCloseTo(1880, 4);
    expect(summary.enrichedHoldings).toHaveLength(2);
    expect(summary.byAccount["acct-1"].marketValueBase).toBeCloseTo(1880, 4);
    expect(summary.fxMissingCount).toBe(0);
  });

  it("leaves SEK and PLN holdings out when the rate is missing", () => {
    const foreign = (currency: string, id: string): HoldingInput => ({
      ...usdHolding,
      id,
      symbol: currency,
      currency,
      quantity: 10,
      avgCost: 100,
      costBasis: 1000,
      costBasisBase: null,
      lastPrice: 100,
      lastPriceNative: 100,
      marketValue: 1000,
    });
    const summary = aggregatePortfolio(
      [
        foreign("SEK", "sek"),
        foreign("PLN", "pln"),
        {
          ...usdHolding,
          id: "eur",
          symbol: "EUR",
          assetClass: "cash",
          currency: "EUR",
          quantity: 500,
          avgCost: 1,
          costBasis: 500,
          costBasisBase: 500,
          lastPrice: 1,
          lastPriceNative: 1,
          marketValue: 500,
        },
      ],
      new Map([["USD", 0.92]]),
      "EUR",
    );
    expect(summary.totalMarketValueBase).toBeCloseTo(500, 4);
    expect(summary.totalCostBasisBase).toBeCloseTo(500, 4);
    expect(summary.fxMissingCount).toBe(2);
    const sek = summary.enrichedHoldings.find((row) => row.id === "sek");
    const pln = summary.enrichedHoldings.find((row) => row.id === "pln");
    expect(sek?.fxMissing).toBe(true);
    expect(pln?.fxMissing).toBe(true);
    expect(sek?.marketValueBase).toBe(0);
    expect(sek?.fxRate).not.toBe(1);
    expect(summary.byAccount["acct-1"].marketValueBase).toBeCloseTo(500, 4);
    expect(enrichHolding(foreign("SEK", "sek"), null, 500).fxMissing).toBe(
      true,
    );
  });
});
