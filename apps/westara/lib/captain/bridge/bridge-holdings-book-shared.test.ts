import { describe, expect, it } from "vitest";

import { composeBridgeTotals } from "@/lib/captain/accounts/illiquid-net-shared";
import {
  buildInvestedBridgeAllocationHoldings,
  investedBridgeAllocationSlices,
} from "@/lib/captain/bridge/bridge-allocation-scope-shared";
import {
  bridgeHoldingsBook,
  includedStatementSleeveAccountIds,
  withStatementSleevesInRingBook,
} from "@/lib/captain/bridge/bridge-holdings-book-shared";
import {
  type BridgeAllocationSlice,
  buildBridgeAllocationHoldings,
} from "@/lib/captain/bridge/bridge-shared";
import { bridgeInvestedAum } from "@/lib/captain/bridge/family-wealth-shared";
import {
  aggregatePortfolio,
  applyHoldingFx,
} from "@/lib/captain/portfolio/calculations-shared";

// Giro 1.000, SAP 3.000, Bitcoin BTC 1.000, a report fund 2.000 on the
// Depot, and a Strategie worth 500 on the same Depot.
const rows = [
  {
    id: "h-giro",
    accountId: "giro-1",
    symbol: "EUR",
    name: "Giro",
    assetClass: "cash",
    currency: "EUR",
    marketValue: 1_000,
  },
  {
    id: "h-sap",
    accountId: "depot-1",
    symbol: "SAP",
    name: "SAP SE",
    assetClass: "eu_equity",
    currency: "EUR",
    marketValue: 3_000,
  },
  {
    id: "h-btc",
    accountId: "wallet-1",
    symbol: "BTC",
    name: "Bitcoin",
    assetClass: "bitcoin",
    currency: "EUR",
    marketValue: 1_000,
  },
  {
    id: "h-fund",
    accountId: "depot-1",
    symbol: "FONDS1",
    name: "Hausbank Fonds",
    assetClass: "other",
    currency: "EUR",
    quoteMode: "statement",
    marketValue: 2_000,
  },
];
const holdingsAum = 7_000;
const sleeveNet = 500;

function book() {
  return bridgeHoldingsBook({
    markedRows: rows,
    holdingsAum,
    sleeveNet,
    baseCurrency: "EUR",
  });
}

const sumPct = (list: readonly { pct: number }[]) =>
  list.reduce((sum, row) => sum + row.pct, 0);

describe("bridgeHoldingsBook (2026-12-21)", () => {
  it("keeps Alles and Tag on the quoted book", () => {
    const b = book();
    expect(b.quotedAum).toBe(5_000);
    expect(b.statementNet).toBe(2_500);
    expect(b.treasury.totalAum).toBe(5_000);
    expect(b.treasury.cashPct).toBe(20);
    expect(b.treasury.btcPct).toBe(20);
    expect(b.treasury.equitiesPct).toBe(60);
    const totals = composeBridgeTotals({
      marketAum: b.quotedAum,
      illiquidNet: 0,
      contributingCount: 0,
      statementNet: b.statementNet,
    });
    expect(totals.totalWealth).toBe(7_500);
  });

  it("Anlagen hero counts report funds and Strategien", () => {
    // Before: Bitcoin + quoted equities only (4.000).
    expect(bridgeInvestedAum(book().treasury)).toBe(6_500);
  });

  it("Positionen shares add up to 100 % on Alles and Anlagen", () => {
    const b = book();
    const sources = rows.map((row) => ({
      id: row.id,
      accountId: row.accountId,
      symbol: row.symbol,
      name: row.name,
      assetClass: row.assetClass,
      currency: row.currency,
      marketValue: row.marketValue,
    }));
    const all = buildBridgeAllocationHoldings(sources, b.positionsAum);
    expect(all.find((row) => row.symbol === "FONDS1")?.pct).toBeCloseTo(
      (2_000 / 7_000) * 100,
      6,
    );
    expect(sumPct(all)).toBeCloseTo(100, 6);
    const invested = buildInvestedBridgeAllocationHoldings(
      sources,
      b.investedPositionsAum,
    );
    expect(invested.some((row) => row.kind === "cash")).toBe(false);
    expect(sumPct(invested)).toBeCloseTo(100, 6);
  });

  it("Anlagen Klassen add up to 100 % with Fonds and a Strategie", () => {
    const slices: BridgeAllocationSlice[] = [
      { key: "equity", label: "Equities", value: 3_000, pct: 0, fill: "" },
      { key: "fund", label: "Funds", value: 2_000, pct: 0, fill: "" },
      { key: "bitcoin", label: "Bitcoin BTC", value: 1_000, pct: 0, fill: "" },
      { key: "cash", label: "Cash", value: 1_000, pct: 0, fill: "" },
      { key: "managed", label: "Managed", value: 500, pct: 0, fill: "" },
    ];
    const invested = investedBridgeAllocationSlices(
      slices,
      bridgeInvestedAum(book().treasury),
    );
    expect(invested.map((slice) => slice.key)).toEqual([
      "equity",
      "fund",
      "bitcoin",
      "managed",
    ]);
    expect(sumPct(invested)).toBeCloseTo(100, 6);
  });

  it("puts Strategien with no holdings under Anlagen", () => {
    const b = bridgeHoldingsBook({
      markedRows: [],
      holdingsAum: 0,
      sleeveNet: 800,
      baseCurrency: "EUR",
    });
    expect(b.quotedAum).toBe(0);
    expect(b.statementNet).toBe(800);
    expect(bridgeInvestedAum(b.treasury)).toBe(800);
    expect(b.investedPositionsAum).toBe(0);
  });
});

// A USD report fund stamped at 2.000 EUR. The book must read
// the live FX mark `holdingsAum` sums, never the stamp on the raw row.
describe("bridgeHoldingsBook with a foreign-currency report fund", () => {
  const fleet = [
    {
      id: "h-giro",
      symbol: "EUR",
      accountId: "giro-1",
      assetClass: "cash",
      currency: "EUR",
      quantity: 300,
      avgCost: 1,
      costBasis: 300,
      costBasisBase: 300,
      lastPrice: 1,
      lastPriceNative: 1,
      marketValue: 300,
      unrealizedPnl: null,
      unrealizedPct: null,
      weightPct: null,
    },
    {
      id: "h-usd-fund",
      symbol: "USFONDS",
      accountId: "depot-1",
      assetClass: "other",
      currency: "USD",
      quoteMode: "statement",
      quantity: 100,
      avgCost: null,
      costBasis: null,
      costBasisBase: null,
      lastPrice: 25,
      lastPriceNative: 25,
      // Stamped at 0.80 EUR per USD.
      marketValue: 2_000,
      unrealizedPnl: null,
      unrealizedPct: null,
      weightPct: null,
    },
  ];

  /** Same marking as `portfolioTotalsForRows` in bridge/index.ts. */
  function marked(fxRates: Map<string, number>) {
    const summary = aggregatePortfolio(fleet, fxRates, "EUR");
    const byId = new Map(summary.enrichedHoldings.map((h) => [h.id, h]));
    return {
      rows: fleet.map((row) => {
        const enriched = byId.get(row.id);
        return enriched ? applyHoldingFx(row, enriched) : row;
      }),
      totalAum: summary.totalMarketValueBase,
    };
  }

  function wealth(b: ReturnType<typeof bridgeHoldingsBook>) {
    return composeBridgeTotals({
      marketAum: b.quotedAum,
      illiquidNet: 0,
      contributingCount: 0,
      statementNet: b.statementNet,
    }).totalWealth;
  }

  it("counts the fund at the live FX mark when FX moved", () => {
    // USD fell to 0.60 EUR: 100 × 25 USD = 1.500 EUR, not the 2.000 stamp.
    const portfolio = marked(new Map([["USD", 0.6]]));
    expect(portfolio.totalAum).toBe(1_800);
    const b = bridgeHoldingsBook({
      markedRows: portfolio.rows,
      holdingsAum: portfolio.totalAum,
      sleeveNet: 0,
      baseCurrency: "EUR",
    });
    expect(b.quotedAum).toBe(300);
    expect(b.statementNet).toBe(1_500);
    expect(b.treasury.statementFundValue).toBe(1_500);
    expect(b.treasury.cashValue).toBe(300);
    expect(b.treasury.cashPct).toBe(100);
    expect(b.positionsAum).toBe(1_800);
    expect(b.investedPositionsAum).toBe(1_500);
    expect(bridgeInvestedAum(b.treasury)).toBe(1_500);
    expect(wealth(b)).toBe(1_800);
  });

  it("keeps the fund out of Tag when FX rose", () => {
    // USD rose to 1.00 EUR: 2.500 EUR live.
    const portfolio = marked(new Map([["USD", 1]]));
    const b = bridgeHoldingsBook({
      markedRows: portfolio.rows,
      holdingsAum: portfolio.totalAum,
      sleeveNet: 0,
      baseCurrency: "EUR",
    });
    expect(b.quotedAum).toBe(300);
    expect(b.statementNet).toBe(2_500);
    expect(b.treasury.equitiesValue).toBe(0);
    expect(bridgeInvestedAum(b.treasury)).toBe(2_500);
    expect(wealth(b)).toBe(2_800);
  });

  it("leaves the fund out when its FX rate is missing", () => {
    const portfolio = marked(new Map());
    expect(portfolio.totalAum).toBe(300);
    expect(
      portfolio.rows.find((row) => row.id === "h-usd-fund")?.marketValue,
    ).toBeNull();
    const b = bridgeHoldingsBook({
      markedRows: portfolio.rows,
      holdingsAum: portfolio.totalAum,
      sleeveNet: 0,
      baseCurrency: "EUR",
    });
    // Before: quoted 0, fund 2.000 from the stale stamp, wealth 2.000.
    expect(b.quotedAum).toBe(300);
    expect(b.statementNet).toBe(0);
    expect(b.treasury.statementFundValue).toBe(0);
    expect(b.investedPositionsAum).toBe(0);
    expect(bridgeInvestedAum(b.treasury)).toBe(0);
    expect(wealth(b)).toBe(300);
  });
});

describe("includedStatementSleeveAccountIds", () => {
  it("lists each Depot once and skips Strategien outside wealth", () => {
    const view = (patch: {
      accountId: string;
      includeInTotal?: boolean;
      fxMissing?: boolean;
      valueBase?: number | null;
    }) => ({
      includeInTotal: true,
      fxMissing: false,
      valueBase: 100,
      ...patch,
    });
    expect(
      includedStatementSleeveAccountIds([
        view({ accountId: "depot-1" }),
        view({ accountId: "depot-1" }),
        view({ accountId: "depot-2" }),
        view({ accountId: "off", includeInTotal: false }),
        view({ accountId: "fx", fxMissing: true }),
        view({ accountId: "empty", valueBase: 0 }),
        view({ accountId: "unknown", valueBase: null }),
      ]),
    ).toEqual(["depot-1", "depot-2"]);
  });
});

describe("withStatementSleevesInRingBook (2026-12-22)", () => {
  const book = {
    marketAum: 100_000,
    cashAum: 20_000,
    investedAum: 80_000,
    btcAum: 5_000,
    marks: {
      depot: { value: 60_000, cash: 1_000, invested: 59_000, btc: 0, xbt: 0 },
    },
  };
  const sleeve = (accountId: string, valueBase: number | null, extra = {}) => ({
    accountId,
    includeInTotal: true,
    fxMissing: false,
    valueBase,
    ...extra,
  });

  it("counts included Strategien in Konten's total, invested and Depot mark", () => {
    const next = withStatementSleevesInRingBook(book, [
      sleeve("depot", 20_000),
      sleeve("depot", 5_000),
      sleeve("strategie-only", 10_000),
    ]);
    expect(next.marketAum).toBe(135_000);
    expect(next.investedAum).toBe(115_000);
    expect(next.cashAum).toBe(20_000);
    expect(next.btcAum).toBe(5_000);
    expect(next.marks.depot).toMatchObject({ value: 85_000, invested: 84_000 });
    expect(next.marks["strategie-only"]).toEqual({
      value: 10_000,
      cash: 0,
      invested: 10_000,
      btc: 0,
      xbt: 0,
    });
  });

  it("leaves out excluded, FX-missing and empty Strategien", () => {
    const next = withStatementSleevesInRingBook(book, [
      sleeve("depot", 20_000, { includeInTotal: false }),
      sleeve("depot", 20_000, { fxMissing: true }),
      sleeve("depot", null),
      sleeve("depot", 0),
    ]);
    expect(next).toBe(book);
  });
});
