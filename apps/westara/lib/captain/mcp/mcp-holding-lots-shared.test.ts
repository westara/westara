import { describe, expect, it } from "vitest";

import { computeOpenPurchaseLotsFromEvents } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import type { McpHoldingLotSourceRow } from "@/lib/captain/mcp/mcp-holding-lots-shared";
import {
  mcpHoldingLotQuerySymbols,
  projectMcpHoldingLots,
} from "@/lib/captain/mcp/mcp-holding-lots-shared";
import { MCP_HOLDING_MASKED_NAME } from "@/lib/captain/mcp/mcp-holdings-shared";

const scope = {
  actorUserId: "user-a",
  householdId: "hh-1",
  memberUserIds: ["user-a", "user-b"],
};

function baseRow(
  overrides: Partial<McpHoldingLotSourceRow> = {},
): McpHoldingLotSourceRow {
  return {
    id: "h1",
    userId: "user-a",
    householdId: "hh-1",
    accountId: "acc-1",
    name: "World ETF",
    rawName: "World ETF",
    symbol: "VWCE",
    accountName: "Depot",
    accountType: "bank_portfolio",
    attribution: "mine",
    connectionStatus: "manual",
    nativeCurrency: "EUR",
    isActive: true,
    isPortemonnaie: false,
    statementBook: false,
    quoteMode: "market",
    hasBankLink: false,
    isLinkedWallet: false,
    hasReadKey: false,
    hasDepotLink: false,
    etoroConnected: false,
    assetClass: "etf",
    quantity: 10,
    value: 1200,
    currency: "EUR",
    hasInstrument: true,
    pricingTicker: "VWCE.DE",
    instrumentIsin: null,
    instrumentCoingeckoId: null,
    institutionName: null,
    lastPrice: 120,
    priceUpdatedAt: new Date("2026-11-01T12:00:00Z"),
    costBasisBase: 1000,
    unrealizedPnl: 200,
    lotCurrency: "EUR",
    openLots: [
      {
        quantity: 6,
        buyPrice: 90,
        fees: 1.5,
        feesBase: 1.5,
        unitCost: 90.25,
        unitCostBase: 90.25,
        buyDate: "2025-01-15",
      },
      {
        quantity: 4,
        buyPrice: 110,
        fees: 1,
        feesBase: 1,
        unitCost: 110.25,
        unitCostBase: 110.25,
        buyDate: "2025-06-01",
      },
    ],
    ...overrides,
  };
}

describe("mcpHoldingLotQuerySymbols", () => {
  it("uppercases, trims, and drops blanks and duplicates", () => {
    expect(mcpHoldingLotQuerySymbols(["aapl", " AAPL ", "", "  "])).toEqual([
      "AAPL",
    ]);
  });
});

describe("computeOpenPurchaseLotsFromEvents", () => {
  it("keeps buy price and fees on remaining FIFO lots after a partial sell", () => {
    const lots = computeOpenPurchaseLotsFromEvents([
      {
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        fee: 5,
        feeBase: 5,
        transactionDate: "2025-01-10",
        createdAt: new Date("2025-01-10T10:00:00Z"),
      },
      {
        transactionType: "buy",
        quantity: 5,
        price: 120,
        amountEur: 600,
        fee: 2,
        feeBase: 2,
        transactionDate: "2025-03-01",
        createdAt: new Date("2025-03-01T10:00:00Z"),
      },
      {
        transactionType: "sell",
        quantity: 4,
        price: 130,
        amountEur: 520,
        fee: 0,
        feeBase: 0,
        transactionDate: "2025-04-01",
        createdAt: new Date("2025-04-01T10:00:00Z"),
      },
    ]);
    expect(lots).toHaveLength(2);
    expect(lots[0]?.buyDate).toBe("2025-01-10");
    expect(lots[0]?.quantity).toBeCloseTo(6, 8);
    expect(lots[0]?.buyPrice).toBe(100);
    expect(lots[0]?.fees).toBeCloseTo(3, 8);
    expect(lots[1]?.quantity).toBeCloseTo(5, 8);
    expect(lots[1]?.buyPrice).toBe(120);
    expect(lots[1]?.fees).toBeCloseTo(2, 8);
  });
});

describe("list_holding_lots projection", () => {
  it("returns own lots with Unrealisiert figures and drops partner rows", () => {
    const page = projectMcpHoldingLots({
      scope,
      holdings: [
        baseRow(),
        baseRow({
          id: "h2",
          userId: "user-b",
          accountId: "acc-2",
          attribution: "partner",
          symbol: "PART",
          name: "Partner Secret",
        }),
      ],
      limit: 50,
    });
    expect(page.total).toBe(1);
    expect(page.truncated).toBe(false);
    const row = page.positions[0];
    expect(row).toMatchObject({
      id: "h1",
      symbol: "VWCE",
      name: "World ETF",
      quantity: 10,
      costBasis: 1000,
      currentValue: 1200,
      unrealizedGain: 200,
      unrealizedPct: 20,
      currency: "EUR",
      lotCurrency: "EUR",
      source: "manual",
      ownership: "own",
    });
    expect(row?.lots).toEqual([
      {
        buyDate: "2025-01-15",
        quantity: 6,
        buyPrice: 90,
        fees: 1.5,
        currency: "EUR",
      },
      {
        buyDate: "2025-06-01",
        quantity: 4,
        buyPrice: 110,
        fees: 1,
        currency: "EUR",
      },
    ]);
  });

  it("masks an Art. 9 name and keeps amounts", () => {
    const page = projectMcpHoldingLots({
      scope,
      holdings: [
        baseRow({
          name: "Krankenkasse",
          rawName: "Krankenkasse",
        }),
      ],
      unmaskOwn: false,
      limit: 50,
    });
    expect(page.positions).toHaveLength(1);
    expect(page.positions[0]?.name).toBe(MCP_HOLDING_MASKED_NAME);
    expect(page.positions[0]?.quantity).toBe(10);
    expect(page.positions[0]?.costBasis).toBe(1000);
    expect(page.positions[0]?.lots[0]?.fees).toBe(1.5);
  });

  it("labels a lot fee with that trade's currency", () => {
    const page = projectMcpHoldingLots({
      scope,
      holdings: [
        baseRow({
          currency: "USD",
          lotCurrency: "USD",
          openLots: [
            {
              quantity: 1,
              buyPrice: 10,
              fees: 2,
              feesBase: 1.8,
              unitCost: 12,
              unitCostBase: 11,
              buyDate: "2025-02-01",
              currency: "EUR",
            },
          ],
        }),
      ],
      unmaskOwn: true,
      limit: 50,
    });
    expect(page.positions[0]?.lots[0]?.currency).toBe("EUR");
    expect(page.positions[0]?.lots[0]?.fees).toBe(2);
  });

  it("caps each position's lots at the page limit and marks the page truncated", () => {
    const openLots = Array.from({ length: 5 }, (_, index) => ({
      quantity: 1,
      buyPrice: 10 + index,
      fees: 0.1,
      feesBase: 0.1,
      unitCost: 10.1 + index,
      unitCostBase: 10.1 + index,
      buyDate: `2025-0${index + 1}-01`,
    }));
    const page = projectMcpHoldingLots({
      scope,
      holdings: [baseRow({ openLots })],
      limit: 2,
    });
    expect(page.total).toBe(1);
    expect(page.truncated).toBe(true);
    expect(page.positions).toHaveLength(1);
    expect(page.positions[0]?.lots).toHaveLength(2);
    expect(page.positions[0]?.lots.map((lot) => lot.buyDate)).toEqual([
      "2025-01-01",
      "2025-02-01",
    ]);
  });
});
