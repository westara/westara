import "server-only";

import { and, inArray } from "drizzle-orm";

import { ILLIQUID_ACCOUNT_TYPES } from "@/lib/captain/accounts/illiquid-shared";
import { revealRowsAccountBookFields } from "@/lib/captain/crypto/household-envelope";
import { mcpArt9ResponseNote } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpVisibleAccountClause,
} from "@/lib/captain/mcp/mcp-data-filters";
import {
  type McpIlliquidAssetSource,
  type McpIlliquidAssetsPage,
  mcpIlliquidPreferenceOffPage,
  projectMcpIlliquidAssets,
} from "@/lib/captain/mcp/mcp-illiquid-shared";
import { MCP_TOOL_ROW_CAP } from "@/lib/captain/mcp/mcp-shared";
import { getIlliquidEnabled } from "@/lib/captain/profile/user-settings";
import { accounts } from "@/lib/db/domain-schema";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";

type McpIlliquidCall = {
  userId: string;
  includeArt9: boolean;
  locale?: string | null;
};

function art9Note(context: McpIlliquidCall): string {
  return mcpArt9ResponseNote({
    unmaskOwn: context.includeArt9,
    locale: context.locale,
  });
}

function emptyPage(note: string): McpIlliquidAssetsPage {
  return {
    assets: [],
    note,
    preferenceNote: null,
    truncated: false,
    total: 0,
  };
}

/**
 * `list_illiquid_assets` — Sachwerte the app lists.
 *
 * When the captain has not turned Sachwerte on, the list is empty and
 * `preferenceNote` says so. No asset row is read in that case.
 *
 * Household scope is All, same as `list_holdings`, so a joint asset owned
 * by another member can appear. The projection then keeps own and joint
 * only. Partner-private assets, Fonds, and notes stay out.
 */
export async function mcpListIlliquidAssets(
  context: McpIlliquidCall,
): Promise<McpIlliquidAssetsPage> {
  const note = art9Note(context);
  const enabled = await getIlliquidEnabled(context.userId);
  if (!enabled) return mcpIlliquidPreferenceOffPage(note, context.locale);

  const scope = await resolveHouseholdLedgerScope(context.userId, {
    kind: "all",
  });
  if (scope.filterUserIds.length === 0) return emptyPage(note);

  const bookingScope: McpHouseholdBookingScope = {
    actorUserId: scope.actorUserId,
    householdId: scope.householdId,
    memberUserIds: scope.filterUserIds,
  };

  return withHouseholdLedgerDb(scope, async (db) => {
    const accountRows = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        householdId: accounts.householdId,
        name: accounts.name,
        attribution: accounts.attribution,
        accountType: accounts.accountType,
        illiquidMeta: accounts.illiquidMeta,
        nativeCurrency: accounts.nativeCurrency,
        isActive: accounts.isActive,
        statementBook: accounts.statementBook,
        yourValue: accounts.yourValue,
      })
      .from(accounts)
      .where(
        and(
          mcpVisibleAccountClause(bookingScope),
          inArray(accounts.accountType, [...ILLIQUID_ACCOUNT_TYPES]),
        ),
      );
    if (accountRows.length === 0) return emptyPage(note);

    const revealed = await revealRowsAccountBookFields(accountRows);
    const rawName = new Map(accountRows.map((row) => [row.id, row.name]));
    const sources: McpIlliquidAssetSource[] = revealed.map((row) => ({
      id: row.id,
      userId: row.userId,
      householdId: row.householdId,
      name: row.name ?? null,
      rawName: rawName.get(row.id) ?? null,
      attribution: row.attribution,
      accountType: row.accountType,
      illiquidMeta: row.illiquidMeta,
      nativeCurrency: row.nativeCurrency,
      isActive: row.isActive,
      statementBook: row.statementBook,
      yourValue: row.yourValue,
    }));
    const page = projectMcpIlliquidAssets({
      scope: bookingScope,
      assets: sources,
      unmaskOwn: context.includeArt9,
      limit: MCP_TOOL_ROW_CAP,
    });
    return { ...page, note, preferenceNote: null };
  });
}
