import { describe, expect, it } from "vitest";

import mcpDe from "@/lib/i18n/namespace-snippets/mcp-de.json";
import mcpEn from "@/lib/i18n/namespace-snippets/mcp-en.json";

import type { McpHouseholdBookingScope } from "./mcp-data-filters";
import {
  isMcpHoldingAccount,
  MCP_HOLDING_MASKED_NAME,
  MCP_HOLDING_MASKED_SYMBOL,
  type McpHoldingSourceRow,
  projectMcpHoldings,
} from "./mcp-holdings-shared";

const scope: McpHouseholdBookingScope = {
  actorUserId: "marco",
  householdId: "hh-1",
  memberUserIds: ["marco", "ada"],
};

function position(
  overrides: Partial<McpHoldingSourceRow> & Pick<McpHoldingSourceRow, "id">,
): McpHoldingSourceRow {
  return {
    userId: "marco",
    householdId: "hh-1",
    accountId: overrides.accountId ?? overrides.id,
    name: "Vanguard FTSE All-World",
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
    quantity: 2,
    value: 200,
    currency: "EUR",
    hasInstrument: false,
    pricingTicker: null,
    instrumentIsin: null,
    instrumentCoingeckoId: null,
    institutionName: null,
    lastPrice: 100,
    priceUpdatedAt: null,
    ...overrides,
  };
}

describe("list_holdings projection", () => {
  it("returns own and joint positions and drops partner, Fonds, and Sachwerte", () => {
    const page = projectMcpHoldings({
      scope,
      limit: 20,
      holdings: [
        position({
          id: "own",
          symbol: "VWCE",
          name: "E2E Holding",
          value: 200,
        }),
        position({
          id: "joint",
          userId: "ada",
          symbol: "AAPL",
          name: "Apple",
          attribution: "joint",
          hasDepotLink: true,
          connectionStatus: "connected",
          value: 50,
        }),
        position({
          id: "partner",
          userId: "ada",
          symbol: "PARTNER",
          name: "E2E Partner Position",
          attribution: "partner",
          value: 9,
        }),
        position({
          id: "ada-mine",
          userId: "ada",
          symbol: "PRIV",
          name: "Ada eigen",
          attribution: "mine",
          value: 4,
        }),
        position({
          id: "fonds",
          symbol: "FONDS",
          name: "E2E Fonds",
          statementBook: true,
          value: 80,
        }),
        position({
          id: "statement-quote",
          symbol: "NAV",
          name: "Statement fund",
          quoteMode: "statement",
          value: 70,
        }),
        position({
          id: "house",
          symbol: "HOME",
          name: "Wohnhaus",
          accountType: "property",
          value: 400_000,
        }),
        position({
          id: "closed",
          symbol: "OLD",
          quantity: 0,
          value: 0,
        }),
        position({
          id: "wallet",
          symbol: "EUR",
          name: "Portemonnaie",
          accountType: "bank_cash",
          isPortemonnaie: true,
          assetClass: "cash",
          value: 40,
        }),
        position({
          id: "giro",
          symbol: "EUR",
          name: "Giro",
          accountType: "bank_cash",
          assetClass: "cash",
          value: 1000,
        }),
        position({
          id: "broker-cash",
          symbol: "USD",
          name: "Broker cash",
          accountType: "bank_cash",
          assetClass: "cash",
          hasReadKey: true,
          quantity: 15,
          value: 14,
        }),
      ],
    });

    expect(page.truncated).toBe(false);
    expect(page.total).toBe(3);
    expect(page.holdings.map((row) => row.id)).toEqual([
      "broker-cash",
      "own",
      "joint",
    ]);
    const own = page.holdings.find((row) => row.id === "own");
    expect(own).toEqual({
      id: "own",
      symbol: "VWCE",
      displayName: null,
      name: "E2E Holding",
      quantity: 2,
      value: 200,
      currency: "EUR",
      source: "manual",
      ownership: "own",
      priceStatus: "unresolved",
    });
    expect(page.holdings.find((row) => row.id === "joint")?.source).toBe(
      "depot",
    );
    expect(page.holdings.find((row) => row.id === "joint")?.ownership).toBe(
      "joint",
    );
    expect(page.holdings.find((row) => row.id === "broker-cash")).toMatchObject(
      {
        source: "read_key",
        priceStatus: null,
      },
    );
    const text = JSON.stringify(page);
    expect(text).not.toContain("E2E Partner Position");
    expect(text).not.toContain("E2E Fonds");
    expect(text).not.toContain("Wohnhaus");
    expect(text).not.toContain("notes");
    expect(Object.keys(own ?? {}).sort()).toEqual([
      "currency",
      "displayName",
      "id",
      "name",
      "ownership",
      "priceStatus",
      "quantity",
      "source",
      "symbol",
      "value",
    ]);
  });

  it("returns an empty list when every row is out", () => {
    const page = projectMcpHoldings({
      scope,
      limit: 20,
      holdings: [position({ id: "fonds", statementBook: true, name: "Fonds" })],
    });
    expect(page).toEqual({ holdings: [], truncated: false, total: 0 });
  });

  it("masks an Art. 9 name and still shows quantity and value", () => {
    const own = position({
      id: "health",
      name: "Krankenkasse",
      symbol: "HEAL",
      attribution: "mine",
      value: 12.5,
    });
    const joint = position({
      id: "joint-health",
      userId: "ada",
      name: "Gewerkschaft",
      symbol: "GEW",
      attribution: "joint",
      value: 8,
    });
    const masked = projectMcpHoldings({
      scope,
      limit: 20,
      holdings: [own, joint],
    });
    expect(masked.holdings.map((row) => row.name)).toEqual([
      MCP_HOLDING_MASKED_NAME,
      MCP_HOLDING_MASKED_NAME,
    ]);
    expect(masked.holdings.map((row) => row.value)).toEqual([12.5, 8]);
    expect(masked.holdings.map((row) => row.quantity)).toEqual([2, 2]);

    const unmasked = projectMcpHoldings({
      scope,
      limit: 20,
      unmaskOwn: true,
      holdings: [own, joint],
    });
    expect(unmasked.holdings.find((row) => row.id === "health")?.name).toBe(
      "Krankenkasse",
    );
    expect(
      unmasked.holdings.find((row) => row.id === "joint-health")?.name,
    ).toBe(MCP_HOLDING_MASKED_NAME);
  });

  it("masks a symbol that itself names a special category", () => {
    const page = projectMcpHoldings({
      scope,
      limit: 20,
      holdings: [
        position({
          id: "sym",
          symbol: "Gewerkschaft",
          name: "Listed",
        }),
      ],
    });
    expect(page.holdings[0]?.symbol).toBe(MCP_HOLDING_MASKED_SYMBOL);
    expect(page.holdings[0]?.value).toBe(200);
  });

  it("prefers read key over a depot link", () => {
    expect(
      isMcpHoldingAccount(
        position({
          id: "key",
          hasReadKey: true,
          hasDepotLink: true,
          connectionStatus: "connected",
        }),
      ),
    ).toBe(true);
    const page = projectMcpHoldings({
      scope,
      limit: 5,
      holdings: [
        position({
          id: "key",
          hasReadKey: true,
          hasDepotLink: true,
          connectionStatus: "connected",
        }),
      ],
    });
    expect(page.holdings[0]?.source).toBe("read_key");
  });

  it("caps the page after the visibility filter", () => {
    const page = projectMcpHoldings({
      scope,
      limit: 1,
      holdings: [
        position({ id: "a", symbol: "AAA" }),
        position({ id: "b", symbol: "BBB" }),
        position({
          id: "hidden",
          userId: "ada",
          attribution: "partner",
          symbol: "ZZZ",
        }),
      ],
    });
    expect(page.truncated).toBe(true);
    expect(page.total).toBe(2);
    expect(page.holdings).toHaveLength(1);
  });
});

describe("holdings consent copy", () => {
  it("uses the approved one-liner on the scope tick", () => {
    expect(mcpDe.mcp.scopeHints["5"]).toBe(
      "Positionen, Werte und offene Kauf-Lots, wie sie in der App stehen.",
    );
    expect(mcpEn.mcp.scopeHints["5"]).toBe(
      "Positions, values, and open purchase lots as shown in the app.",
    );
    expect(mcpDe.mcp.scopeHoldings).toBe("Finanzwerte");
    expect(mcpEn.mcp.scopeHoldings).toBe("Investments");
  });

  it("maps BTC/XBT/BITCOIN to Bitcoin BTC and BTCB2 to Bitcoin XBT", () => {
    const page = projectMcpHoldings({
      scope,
      limit: 20,
      holdings: [
        position({
          id: "btc",
          symbol: "BTC",
          name: "Bitcoin",
          assetClass: "crypto",
          accountType: "btc_wallet",
          quantity: 1,
          value: 50_000,
        }),
        position({
          id: "xbt-alias",
          symbol: "XBT",
          name: "Bitcoin alias",
          assetClass: "crypto",
          accountType: "btc_wallet",
          quantity: 1,
          value: 50_000,
        }),
        position({
          id: "bitcoin",
          symbol: "BITCOIN",
          name: "Bitcoin word",
          assetClass: "crypto",
          accountType: "btc_wallet",
          quantity: 1,
          value: 50_000,
        }),
        position({
          id: "btcb2",
          symbol: "BTCB2",
          name: "Bitcoin XBT",
          assetClass: "crypto",
          accountType: "btc_wallet",
          quantity: 1,
          value: 1_000,
        }),
      ],
    });
    const byId = Object.fromEntries(page.holdings.map((row) => [row.id, row]));
    expect(byId.btc?.displayName).toBe("Bitcoin BTC");
    expect(byId.btc?.symbol).toBe("BTC");
    expect(byId["xbt-alias"]?.displayName).toBe("Bitcoin BTC");
    expect(byId.bitcoin?.displayName).toBe("Bitcoin BTC");
    expect(byId.btcb2?.displayName).toBe("Bitcoin XBT");
    expect(byId.btcb2?.symbol).toBe("BTCB2");
    expect(JSON.stringify(page)).not.toMatch(/XBT\*/);
  });
});
