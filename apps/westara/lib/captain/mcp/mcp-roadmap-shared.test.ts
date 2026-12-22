import { describe, expect, it } from "vitest";
import {
  MCP_ACCOUNT_MASKED_NAME,
  projectMcpAccounts,
} from "@/lib/captain/mcp/mcp-accounts-shared";
import type { McpHouseholdBookingScope } from "@/lib/captain/mcp/mcp-data-filters";
import {
  MCP_MEMBER_MASKED_NAME,
  projectMcpHouseholdMembers,
} from "@/lib/captain/mcp/mcp-household-members-shared";
import {
  mcpVisibleMarketBook,
  projectMcpNetWorth,
} from "@/lib/captain/mcp/mcp-net-worth-shared";
import {
  mcpContractDebitMonths,
  mcpTransactionMatchesQuery,
  projectMcpCashflowForecast,
  projectMcpSpending,
  projectMcpUpcomingDebits,
  simulateMcpSavingsPace,
} from "@/lib/captain/mcp/mcp-roadmap-shared";

const scope: McpHouseholdBookingScope = {
  actorUserId: "ada",
  householdId: "house",
  memberUserIds: ["ada", "ben"],
};

describe("get_net_worth", () => {
  it("keeps the ring total and leaves a partner account out of the slices", () => {
    const page = projectMcpNetWorth({
      currency: "EUR",
      moduleEnabled: true,
      rows: [
        { id: "cash", accountType: "bank_cash", totalValue: 1_000 },
        { id: "depot", accountType: "bank_portfolio", totalValue: 2_000 },
        {
          id: "home",
          accountType: "home",
          totalValue: 50_000,
          yourValue: 50_000,
          includeInTotal: true,
          illiquidCategory: "home",
        },
        {
          id: "car",
          accountType: "vehicle",
          totalValue: 3_000,
          yourValue: 3_000,
          includeInTotal: true,
          illiquidCategory: "vehicle",
        },
        {
          id: "loan",
          accountType: "other",
          totalValue: -4_000,
          aisRemoteKind: "loan",
          loanBalanceKnown: true,
        },
      ],
    });
    const byType = Object.fromEntries(
      page.byType.map((slice) => [slice.type, slice.amount]),
    );
    expect(byType.cash).toBe(1_000);
    expect(byType.holdings).toBe(2_000);
    expect(byType.real_estate).toBe(50_000);
    expect(byType.sachwerte).toBe(3_000);
    expect(byType.loans).toBe(-4_000);
    expect(page.net).toBe(52_000);
    expect(page.balanceIncomplete).toBe(false);
    expect(JSON.stringify(page)).not.toMatch(/iban|finapi|banksapi/i);
  });

  it("uses the visible market-book marks, not the stored registry sum", () => {
    const book = mcpVisibleMarketBook(
      {
        marketAum: 9_000,
        cashAum: 9_000,
        investedAum: 0,
        btcAum: 0,
        marks: {
          cash: { value: 1_500, cash: 1_500, invested: 0, btc: 0 },
          hidden: { value: 7_500, cash: 7_500, invested: 0, btc: 0 },
        },
      },
      new Set(["cash"]),
    );
    expect(book.marketAum).toBe(1_500);
    expect(book.marks.hidden).toBeUndefined();
    const page = projectMcpNetWorth({
      currency: "EUR",
      moduleEnabled: false,
      scope: "unified",
      marketBook: book,
      rows: [{ id: "cash", accountType: "bank_cash", totalValue: 100 }],
    });
    expect(page.byType.find((slice) => slice.type === "cash")?.amount).toBe(
      1_500,
    );
    expect(page.net).toBe(1_500);
    // Illiquid module off → preference_disabled coverage (addendum §3.4).
    expect(page.balanceIncomplete).toBe(true);
    expect(page.netPublishable).toBe(false);
    expect(
      page.omitted.some((entry) => entry.reason === "preference_disabled"),
    ).toBe(true);
  });

  it("omits Sachwerte when the preference is off", () => {
    const page = projectMcpNetWorth({
      currency: "EUR",
      moduleEnabled: false,
      locale: "de",
      rows: [
        {
          id: "home",
          accountType: "home",
          totalValue: 50_000,
          yourValue: 50_000,
          includeInTotal: true,
          illiquidCategory: "home",
        },
      ],
    });
    expect(page.net).toBe(0);
    expect(
      page.byType.find((slice) => slice.type === "real_estate")?.amount,
    ).toBe(0);
    expect(page.preferenceNote).toMatch(/Sachwerte/);
  });
});

describe("list_accounts", () => {
  it("drops a partner account and hides the IBAN and a special-category name", () => {
    const page = projectMcpAccounts({
      scope,
      currency: "EUR",
      unmaskOwn: false,
      limit: 20,
      accounts: [
        {
          id: "own",
          userId: "ada",
          householdId: "house",
          name: "DE89370400440532013000 Tagesgeld",
          attribution: "mine",
          accountType: "bank_cash",
          balance: 10,
          currency: "EUR",
          isActive: true,
        },
        {
          id: "health",
          userId: "ada",
          householdId: "house",
          name: "Krankenkasse",
          attribution: "mine",
          accountType: "bank_cash",
          balance: 20,
          currency: "EUR",
          isActive: true,
        },
        {
          id: "home",
          userId: "ada",
          householdId: "house",
          name: "House",
          attribution: "mine",
          accountType: "home",
          balance: null,
          currency: "CHF",
          isActive: true,
        },
        {
          id: "partner",
          userId: "ben",
          householdId: "house",
          name: "Ben private",
          attribution: "partner",
          accountType: "bank_cash",
          balance: 9_000,
          currency: "EUR",
          isActive: true,
        },
        {
          id: "other-house",
          userId: "ben",
          householdId: "elsewhere",
          name: "Old joint",
          attribution: "joint",
          accountType: "bank_cash",
          balance: 4_000,
          currency: "EUR",
          isActive: true,
        },
      ],
    });
    expect(page.accounts.map((row) => row.id).sort()).toEqual([
      "health",
      "home",
      "own",
    ]);
    expect(page.accounts.find((row) => row.id === "home")).toMatchObject({
      balance: null,
      currency: "CHF",
    });
    expect(page.accounts.find((row) => row.id === "health")?.name).toBe(
      MCP_ACCOUNT_MASKED_NAME,
    );
    expect(JSON.stringify(page)).not.toContain("DE89");
    expect(JSON.stringify(page)).not.toContain("9000");
    expect(page.accounts[0]).not.toHaveProperty("institutionName");
  });
});

describe("list_household_members", () => {
  it("returns a given name and no share and no email", () => {
    const page = projectMcpHouseholdMembers({
      actorUserId: "ada",
      members: [
        {
          userId: "ada",
          displayName: "Ada Lovelace",
          email: "ada@example.com",
          role: "owner",
        },
        {
          userId: "ben",
          displayName: "ben@example.com",
          email: "ben@example.com",
          role: "member",
        },
      ],
    });
    expect(page.members[0]).toMatchObject({
      name: "Ada",
      isSelf: true,
      ownershipShare: null,
    });
    expect(page.members[1]?.name).toBe(MCP_MEMBER_MASKED_NAME);
    expect(JSON.stringify(page)).not.toContain("@");
    expect(page.note).toMatch(/does not store ownership shares/);
  });
});

describe("search and spending", () => {
  it("matches free text and sums only the rows it is given", () => {
    expect(
      mcpTransactionMatchesQuery(
        { payee: "Baker Street", category: "Food", accountName: "Cash" },
        "baker",
      ),
    ).toBe(true);
    expect(
      mcpTransactionMatchesQuery(
        { payee: "Baker Street", category: "Food", accountName: null },
        "x",
      ),
    ).toBe(false);
    const page = projectMcpSpending({
      group: "category",
      limit: 10,
      rows: [
        {
          date: "2026-01-02",
          payee: "Baker",
          amount: 12.5,
          flow: "expense",
          category: "Food",
          accountName: null,
          accountLast4: null,
        },
        {
          date: "2026-01-03",
          payee: "Grocer",
          amount: 7.5,
          flow: "expense",
          category: "Food",
          accountName: null,
          accountLast4: null,
        },
      ],
    });
    expect(page.buckets).toEqual([{ key: "Food", amount: 20, count: 2 }]);
    expect(page.totalAmount).toBe(20);
  });
});

describe("upcoming debits and forecast", () => {
  it("returns a debit and a typed notice-by, and no renewal date", () => {
    const debits = projectMcpUpcomingDebits(
      [
        {
          id: "rent",
          displayName: "Rent",
          category: "Housing",
          cadence: "monthly",
          lastAmount: 900,
          currency: "EUR",
          status: "active",
          nextRenewal: "2030-01-01",
          noticeBy: "2026-06-01",
          evidenceBookings: [{ date: "2026-04-01", amount: 900 }],
        },
        {
          id: "health",
          displayName: "Krankenkasse",
          category: "Health",
          cadence: "monthly",
          lastAmount: 400,
          currency: "EUR",
          status: "active",
          nextRenewal: null,
          noticeBy: null,
        },
        {
          id: "paused",
          displayName: "Paused rent",
          category: "Housing",
          cadence: "monthly",
          lastAmount: 50,
          currency: "EUR",
          status: "paused",
          nextRenewal: null,
          noticeBy: null,
          evidenceBookings: [{ date: "2026-04-01", amount: 50 }],
        },
      ],
      "2026-05-02",
    );
    expect(debits).toHaveLength(1);
    expect(debits[0]).toMatchObject({
      id: "rent",
      noticeBy: "2026-06-01",
      amount: 900,
    });
    expect(debits[0]?.nextDebit).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(debits)).not.toContain("2030-01-01");
    expect(JSON.stringify(debits)).not.toContain("nextRenewal");
    expect(JSON.stringify(debits)).not.toContain("Paused");
    expect(
      mcpContractDebitMonths({
        status: "active",
        cadence: "monthly",
        evidenceBookings: [{ date: "2026-04-01", amount: 900 }],
        todayIso: "2026-05-01",
        months: ["2026-05", "2026-06", "2026-07"],
      }),
    ).toEqual(["2026-05", "2026-06", "2026-07"]);
  });

  it("forecasts the plan and leaves a special category out", () => {
    const months = projectMcpCashflowForecast({
      months: ["2026-05"],
      planned: [
        { month: "2026-05", flow: "income", amount: 3_000, category: "Salary" },
        { month: "2026-05", flow: "expense", amount: 800, category: "Housing" },
        {
          month: "2026-05",
          flow: "expense",
          amount: 200,
          category: "Krankenkasse",
        },
        {
          month: "2026-05",
          flow: "expense",
          amount: 400,
          category: "Account transfer",
        },
      ],
      debits: [{ month: "2026-05", amount: 100 }],
    });
    expect(months[0]).toEqual({
      month: "2026-05",
      plannedIncome: 3_000,
      plannedExpense: 800,
      scheduledDebits: 100,
      net: 2_100,
    });
  });
});

describe("savings simulator", () => {
  it("divides the gap with no interest", () => {
    expect(
      simulateMcpSavingsPace({
        targetAmount: 1_000,
        currentAmount: 100,
        monthlyContribution: 100,
        today: "2026-05-02",
      }),
    ).toMatchObject({ gap: 900, months: 9, arrivalDate: "2027-02-02" });
    expect(
      simulateMcpSavingsPace({
        targetAmount: 1_000,
        currentAmount: 100,
        monthlyContribution: 0,
        today: "2026-05-02",
      }).months,
    ).toBeNull();
  });
});
