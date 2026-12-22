import "server-only";

import { z } from "zod";
import { mcpGetCashWallets } from "@/lib/captain/mcp/mcp-cash-wallets";
import { mcpListHoldingLots } from "@/lib/captain/mcp/mcp-holding-lots";
import { mcpListHoldings } from "@/lib/captain/mcp/mcp-holdings";
import { mcpListIlliquidAssets } from "@/lib/captain/mcp/mcp-illiquid";
import {
  buildWestaraMoneyMeta,
  captureMcpMoneyAsOf,
  MCP_MONEY_CLOCK_DESCRIPTION,
  MCP_NET_WORTH_RING_DESCRIPTION,
  mcpLatestBookingDate,
  moneyToolResult,
  moneyToolResultOmittingBusinessClock,
} from "@/lib/captain/mcp/mcp-money-shared";
import {
  type McpCallToolResult,
  type McpToolDescriptor,
  toolErrorText,
  toolResultText,
} from "@/lib/captain/mcp/mcp-protocol";
import {
  type McpToolContext,
  mcpGetBudgetSummary,
  mcpListBudgetRules,
  mcpListContracts,
  mcpListTransactions,
} from "@/lib/captain/mcp/mcp-read-tools";
import {
  mcpForecastCashflow,
  mcpListHouseholdMembers,
  mcpListUpcomingDebits,
  mcpSimulateSavingsGoal,
  mcpSpendingByCategory,
} from "@/lib/captain/mcp/mcp-roadmap-tools";
import { mcpListSavingsGoals } from "@/lib/captain/mcp/mcp-savings-goals";
import {
  MCP_TOOL_SCOPE,
  type McpScope,
  mcpScopeForTool,
} from "@/lib/captain/mcp/mcp-shared";
import { parseMcpSpendingInput } from "@/lib/captain/mcp/mcp-spending-period-shared";
import {
  mcpGetNetWorth,
  mcpListAccounts,
} from "@/lib/captain/mcp/mcp-wealth-overview";

/**
 * The tool catalog. Each tool declares the scope it needs, so a token that
 * lacks the scope never sees the tool and never gets a partial answer.
 */

const budgetSummaryInput = z.object({
  year: z.number().int().min(1990).max(2100),
  month: z.number().int().min(1).max(12).nullish(),
});

const listTransactionsInput = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  category: z.string().min(1).max(120).nullish(),
  limit: z.number().int().min(1).max(200).nullish(),
  after: z.string().min(1).max(2048).nullish(),
});

const listBudgetRulesInput = z.object({
  after: z.string().min(1).max(2048).nullish(),
});

const emptyInput = z.object({});

const searchInput = z.object({
  query: z.string().trim().min(2).max(80),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  limit: z.number().int().min(1).max(200).nullish(),
});

const spendingInput = z
  .object({
    year: z.number().int().min(1990).max(2100).optional(),
    month: z.number().int().min(1).max(12).nullish(),
    from: z.string().optional(),
    to: z.string().optional(),
    group: z.enum(["category", "merchant", "month"]),
  })
  .passthrough();

const forecastInput = z.object({
  months: z.number().int().min(1).max(12).nullish(),
});

const simulateInput = z.object({
  goalId: z.string().uuid().nullish(),
  targetAmount: z.number().positive().max(1_000_000_000).nullish(),
  currentAmount: z.number().min(0).max(1_000_000_000).nullish(),
  monthlyContribution: z.number().min(0).max(1_000_000_000).nullish(),
});

type McpToolBase = Omit<
  McpToolDescriptor,
  "title" | "annotations" | "securitySchemes" | "_meta"
>;

const BASE_DESCRIPTORS: readonly McpToolBase[] = [
  {
    name: "get_budget_summary",
    description: `Budget summary for a period: planned, actual and variance per category, plus the totals. Own-account transfers (Kontotransfer) are not counted in totals. Bookings hidden in the app are excluded. Read-only. Bookings that may reveal special categories follow the note on each response. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: {
      type: "object",
      properties: {
        year: {
          type: "integer",
          minimum: 1990,
          maximum: 2100,
          description: "Calendar year, for example 2026.",
        },
        month: {
          type: ["integer", "null"],
          minimum: 1,
          maximum: 12,
          description: "Month 1-12. Omit for the whole year.",
        },
      },
      required: ["year"],
    },
  },
  {
    name: "list_transactions",
    description: `List actual spending and income in a date window: date, payee, amount, category, account name and the account's last four digits. Read-only. Payee is the counterparty name, or Unknown, at most 80 characters. Bookings that may reveal special categories follow the note on each response. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: {
      type: "object",
      properties: {
        from: {
          type: ["string", "null"],
          description: "Start date as YYYY-MM-DD.",
        },
        to: {
          type: ["string", "null"],
          description: "End date as YYYY-MM-DD.",
        },
        category: {
          type: ["string", "null"],
          description: "Exact category name to filter by.",
        },
        limit: {
          type: ["integer", "null"],
          minimum: 1,
          maximum: 200,
          description: "Maximum rows to return. Default 50.",
        },
        after: {
          type: ["string", "null"],
          description:
            "Opaque cursor from a prior nextAfter. Omit for the first page. Order is newest booking first; next page has no duplicates.",
        },
      },
    },
  },
  {
    name: "list_budget_rules",
    description:
      "List the captain's categorization rules: the payee pattern, the category it assigns, and any amount bounds. Read-only. Bookings that may reveal special categories follow the note on each response. Pass after from a prior nextAfter to continue; page size 200; order by id; next page has no duplicates.",
    inputSchema: {
      type: "object",
      properties: {
        after: {
          type: ["string", "null"],
          description:
            "Opaque cursor from a prior nextAfter. Omit for the first page.",
        },
      },
    },
  },
  {
    name: "list_contracts",
    description:
      "List recurring obligations (contracts): name, cadence, last amount, currency, status, the next debit when no renewal is stored, and notice-by when the captain typed one. Read-only. Rejected contracts are omitted. Bookings that may reveal special categories follow the note on each response.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_cash_wallets",
    description: `List Portemonnaie / cash wallet balances the captain can see: own and joint wallets, with currency, ownership (own or joint) and last activity. Read-only. Bank account balances are not cash wallets. Notes and receipts are not included. Bookings that may reveal special categories follow the note on each response. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_holdings",
    description: `List Finanzwerte positions the captain can see: symbol, name, quantity, and value in home currency. Source is manual, read key, or depot. Own and joint only. Read-only. No trading and no broker write. Statement books (Fonds), illiquid assets, notes, and receipts are not included. Illiquid assets are on list_illiquid_assets. A name that would reveal a special category is replaced. The quantity and value stay. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_holding_lots",
    description: `List open purchase lots for Finanzwerte positions the captain can see, with cost basis and unrealised gain per position. Each lot has buy date, quantity, buy price, fees and currency. Position figures match Unrealisiert in the app (cost basis, current value, unrealised gain in home currency and percent). Own and joint only. Same scope as list_holdings. Read-only. No trading and no broker write. Statement books (Fonds), illiquid assets, notes, and receipts are not included. A name that would reveal a special category is replaced. The quantities and amounts stay. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_illiquid_assets",
    description: `List Sachwerte the captain can see: name, category, value, currency and ownership (own or joint). Category is the kind the app shows: home (real estate), land, vehicle, valuable (precious metal), or misc (other). Value is the amount on the Sachwerte list, in the asset currency, or null when none is entered. Own and joint only. Read-only. Returned only when Sachwerte are turned on in the app; otherwise the list is empty and preferenceNote says so. Partner-private assets, statement books (Fonds), notes, and receipts are not included. A name or category that would reveal a special category is replaced. The value stays. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_savings_goals",
    description: `List savings goals the captain can see: name, target amount, current amount, currency, target date, and monthly contribution. Current amount is the sum of linked savings-pot balances in home currency, the same sum the app shows. Monthly contribution is the remaining gap divided by the whole months left, rounded up to the next whole unit. It is not a recorded transfer, not an auto-invest plan, and not advice. It is null when the goal is reached, the date has passed, there is no date, fewer than one full month remains, or the balance is incomplete. Own and joint pots only. A goal that also links another member's private pot is omitted. Read-only. Westara does not move money. A name that would reveal a special category is replaced. The amounts stay. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "simulate_savings_goal",
    description: `Illustrative savings pace: the remaining gap divided by a monthly amount, with no interest and no return. Not a transfer and not advice. Pass a goal id from list_savings_goals, or pass targetAmount, currentAmount, and monthlyContribution. Read-only. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: {
      type: "object",
      properties: {
        goalId: { type: "string" },
        targetAmount: { type: "number" },
        currentAmount: { type: "number" },
        monthlyContribution: { type: "number" },
      },
    },
  },
  {
    name: "search_transactions",
    description: `Search the same bookings as list_transactions by free text in the payee, category, or account name. Read-only. A query that would reveal a special category returns no rows unless this token's own-account consent is on. Masked rows are omitted and their amounts are not returned. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
        limit: { type: "number" },
      },
      required: ["query"],
    },
  },
  {
    name: "spending_by_category",
    description: `Expense totals for a year or month, grouped by category, merchant, or month. Uses the bookings from list_transactions, except own-account transfers. Own-account transfers (Kontotransfer) are not counted in totals. Bookings hidden in the app are excluded. Read-only. Masked rows are omitted and their amounts are in no total. Merchant is the cleaned payee. This is not the budget plan. Accepts either year with optional month, or both from and to (YYYY-MM-DD, same calendar year). The two modes are mutually exclusive. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: {
      type: "object",
      properties: {
        year: {
          type: "number",
          description:
            "Calendar year for legacy year/month mode. Omit when using from/to.",
        },
        month: {
          type: "number",
          description:
            "Month 1-12 for legacy mode. Omit for the whole year or when using from/to.",
        },
        from: {
          type: "string",
          description:
            "Inclusive start date YYYY-MM-DD for range mode. Requires to; omit year/month.",
        },
        to: {
          type: "string",
          description:
            "Inclusive end date YYYY-MM-DD for range mode. Requires from; same calendar year.",
        },
        group: { type: "string", enum: ["category", "merchant", "month"] },
      },
      required: ["group"],
    },
  },
  {
    name: "list_upcoming_debits",
    description: `Upcoming contract debits and a typed notice-by date. Read-only. The debit is stepped from the cadence and linked bookings. A renewal date is not returned. Empty when contracts are not on the plan. Rejected contracts and rows that would reveal a special category are omitted. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_net_worth",
    description: `Net worth the captain can see: assets minus loans, in home currency, using the same total as the accounts ring. By type: cash, holdings, real estate, Sachwerte, other, and loans. Loans are signed. Partner-private accounts are omitted, so their amounts are in no total. No account names, no IBAN, and no provider names. Read-only. When Sachwerte are off, real estate and Sachwerte are not in the total. ${MCP_NET_WORTH_RING_DESCRIPTION} ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_accounts",
    description: `Accounts the captain can see: name, type, home-currency balance, and whether the account is own or joint. Read-only. No IBAN, no last four, and no provider or institution name. A name that would reveal a special category is replaced. The balance stays. Partner-private accounts are omitted. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_household_members",
    description:
      "Household members the captain can see: given name and role. Read-only. Westara does not store ownership shares, so ownershipShare is null. Email addresses are not returned. A solo captain is one member.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "forecast_cashflow",
    description: `Cash-flow forecast for the coming months from the budget plan and typed contract debits. Read-only. A forecast, not advice, and not a promise. No interest. Rows that would reveal a special category are left out of the sums. A renewal date is not used. ${MCP_MONEY_CLOCK_DESCRIPTION}`,
    inputSchema: {
      type: "object",
      properties: { months: { type: "number" } },
    },
  },
];

/** Sentence-case titles. Missing key throws when the catalog is built. */
export const MCP_TOOL_TITLES: Record<string, string> = {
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

function annotateMcpTool(base: McpToolBase): McpToolDescriptor {
  const title = MCP_TOOL_TITLES[base.name];
  if (!title) {
    throw new Error(`Missing MCP tool title for ${base.name}`);
  }
  const scope = MCP_TOOL_SCOPE[base.name];
  if (!scope) {
    throw new Error(`Missing MCP tool scope for ${base.name}`);
  }
  const securitySchemes = [{ type: "oauth2" as const, scopes: [scope] }];
  return {
    ...base,
    title,
    annotations: {
      title,
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    securitySchemes,
    _meta: { securitySchemes },
  };
}

export const MCP_TOOL_DESCRIPTORS: readonly McpToolDescriptor[] =
  BASE_DESCRIPTORS.map(annotateMcpTool);

const INPUT_SCHEMAS: Record<string, z.ZodTypeAny> = {
  get_budget_summary: budgetSummaryInput,
  list_transactions: listTransactionsInput,
  list_budget_rules: listBudgetRulesInput,
  list_contracts: emptyInput,
  get_cash_wallets: emptyInput,
  list_holdings: emptyInput,
  list_holding_lots: emptyInput,
  list_illiquid_assets: emptyInput,
  list_savings_goals: emptyInput,
  simulate_savings_goal: simulateInput,
  search_transactions: searchInput,
  spending_by_category: spendingInput,
  list_upcoming_debits: emptyInput,
  get_net_worth: emptyInput,
  list_accounts: emptyInput,
  list_household_members: emptyInput,
  forecast_cashflow: forecastInput,
};

/** Tools the token may call, given its granted scopes. */
export function mcpToolsForScopes(
  scopes: readonly McpScope[],
): McpToolDescriptor[] {
  const granted = new Set(scopes);
  return MCP_TOOL_DESCRIPTORS.filter((tool) => {
    const scope = mcpScopeForTool(tool.name);
    return scope != null && granted.has(scope);
  });
}

/** True when the token carries the scope a tool needs. */
export function mcpTokenAllowsTool(
  scopes: readonly McpScope[],
  tool: string,
): boolean {
  const scope = mcpScopeForTool(tool);
  if (!scope) return false;
  return scopes.includes(scope);
}

export type McpToolOutcome = {
  result: McpCallToolResult;
  /** Rows returned, for the audit log. */
  rowCount: number;
};

/**
 * Run a tool. The scope check happens before dispatch so an unscoped tool
 * never touches the database.
 */
export async function runMcpTool(
  tool: string,
  rawInput: unknown,
  context: McpToolContext,
  scopes: readonly McpScope[],
): Promise<McpToolOutcome> {
  if (!mcpTokenAllowsTool(scopes, tool)) {
    return {
      result: toolErrorText(
        "This connection is not allowed to use that tool. The captain can grant the missing permission in Settings.",
      ),
      rowCount: 0,
    };
  }

  const schema = INPUT_SCHEMAS[tool];
  if (!schema) {
    return { result: toolErrorText(`Unknown tool: ${tool}`), rowCount: 0 };
  }

  // Spending uses a custom union parser (legacy year/month XOR from/to).
  if (tool === "spending_by_category") {
    const spend = parseMcpSpendingInput(rawInput ?? {});
    if (!spend.ok) {
      return { result: toolErrorText(spend.error), rowCount: 0 };
    }
    const asOf = captureMcpMoneyAsOf();
    const page = await mcpSpendingByCategory(context, spend.value);
    return {
      result: moneyToolResultOmittingBusinessClock(page, asOf),
      rowCount: page.buckets.length,
    };
  }

  const parsed = schema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return {
      result: toolErrorText(
        `Invalid arguments for ${tool}: ${parsed.error.issues
          .map((issue) => `${issue.path.join(".") || "input"} ${issue.message}`)
          .join("; ")}`,
      ),
      rowCount: 0,
    };
  }

  const asOf = captureMcpMoneyAsOf();

  switch (tool) {
    case "get_budget_summary": {
      const input = parsed.data as z.infer<typeof budgetSummaryInput>;
      const summary = await mcpGetBudgetSummary(context, {
        year: input.year,
        month: input.month ?? null,
      });
      return {
        result: moneyToolResultOmittingBusinessClock(summary, asOf),
        rowCount: summary.byCategory.length,
      };
    }
    case "list_transactions": {
      const input = parsed.data as z.infer<typeof listTransactionsInput>;
      try {
        const page = await mcpListTransactions(context, {
          from: input.from ?? null,
          to: input.to ?? null,
          category: input.category ?? null,
          limit: input.limit ?? null,
          after: input.after ?? null,
        });
        return {
          result: moneyToolResult(
            page,
            buildWestaraMoneyMeta({
              asOf: asOf,
              latestBookingDate: mcpLatestBookingDate(
                page.rows.map((row: { date?: string | null }) => row.date),
              ),
            }),
          ),
          rowCount: page.rows.length,
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Invalid after cursor";
        return { result: toolErrorText(message), rowCount: 0 };
      }
    }
    case "list_budget_rules": {
      const input = parsed.data as z.infer<typeof listBudgetRulesInput>;
      try {
        const rules = await mcpListBudgetRules(context, {
          after: input.after ?? null,
        });
        return {
          result: toolResultText(JSON.stringify(rules, null, 2)),
          rowCount: rules.rules.length,
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Invalid after cursor";
        return { result: toolErrorText(message), rowCount: 0 };
      }
    }
    case "list_contracts": {
      const contracts = await mcpListContracts(context);
      return {
        result: toolResultText(JSON.stringify(contracts, null, 2)),
        rowCount: contracts.contracts.length,
      };
    }
    case "get_cash_wallets": {
      const wallets = await mcpGetCashWallets(context);
      return {
        result: moneyToolResult(
          wallets,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: wallets.wallets.length,
      };
    }
    case "list_holdings": {
      const holdings = await mcpListHoldings(context);
      return {
        result: moneyToolResult(
          holdings,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: holdings.holdings.length,
      };
    }
    case "list_holding_lots": {
      const lots = await mcpListHoldingLots(context);
      return {
        result: moneyToolResult(
          lots,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: lots.positions.length,
      };
    }
    case "list_illiquid_assets": {
      const illiquid = await mcpListIlliquidAssets(context);
      return {
        result: moneyToolResult(
          illiquid,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: illiquid.assets.length,
      };
    }
    case "list_savings_goals": {
      const savingsGoals = await mcpListSavingsGoals(context);
      return {
        result: moneyToolResult(
          savingsGoals,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: savingsGoals.goals.length,
      };
    }
    case "simulate_savings_goal": {
      const input = parsed.data as z.infer<typeof simulateInput>;
      const simulation = await mcpSimulateSavingsGoal(context, input);
      return {
        result: moneyToolResult(
          simulation,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: simulation.simulation ? 1 : 0,
      };
    }
    case "search_transactions": {
      const input = parsed.data as z.infer<typeof searchInput>;
      const page = await mcpListTransactions(context, {
        query: input.query,
        from: input.from ?? null,
        to: input.to ?? null,
        limit: input.limit ?? null,
      });
      return {
        result: moneyToolResult(
          page,
          buildWestaraMoneyMeta({
            asOf: asOf,
            latestBookingDate: mcpLatestBookingDate(
              page.rows.map((row: { date?: string | null }) => row.date),
            ),
          }),
        ),
        rowCount: page.rows.length,
      };
    }
    case "spending_by_category": {
      // Handled above via parseMcpSpendingInput before schema.safeParse.
      return { result: toolErrorText("unreachable"), rowCount: 0 };
    }
    case "list_upcoming_debits": {
      const debits = await mcpListUpcomingDebits(context);
      return {
        result: moneyToolResult(
          debits,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: debits.debits.length,
      };
    }
    case "get_net_worth": {
      const netWorth = await mcpGetNetWorth(context);
      return {
        result: moneyToolResult(
          netWorth,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: netWorth.byType.length,
      };
    }
    case "list_accounts": {
      const listed = await mcpListAccounts(context);
      return {
        result: moneyToolResult(
          listed,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: listed.accounts.length,
      };
    }
    case "list_household_members": {
      const members = await mcpListHouseholdMembers(context);
      return {
        result: toolResultText(JSON.stringify(members, null, 2)),
        rowCount: members.members.length,
      };
    }
    case "forecast_cashflow": {
      const input = parsed.data as z.infer<typeof forecastInput>;
      const forecast = await mcpForecastCashflow(context, {
        months: input.months ?? 3,
      });
      return {
        result: moneyToolResult(
          forecast,
          buildWestaraMoneyMeta({ asOf: asOf, latestBookingDate: null }),
        ),
        rowCount: forecast.months.length,
      };
    }
    default:
      return { result: toolErrorText(`Unknown tool: ${tool}`), rowCount: 0 };
  }
}

/** Scope → tools map, used by the consent screen and the metadata documents. */
export const MCP_SCOPE_TOOL_MAP = MCP_TOOL_SCOPE;
