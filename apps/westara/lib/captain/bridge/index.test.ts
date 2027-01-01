/**
 * Vermögen wiring with report funds and Strategien (2026-12-21).
 * Reads are mocked. The page book, the Konten card, and the Positionen
 * shares are the real code.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const fleetRows = vi.hoisted(() => ({ current: [] as unknown[] }));
const sleeveViews = vi.hoisted(() => ({ current: [] as unknown[] }));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: async () => "de",
}));
vi.mock("@/lib/captain/profile", () => ({
  getCaptainProfile: async () => ({ baseCurrency: "EUR" }),
}));
vi.mock("@/lib/captain/profile/ensure-captain-profile", () => ({
  ensureCaptainProfileForRead: async () => undefined,
}));
vi.mock("@/lib/captain/budget/budget-cash-fx-networth", () => ({
  getNetWorthFleetRows: async () => fleetRows.current,
}));
vi.mock("@/lib/captain/accounts/illiquid-wealth", () => ({
  getIlliquidWealthContribution: async () => ({
    netSum: 0,
    contributingCount: 0,
    footnotes: [],
    fxExcludedHomeIds: [],
  }),
}));
vi.mock("@/lib/captain/receivables/receivables-query", () => ({
  getReceivableWealthContribution: async () => ({
    netSum: 0,
    includedCount: 0,
    fxMissing: false,
  }),
}));
vi.mock("@/lib/captain/reports/aum-series", () => ({
  getAumSeries: async () => [],
}));
vi.mock("@/lib/captain/accounts/accounts-settings-query", () => ({
  getAccountsSettings: async () => [],
}));
vi.mock("@/lib/captain/statements/statement-query", () => ({
  listStatementSleeves: async () => sleeveViews.current,
  statementSleeveWealth: (views: { valueBase: number }[]) => {
    const net = views.reduce((sum, view) => sum + view.valueBase, 0);
    return {
      net,
      parts: net > 0 ? [{ key: "managed", value: net }] : [],
      count: views.length,
    };
  },
}));
vi.mock("@/lib/captain/portfolio/calculations", () => ({
  fleetRowsToHoldingInputs: (rows: unknown[]) => rows,
  calculatePortfolioSummary: async (rows: { marketValue: number }[]) => ({
    enrichedHoldings: [],
    totalMarketValueBase: rows.reduce((sum, row) => sum + row.marketValue, 0),
    totalUnrealizedPnlBase: 0,
    totalUnrealizedPnlPct: 0,
    totalCostBasisBase: 0,
    byAccount: [],
    fxAsOf: null,
    fxStale: false,
    fxMissingCount: 0,
  }),
}));
vi.mock("@/lib/captain/fx/fx-stored-history", () => ({
  loadStoredFxToDisplay: async () => new Map(),
}));
vi.mock("@/lib/captain/bridge/bridge-month-wealth-change", () => ({
  computeBridgeMonthWealthPair: async () => ({
    monthChange: null,
    previousMonthChange: null,
    realized: {
      realizedYtdPnl: null,
      realizedYtdPct: null,
      realizedYtdYear: null,
      realizedAllTimePnl: null,
      realizedAllTimePct: null,
      realizedSellCount: null,
    },
  }),
}));
vi.mock("@/lib/captain/fleet", () => ({
  computeMomentumAvg: () => null,
}));
vi.mock("@/lib/captain/pricing/market-freshness-copy-server", () => ({
  summarizeMarketFreshnessForLocale: () => ({}),
  bridgeBarNoFleetDataDetail: () => "",
}));

import {
  type BridgeAccountCardSource,
  projectBridgeAccountCard,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import {
  bridgeInvestedAum,
  bridgeScopedWealthTotal,
} from "@/lib/captain/bridge/family-wealth-shared";
import { getBridgePageData } from "@/lib/captain/bridge/index";

function fleetRow(patch: {
  id: string;
  accountId: string;
  symbol: string;
  assetClass: string;
  marketValue: number;
  quoteMode?: "statement";
}) {
  return {
    name: patch.symbol,
    currency: "EUR",
    dayChangePct: null,
    sparklineCloses: [],
    sparklineDates: [],
    pricingTicker: null,
    priceUpdatedAt: null,
    priceFeedStatus: null,
    ...patch,
  };
}

function sleeve(accountId: string, valueBase: number) {
  return {
    accountId,
    includeInTotal: true,
    fxMissing: false,
    valueBase,
  };
}

const labelFor = (row: { id: string; count: number }) =>
  row.count > 1 ? `${row.id}:many` : row.id;

const accountRows: BridgeAccountCardSource[] = [
  {
    id: "giro-1",
    accountType: "bank_cash",
    aisRemoteKind: "cash",
    totalValue: 1_000,
    positionCount: 1,
  },
  {
    id: "depot-1",
    accountType: "bank_portfolio",
    totalValue: 5_000,
    positionCount: 2,
  },
  {
    id: "wallet-1",
    accountType: "btc_wallet",
    totalValue: 1_000,
    positionCount: 1,
  },
];

const sumPct = (list: readonly { pct: number }[]) =>
  list.reduce((sum, row) => sum + row.pct, 0);

describe("getBridgePageData with report funds and Strategien", () => {
  beforeEach(() => {
    // Giro 1.000, SAP 3.000, Bitcoin BTC 1.000, report fund 2.000 on the
    // Depot, and a Strategie of 500 on the same Depot.
    fleetRows.current = [
      fleetRow({
        id: "h-giro",
        accountId: "giro-1",
        symbol: "EUR",
        assetClass: "cash",
        marketValue: 1_000,
      }),
      fleetRow({
        id: "h-sap",
        accountId: "depot-1",
        symbol: "SAP",
        assetClass: "eu_equity",
        marketValue: 3_000,
      }),
      fleetRow({
        id: "h-btc",
        accountId: "wallet-1",
        symbol: "BTC",
        assetClass: "bitcoin",
        marketValue: 1_000,
      }),
      fleetRow({
        id: "h-fund",
        accountId: "depot-1",
        symbol: "FONDS1",
        assetClass: "other",
        marketValue: 2_000,
        quoteMode: "statement",
      }),
    ];
    sleeveViews.current = [sleeve("depot-1", 500)];
  });

  it("keeps the Alles numbers on the quoted book", async () => {
    const data = await getBridgePageData("user-1");
    expect(data.marketAum).toBe(5_000);
    expect(data.totalWealth).toBe(7_500);
    expect(data.treasury.totalAum).toBe(5_000);
    expect(data.treasury.btcPct).toBe(20);
    expect(data.btcWeightPct).toBe(20);
  });

  it("Anlagen hero counts report funds and Strategien", async () => {
    const data = await getBridgePageData("user-1");
    expect(bridgeInvestedAum(data.treasury)).toBe(6_500);
  });

  it("Positionen shares add up to 100 % on Alles and Anlagen", async () => {
    const data = await getBridgePageData("user-1");
    expect(sumPct(data.allocationHoldings)).toBeCloseTo(100, 6);
    expect(sumPct(data.allocationHoldingsInvested)).toBeCloseTo(100, 6);
  });

  it("Klassen take an overdrawn card off Bargeld and add up to 100 %", async () => {
    fleetRows.current = [
      ...fleetRows.current,
      fleetRow({
        id: "h-card",
        accountId: "card-1",
        symbol: "EUR",
        assetClass: "cash",
        marketValue: -400,
      }),
    ];
    const data = await getBridgePageData("user-1");
    expect(data.totalWealth).toBe(7_100);
    expect(data.allocation.find((slice) => slice.key === "cash")?.value).toBe(
      600,
    );
    expect(data.allocation.reduce((sum, slice) => sum + slice.value, 0)).toBe(
      data.totalWealth,
    );
    expect(sumPct(data.allocation)).toBeCloseTo(100, 6);
  });

  it("Konten on Anlagen: one Depot, no Sonstiges, Netto = hero", async () => {
    const data = await getBridgePageData("user-1");
    const total = bridgeScopedWealthTotal({
      scope: "portfolio",
      totalWealth: data.totalWealth,
      cashAum: data.treasury.cashValue,
      investedAum: bridgeInvestedAum(data.treasury),
    });
    const card = projectBridgeAccountCard(
      accountRows,
      labelFor,
      "portfolio",
      data.accountLiveMarks,
      {
        total,
        statementSleeveNet: data.statementSleeveNet,
        statementSleeveAccountIds: data.statementSleeveAccountIds,
      },
    );
    expect(card?.groups.map((group) => group.id)).toEqual(["investments"]);
    expect(card?.groups[0]?.rows).toMatchObject([
      { id: "depot", value: 5_500, count: 1 },
      { id: "bitcoin", value: 1_000, count: 1 },
    ]);
    expect(card?.net).toBe(6_500);
  });

  it("Strategien with no holdings land under Anlagen → Depots", async () => {
    fleetRows.current = [];
    sleeveViews.current = [sleeve("depot-2", 800)];
    const data = await getBridgePageData("user-1");
    expect(data.totalWealth).toBe(800);
    expect(data.statementSleeveNet).toBe(800);
    expect(bridgeInvestedAum(data.treasury)).toBe(800);
    const card = projectBridgeAccountCard(
      [
        {
          id: "depot-2",
          accountType: "bank_portfolio",
          totalValue: 0,
          positionCount: 0,
        },
      ],
      labelFor,
      "unified",
      data.accountLiveMarks,
      {
        total: data.totalWealth,
        statementSleeveNet: data.statementSleeveNet,
        statementSleeveAccountIds: data.statementSleeveAccountIds,
      },
    );
    expect(card?.groups.map((group) => group.id)).toEqual(["investments"]);
    expect(card?.groups[0]?.rows).toMatchObject([
      { id: "depot", value: 800, count: 1 },
    ]);
  });
});
