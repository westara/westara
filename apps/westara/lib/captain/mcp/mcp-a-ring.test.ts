import { describe, expect, it } from "vitest";

import { projectMcpNetWorth } from "@/lib/captain/mcp/mcp-net-worth-shared";

describe("MCP A get_net_worth ring", () => {
  it("keeps legacy byType and adds ten slices + scope fields", () => {
    const page = projectMcpNetWorth({
      currency: "EUR",
      moduleEnabled: true,
      scope: "unified",
      marketBook: {
        marketAum: 6_500,
        cashAum: 1_100,
        investedAum: 5_400,
        btcAum: 2_000,
        marks: {
          cash: { value: 1_000, cash: 1_000, invested: 0, btc: 0 },
          wallet: { value: 100, cash: 100, invested: 0, btc: 0 },
          depot: {
            value: 5_500,
            cash: 0,
            invested: 5_500,
            btc: 2_000,
            xbt: 500,
          },
        },
      },
      rows: [
        { id: "cash", accountType: "bank_cash", totalValue: 1_000 },
        {
          id: "wallet",
          accountType: "bank_cash",
          totalValue: 100,
          isPortemonnaie: true,
        },
        { id: "depot", accountType: "bank_portfolio", totalValue: 5_500 },
        {
          id: "home",
          accountType: "home",
          totalValue: 10_000,
          yourValue: 10_000,
          includeInTotal: true,
          illiquidCategory: "home",
        },
        {
          id: "loan",
          accountType: "other",
          totalValue: -1_000,
          aisRemoteKind: "loan",
          loanBalanceKnown: true,
        },
      ],
    });

    expect(page.scope).toBe("unified");
    expect(page.requestedScope).toBe("unified");
    expect(page.slices.bankCash).toBeGreaterThan(0);
    expect(page.slices.cashWallets).toBe(100);
    expect(page.slices.bitcoinBtc).toBe(2_000);
    expect(page.slices.bitcoinXbt).toBe(500);
    expect(page.slices.realEstate).toBe(10_000);
    expect(page.slices.sachwerte).toBe(0);
    expect(page.omitted[0]?.reason).toBe("partner_private_excluded");
    expect(page.netPublishable).toBe(!page.balanceIncomplete);
    // Legacy byType still folds Bitcoin into holdings.
    expect(
      page.byType.find((s) => s.type === "holdings")?.amount,
    ).toBeGreaterThan(page.slices.holdings);
    expect(JSON.stringify(page)).not.toMatch(/XBT\*/);
  });

  it("puts Fonds statementBook into statementBooks and out of holdings", () => {
    const page = projectMcpNetWorth({
      currency: "EUR",
      moduleEnabled: true,
      scope: "unified",
      rows: [
        { id: "cash", accountType: "bank_cash", totalValue: 1_000 },
        {
          id: "fonds",
          accountType: "bank_portfolio",
          totalValue: 4_000,
          statementBook: true,
        },
        {
          id: "depot",
          accountType: "bank_portfolio",
          totalValue: 6_000,
        },
      ],
    });

    expect(page.slices.statementBooks).toBe(4_000);
    expect(page.slices.holdings).toBe(6_000);
    // Non-overlap: Fonds is not also counted inside holdings.
    expect(page.slices.holdings + page.slices.statementBooks).toBe(10_000);
    const sliceSum = (Object.values(page.slices) as number[]).reduce(
      (sum, amount) => sum + amount,
      0,
    );
    expect(Math.abs(sliceSum - page.net)).toBeLessThanOrEqual(0.05);
    expect(
      page.omitted.some(
        (entry) => entry.reason === "classification_unavailable",
      ),
    ).toBe(false);
  });

  it("marks focus_unavailable when a scoped request has no market book", () => {
    const page = projectMcpNetWorth({
      currency: "EUR",
      moduleEnabled: true,
      scope: "portfolio",
      rows: [{ id: "cash", accountType: "bank_cash", totalValue: 50 }],
    });
    expect(page.requestedScope).toBe("portfolio");
    expect(page.scope).toBe("unified");
    expect(page.balanceIncomplete).toBe(true);
    expect(page.netPublishable).toBe(false);
    expect(page.omitted.some((e) => e.reason === "focus_unavailable")).toBe(
      true,
    );
  });
});
