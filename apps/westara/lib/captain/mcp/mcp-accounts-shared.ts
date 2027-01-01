import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
/**
 * Public `list_accounts`.
 *
 * Own and joint accounts, with the home-currency balance the Konten list
 * shows. No IBAN, no last four, no institution, and no provider name.
 * A name that would reveal a special category is replaced. The balance stays.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  mcpTextHitsArt9,
  roundMcpAmount,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpHouseholdAccountVisible,
} from "@/lib/captain/mcp/mcp-data-filters";
import { normalizeAccountAttribution } from "@/lib/household/attribution-shared";

export const MCP_ACCOUNT_MASKED_NAME = "Account";

const NAME_MAX = 80;

export type McpAccountSource = {
  id: string;
  userId: string;
  householdId: string | null;
  name: string | null;
  attribution: string;
  accountType: string;
  /**
   * Amount the Konten cell shows. Null when that cell is an em dash
   * or a missing-rate label, never a coerced zero.
   */
  balance: number | null;
  /** Home currency, or the Sachwert's own currency. */
  currency: string;
  isActive: boolean;
};

export type McpAccountPublic = {
  id: string;
  name: string;
  accountType: string;
  balance: number | null;
  currency: string;
  ownership: "own" | "joint";
  isActive: boolean;
};

function publicName(input: {
  name: string | null;
  userId: string;
  actorUserId: string;
  attribution: string;
  unmaskOwn: boolean;
}): string {
  const cleaned = redactIbanLikeTokens(input.name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  if (!cleaned) return MCP_ACCOUNT_MASKED_NAME;
  if (!mcpTextHitsArt9(cleaned)) return cleaned;
  const attribution = normalizeAccountAttribution(input.attribution);
  const own =
    input.userId === input.actorUserId &&
    (attribution === "mine" || attribution === "unassigned");
  if (input.unmaskOwn && own) return cleaned;
  return MCP_ACCOUNT_MASKED_NAME;
}

/**
 * Visible accounts. Own-book partner rows are shown. The cap counts shown
 * accounts. A masked name does not drop the balance.
 */
export function projectMcpAccounts(input: {
  scope: McpHouseholdBookingScope;
  accounts: readonly McpAccountSource[];
  currency: string;
  unmaskOwn: boolean;
  limit: number;
  /** When false (Free / self-host / module off), illiquid rows are omitted. */
  illiquidEnabled?: boolean;
}): { accounts: McpAccountPublic[]; truncated: boolean; total: number } {
  const currency = /^[A-Z]{3}$/.test(input.currency.trim().toUpperCase())
    ? input.currency.trim().toUpperCase()
    : "EUR";
  const shown: McpAccountPublic[] = [];
  for (const row of input.accounts) {
    if (
      input.illiquidEnabled === false &&
      isIlliquidAccountType(row.accountType)
    ) {
      continue;
    }
    if (
      !mcpHouseholdAccountVisible(
        {
          id: row.id,
          userId: row.userId,
          householdId: row.householdId,
          attribution: row.attribution,
        },
        input.scope,
      )
    ) {
      continue;
    }
    const attribution = normalizeAccountAttribution(row.attribution);
    shown.push({
      id: row.id,
      name: publicName({
        name: row.name,
        userId: row.userId,
        actorUserId: input.scope.actorUserId,
        attribution: row.attribution,
        unmaskOwn: input.unmaskOwn,
      }),
      accountType: row.accountType,
      balance:
        row.balance == null || !Number.isFinite(row.balance)
          ? null
          : roundMcpAmount(row.balance),
      currency: /^[A-Z]{3}$/.test(row.currency.trim().toUpperCase())
        ? row.currency.trim().toUpperCase()
        : currency,
      ownership: attribution === "joint" ? "joint" : "own",
      isActive: row.isActive,
    });
  }
  shown.sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
  const total = shown.length;
  const limit = Math.max(0, input.limit);
  if (total <= limit) return { accounts: shown, truncated: false, total };
  return { accounts: shown.slice(0, limit), truncated: true, total };
}
