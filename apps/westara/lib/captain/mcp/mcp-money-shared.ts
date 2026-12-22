/**
 * MCP A money-clock helpers (Card A addendum).
 *
 * Clocks live only at tools/call `result._meta.westaraMoney`. They are not
 * business-payload fields and must not appear on errors or on the three
 * unaffected tools (list_budget_rules, list_contracts, list_household_members).
 */

import type { McpCallToolResult } from "@/lib/captain/mcp/mcp-protocol";

export const MCP_MONEY_DATE_TIMEZONE = "Europe/Berlin" as const;

/** Shared asOf / snapshot wording on the fourteen money tools. One copy. */
export const MCP_MONEY_CLOCK_DESCRIPTION =
  "Money read metadata is in result._meta.westaraMoney. asOf is this call's UTC read-start time, not a data-snapshot identifier. Results with different asOf values are not additive. Equal asOf values alone do not prove a shared snapshot, so separate tool results do not add up to a net worth; get_net_worth returns that total. latestBookingDate is only a privacy-safe booking date for this response, or null; it is not an import or quote freshness indicator.";

/** Extra get_net_worth description for the scoped ring / incomplete net. */
export const MCP_NET_WORTH_RING_DESCRIPTION =
  "Net and slices form one scoped ring; they are not extra amounts to add to cash wallets, holdings or illiquid-asset lists. byType is a retained legacy alternative view. When balanceIncomplete is true or netPublishable is false, the numeric net is only a compatibility/partial figure. It is not a complete net worth and does not support a headline figure, a comparison, or an inferred missing amount. The scoped total is incomplete, and known slice contributions are partial only. A fallback is not the requested focus. The totals of get_cash_wallets, list_holdings and list_illiquid_assets do not reconstruct this total.";

export const MCP_MONEY_CLOCK_TOOLS = [
  "get_net_worth",
  "get_cash_wallets",
  "get_budget_summary",
  "list_accounts",
  "list_holdings",
  "list_holding_lots",
  "list_illiquid_assets",
  "list_transactions",
  "search_transactions",
  "spending_by_category",
  "forecast_cashflow",
  "list_upcoming_debits",
  "list_savings_goals",
  "simulate_savings_goal",
] as const;

export type McpMoneyClockTool = (typeof MCP_MONEY_CLOCK_TOOLS)[number];

export const MCP_UNAFFECTED_A_TOOLS = [
  "list_budget_rules",
  "list_contracts",
  "list_household_members",
] as const;

export type WestaraMoneyMeta = {
  asOf: string;
  latestBookingDate: string | null;
  dateTimezone: typeof MCP_MONEY_DATE_TIMEZONE;
};

const AS_OF_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Capture once per tools/call, before the first domain read. */
export function captureMcpMoneyAsOf(now: Date = new Date()): string {
  const iso = now.toISOString();
  // Ensure millisecond precision even if the runtime omits them.
  if (AS_OF_RE.test(iso)) return iso;
  const trimmed = iso.replace(/\.\d+Z$/, "").replace(/Z$/, "");
  const ms = String(now.getUTCMilliseconds()).padStart(3, "0");
  return `${trimmed}.${ms}Z`;
}

export function isMcpMoneyClockTool(name: string): name is McpMoneyClockTool {
  return (MCP_MONEY_CLOCK_TOOLS as readonly string[]).includes(name);
}

/**
 * Latest YYYY-MM-DD among already-disclosed booking dates, or null.
 * Invalid / empty values are ignored; an unresolvable set stays null.
 */
export function mcpLatestBookingDate(
  dates: readonly (string | null | undefined)[],
): string | null {
  let latest: string | null = null;
  for (const raw of dates) {
    if (typeof raw !== "string") continue;
    const day = raw.trim();
    if (!DATE_RE.test(day)) return null;
    if (latest == null || day > latest) latest = day;
  }
  return latest;
}

/** Calendar date of an instant in Europe/Berlin. */
export function mcpBerlinCalendarDate(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MCP_MONEY_DATE_TIMEZONE,
  }).format(instant);
}

export function buildWestaraMoneyMeta(input: {
  asOf: string;
  latestBookingDate: string | null;
}): WestaraMoneyMeta {
  return {
    asOf: input.asOf,
    latestBookingDate: input.latestBookingDate,
    dateTimezone: MCP_MONEY_DATE_TIMEZONE,
  };
}

/** Attach the money-clock namespace; preserve any existing `_meta` members. */
export function withMcpMoneyClock(
  result: McpCallToolResult,
  money: WestaraMoneyMeta,
): McpCallToolResult {
  if (result.isError) return result;
  const prior =
    result._meta && typeof result._meta === "object" ? result._meta : {};
  return {
    ...result,
    _meta: {
      ...prior,
      westaraMoney: money,
    },
  };
}

export function moneyToolResult(
  payload: unknown,
  money: WestaraMoneyMeta,
): McpCallToolResult {
  return withMcpMoneyClock(
    {
      content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    },
    money,
  );
}

/**
 * Stamp `_meta.westaraMoney` and omit any business-payload `latestBookingDate`
 * (addendum §1.1 — clocks only at result._meta.westaraMoney).
 */
export function moneyToolResultOmittingBusinessClock<
  T extends { latestBookingDate?: string | null },
>(payload: T, asOf: string): McpCallToolResult {
  const { latestBookingDate = null, ...business } = payload;
  return moneyToolResult(
    business,
    buildWestaraMoneyMeta({ asOf, latestBookingDate }),
  );
}
