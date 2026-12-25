import { vi } from "vitest";

vi.mock("server-only", () => ({}));

import { readFileSync } from "node:fs";
import path from "node:path";

import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import {
  MCP_MONEY_CLOCK_DESCRIPTION,
  MCP_MONEY_CLOCK_TOOLS,
  MCP_NET_WORTH_RING_DESCRIPTION,
} from "@/lib/captain/mcp/mcp-money-shared";
import { initializeResult } from "@/lib/captain/mcp/mcp-protocol";
import {
  MCP_SCOPES,
  MCP_SERVER_TITLE,
  MCP_SERVER_VERSION,
  MCP_TOOL_SCOPE,
} from "@/lib/captain/mcp/mcp-shared";
import {
  MCP_TOOL_DESCRIPTORS,
  mcpToolsForScopes,
} from "@/lib/captain/mcp/mcp-tool-registry";

const EXPECTED_TITLES: Record<string, string> = {
  get_budget_summary: "Budget summary",
  list_transactions: "List transactions",
  list_budget_rules: "List categorization rules",
  list_contracts: "List contracts",
  get_cash_wallets: "Cash wallets",
  list_holdings: "List holdings",
  list_holding_lots: "List holding lots",
  list_illiquid_assets: "List illiquid assets (Sachwerte)",
  list_savings_goals: "List savings goals",
  simulate_savings_goal: "Simulate savings pace",
  search_transactions: "Search transactions",
  spending_by_category: "Spending by category",
  list_upcoming_debits: "Upcoming debits",
  get_net_worth: "Net worth",
  list_accounts: "List accounts",
  list_household_members: "List household members",
  forecast_cashflow: "Cash-flow forecast",
};

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** Sentences that must stay byte-identical (Art. 9 / special category). */
const ART9_SENTENCES: Record<string, readonly string[]> = {
  "A name or category that would reveal a special category is replaced.": [
    "list_illiquid_assets",
  ],
  "A name that would reveal a special category is replaced.": [
    "list_holdings",
    "list_holding_lots",
    "list_savings_goals",
    "list_accounts",
  ],
  "A query that would reveal a special category returns no rows unless this token's own-account consent is on.":
    ["search_transactions"],
  "Bookings that may reveal special categories follow the note on each response.":
    [
      "get_budget_summary",
      "list_transactions",
      "list_budget_rules",
      "list_contracts",
      "get_cash_wallets",
    ],
  "Rejected contracts and rows that would reveal a special category are omitted.":
    ["list_upcoming_debits"],
  "Rows that would reveal a special category are left out of the sums.": [
    "forecast_cashflow",
  ],
};

const BEHAVIOUR_SENTENCE = /(^|[.;:]\s)(Do not|do not|Never|Use |State )/;

const EXPECTED_DESCRIPTION: Record<string, string> = {
  get_budget_summary: `Budget summary for a period: planned, actual and variance per category, plus the totals. Own-account transfers (Kontotransfer) are not counted in totals. Bookings hidden in the app are excluded. Read-only. Bookings that may reveal special categories follow the note on each response. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_transactions: `List actual spending and income in a date window: date, payee, amount, category, account name and the account's last four digits. Read-only. Payee is the counterparty name, or Unknown, at most 80 characters. Bookings that may reveal special categories follow the note on each response. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_budget_rules: `List the captain's categorization rules: the payee pattern, the category it assigns, and any amount bounds. Read-only. Bookings that may reveal special categories follow the note on each response. Pass after from a prior nextAfter to continue; page size 200; order by id; next page has no duplicates.`,
  list_contracts: `List recurring obligations (contracts): name, cadence, last amount, currency, status, the next debit when no renewal is stored, and notice-by when the captain typed one. Read-only. Rejected contracts are omitted. Bookings that may reveal special categories follow the note on each response.`,
  get_cash_wallets: `List Portemonnaie / cash wallet balances the captain can see: own and joint wallets, with currency, ownership (own or joint) and last activity. Read-only. Bank account balances are not cash wallets. Notes and receipts are not included. Bookings that may reveal special categories follow the note on each response. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_holdings: `List Finanzwerte positions the captain can see: symbol, name, quantity, and value in home currency. Source is manual, read key, or depot. Own and joint only. Read-only. No trading and no broker write. Statement books (Fonds), illiquid assets, notes, and receipts are not included. Illiquid assets are on list_illiquid_assets. A name that would reveal a special category is replaced. The quantity and value stay. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_holding_lots: `List open purchase lots for Finanzwerte positions the captain can see, with cost basis and unrealised gain per position. Each lot has buy date, quantity, buy price, fees and currency. Position figures match Unrealisiert in the app (cost basis, current value, unrealised gain in home currency and percent). Own and joint only. Same scope as list_holdings. Read-only. No trading and no broker write. Statement books (Fonds), illiquid assets, notes, and receipts are not included. A name that would reveal a special category is replaced. The quantities and amounts stay. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_illiquid_assets: `List Sachwerte the captain can see: name, category, value, currency and ownership (own or joint). Category is the kind the app shows: home (real estate), land, vehicle, valuable (precious metal), or misc (other). Value is the amount on the Sachwerte list, in the asset currency, or null when none is entered. Own and joint only. Read-only. Returned only when Sachwerte are turned on in the app; otherwise the list is empty and preferenceNote says so. Partner-private assets, statement books (Fonds), notes, and receipts are not included. A name or category that would reveal a special category is replaced. The value stays. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_savings_goals: `List savings goals the captain can see: name, target amount, current amount, currency, target date, and monthly contribution. Current amount is the sum of linked savings-pot balances in home currency, the same sum the app shows. Monthly contribution is the remaining gap divided by the whole months left, rounded up to the next whole unit. It is not a recorded transfer, not an auto-invest plan, and not advice. It is null when the goal is reached, the date has passed, there is no date, fewer than one full month remains, or the balance is incomplete. Own and joint pots only. A goal that also links another member's private pot is omitted. Read-only. Westara does not move money. A name that would reveal a special category is replaced. The amounts stay. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  simulate_savings_goal: `Illustrative savings pace: the remaining gap divided by a monthly amount, with no interest and no return. Not a transfer and not advice. Pass a goal id from list_savings_goals, or pass targetAmount, currentAmount, and monthlyContribution. Read-only. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  search_transactions: `Search the same bookings as list_transactions by free text in the payee, category, or account name. Read-only. A query that would reveal a special category returns no rows unless this token's own-account consent is on. Masked rows are omitted and their amounts are not returned. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  spending_by_category: `Expense totals for a year or month, grouped by category, merchant, or month. Uses the bookings from list_transactions, except own-account transfers. Own-account transfers (Kontotransfer) are not counted in totals. Bookings hidden in the app are excluded. Read-only. Masked rows are omitted and their amounts are in no total. Merchant is the cleaned payee. This is not the budget plan. Accepts either year with optional month, or both from and to (YYYY-MM-DD, same calendar year). The two modes are mutually exclusive. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_upcoming_debits: `Upcoming contract debits and a typed notice-by date. Read-only. The debit is stepped from the cadence and linked bookings. A renewal date is not returned. Empty when contracts are not on the plan. Rejected contracts and rows that would reveal a special category are omitted. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  get_net_worth: `Net worth the captain can see: assets minus loans, in home currency, using the same total as the accounts ring. By type: cash, holdings, real estate, Sachwerte, other, and loans. Loans are signed. Partner-private accounts are omitted, so their amounts are in no total. No account names, no IBAN, and no provider names. Read-only. When Sachwerte are off, real estate and Sachwerte are not in the total. Net and slices form one scoped ring; they are not extra amounts to add to cash wallets, holdings or illiquid-asset lists. byType is a retained legacy alternative view. When balanceIncomplete is true or netPublishable is false, the numeric net is only a compatibility/partial figure. It is not a complete net worth and does not support a headline figure, a comparison, or an inferred missing amount. The scoped total is incomplete, and known slice contributions are partial only. A fallback is not the requested focus. The totals of get_cash_wallets, list_holdings and list_illiquid_assets do not reconstruct this total. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_accounts: `Accounts the captain can see: name, type, home-currency balance, and whether the account is own or joint. Read-only. No IBAN, no last four, and no provider or institution name. A name that would reveal a special category is replaced. The balance stays. Partner-private accounts are omitted. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
  list_household_members: `Household members the captain can see: given name and role. Read-only. Westara does not store ownership shares, so ownershipShare is null. Email addresses are not returned. A solo captain is one member.`,
  forecast_cashflow: `Cash-flow forecast for the coming months from the budget plan and typed contract debits. Read-only. A forecast, not advice, and not a promise. No interest. Rows that would reveal a special category are left out of the sums. A renewal date is not used. Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.`,
};

describe("MCP tool annotations", () => {
  it("annotates all 17 tools with the exact titles", () => {
    expect(MCP_TOOL_DESCRIPTORS).toHaveLength(17);
    const names = MCP_TOOL_DESCRIPTORS.map((tool) => tool.name);
    expect(new Set(names).size).toBe(17);
    expect(Object.keys(EXPECTED_TITLES).sort()).toEqual([...names].sort());
    const titles = MCP_TOOL_DESCRIPTORS.map((tool) => tool.title);
    expect(new Set(titles).size).toBe(17);
    for (const tool of MCP_TOOL_DESCRIPTORS) {
      expect(tool.title.length).toBeGreaterThan(0);
      expect(tool.title.length).toBeLessThanOrEqual(60);
      expect(tool.title).toBe(EXPECTED_TITLES[tool.name]);
      expect(tool.annotations.title).toBe(tool.title);
      expect(tool.annotations).toEqual({
        title: tool.title,
        ...READ_ONLY_ANNOTATIONS,
      });
    }
  });

  it("keeps title and annotations through a scope-filtered JSON round-trip", () => {
    const tools = mcpToolsForScopes([...MCP_SCOPES]);
    expect(tools).toHaveLength(17);
    const roundTrip = JSON.parse(JSON.stringify(tools)) as typeof tools;
    expect(roundTrip).toEqual(tools);
    for (const tool of roundTrip) {
      expect(tool.title).toBe(EXPECTED_TITLES[tool.name]);
      expect(tool.annotations).toEqual({
        title: tool.title,
        ...READ_ONLY_ANNOTATIONS,
      });
    }
  });

  it("states facts and keeps the shared money sentences", () => {
    expect(MCP_MONEY_CLOCK_TOOLS).toHaveLength(14);
    for (const tool of MCP_TOOL_DESCRIPTORS) {
      expect(tool.description).not.toMatch(BEHAVIOUR_SENTENCE);
      expect(tool.description).toBe(EXPECTED_DESCRIPTION[tool.name]);
    }
    for (const name of MCP_MONEY_CLOCK_TOOLS) {
      const tool = MCP_TOOL_DESCRIPTORS.find((entry) => entry.name === name);
      expect(tool?.description).toContain(MCP_MONEY_CLOCK_DESCRIPTION);
    }
    const netWorth = MCP_TOOL_DESCRIPTORS.find(
      (tool) => tool.name === "get_net_worth",
    );
    expect(netWorth?.description).toContain(MCP_NET_WORTH_RING_DESCRIPTION);
    for (const [sentence, names] of Object.entries(ART9_SENTENCES)) {
      for (const name of names) {
        const tool = MCP_TOOL_DESCRIPTORS.find((entry) => entry.name === name);
        expect(tool?.description, name).toContain(sentence);
      }
    }
  });
});

describe("MCP tool security schemes", () => {
  it("advertises oauth2 for every tool and keeps names and input schemas", () => {
    const names = [
      "get_budget_summary",
      "list_transactions",
      "list_budget_rules",
      "list_contracts",
      "get_cash_wallets",
      "list_holdings",
      "list_holding_lots",
      "list_illiquid_assets",
      "list_savings_goals",
      "simulate_savings_goal",
      "search_transactions",
      "spending_by_category",
      "list_upcoming_debits",
      "get_net_worth",
      "list_accounts",
      "list_household_members",
      "forecast_cashflow",
    ];
    expect(MCP_TOOL_DESCRIPTORS.map((tool) => tool.name)).toEqual(names);
    const schemas = MCP_TOOL_DESCRIPTORS.map((tool) => tool.inputSchema);
    expect(schemas.map((schema) => schema.type)).toEqual(
      names.map(() => "object"),
    );
    expect(JSON.stringify(schemas)).not.toContain("securitySchemes");
    expect(JSON.stringify(schemas)).not.toContain("oauth2");
    const shape: Record<string, { properties: string[]; required?: string[] }> =
      {
        get_budget_summary: {
          properties: ["year", "month"],
          required: ["year"],
        },
        list_transactions: {
          properties: ["from", "to", "category", "limit", "after"],
        },
        list_budget_rules: { properties: ["after"] },
        list_contracts: { properties: [] },
        get_cash_wallets: { properties: [] },
        list_holdings: { properties: [] },
        list_holding_lots: { properties: [] },
        list_illiquid_assets: { properties: [] },
        list_savings_goals: { properties: [] },
        simulate_savings_goal: {
          properties: [
            "goalId",
            "targetAmount",
            "currentAmount",
            "monthlyContribution",
          ],
        },
        search_transactions: {
          properties: ["query", "from", "to", "limit"],
          required: ["query"],
        },
        spending_by_category: {
          properties: ["year", "month", "from", "to", "group"],
          required: ["group"],
        },
        list_upcoming_debits: { properties: [] },
        get_net_worth: { properties: [] },
        list_accounts: { properties: [] },
        list_household_members: { properties: [] },
        forecast_cashflow: { properties: ["months"] },
      };
    for (const tool of MCP_TOOL_DESCRIPTORS) {
      expect(tool.securitySchemes).toEqual([
        { type: "oauth2", scopes: [MCP_TOOL_SCOPE[tool.name]] },
      ]);
      expect(tool._meta.securitySchemes).toEqual([
        { type: "oauth2", scopes: [MCP_TOOL_SCOPE[tool.name]] },
      ]);
      const expected = shape[tool.name];
      expect(expected).toBeTruthy();
      expect(Object.keys(tool.inputSchema.properties)).toEqual(
        expected?.properties,
      );
      expect(tool.inputSchema.required).toEqual(expected?.required);
    }
  });
});

describe("initialize serverInfo", () => {
  it("names Westara Software at the product version and nothing else", () => {
    const result = initializeResult();
    expect(Object.keys(result).sort()).toEqual([
      "capabilities",
      "protocolVersion",
      "serverInfo",
    ]);
    expect(result.serverInfo).toEqual({
      name: "westara",
      title: "Westara Software",
      version: WESTARA_PRODUCT_VERSION,
    });
    expect(result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(result.protocolVersion).toBe("2025-06-18");
  });

  it("matches the registry server card title and version", () => {
    const cardPath = path.resolve(
      __dirname,
      "../../../../../packaging/mcp-registry/server.json",
    );
    const card = JSON.parse(readFileSync(cardPath, "utf8")) as {
      title: string;
      version: string;
    };
    expect(card.title).toBe(MCP_SERVER_TITLE);
    expect(card.version).toBe(MCP_SERVER_VERSION);
    expect(initializeResult().serverInfo).toMatchObject({
      title: MCP_SERVER_TITLE,
      version: MCP_SERVER_VERSION,
    });
  });
});
