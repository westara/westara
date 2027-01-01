import "server-only";

import { inArray } from "drizzle-orm";

import { getAccountsSettings } from "@/lib/captain/accounts/accounts-settings-query";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  illiquidListDisplayValue,
  isIlliquidAccountType,
  isLoanEligibleOther,
} from "@/lib/captain/accounts/illiquid-shared";
import { loadKontenRingMarketBook } from "@/lib/captain/bridge";
import { bridgeNetWorthScopeForFocus } from "@/lib/captain/bridge/family-wealth-shared";
import {
  latestStatementByAccountId,
  overlayAccountStatementClosings,
} from "@/lib/captain/budget/budget-statement-shared";
import {
  getLatestAccountStatements,
  getLatestClosingByAccountIds,
} from "@/lib/captain/budget/budget-statements";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { amountInBaseCurrency } from "@/lib/captain/fx/fx-shared";
import {
  type McpAccountPublic,
  projectMcpAccounts,
} from "@/lib/captain/mcp/mcp-accounts-shared";
import { mcpArt9ResponseNote } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpHouseholdAccountVisible,
} from "@/lib/captain/mcp/mcp-data-filters";
import { mcpIlliquidCategory } from "@/lib/captain/mcp/mcp-illiquid-shared";
import {
  type McpNetWorthPage,
  type McpNetWorthRow,
  mcpVisibleMarketBook,
  projectMcpNetWorth,
} from "@/lib/captain/mcp/mcp-net-worth-shared";
import { MCP_TOOL_ROW_CAP } from "@/lib/captain/mcp/mcp-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { getIlliquidEnabled } from "@/lib/captain/profile/user-settings";
import { accounts } from "@/lib/db/domain-schema";
import {
  type HouseholdLedgerScope,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";

type McpWealthCall = {
  userId: string;
  includeArt9: boolean;
  locale?: string | null;
};

const ALL_MEMBERS = { kind: "all" } as const;

function homeCurrency(value: string | null | undefined): string {
  const code = value?.trim().toUpperCase() || "EUR";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

function visibleAccount(
  row: AccountSettingsRow,
  scope: McpHouseholdBookingScope,
  householdId: string | null,
): boolean {
  if (!row.userId) return false;
  return mcpHouseholdAccountVisible(
    {
      id: row.id,
      userId: row.userId,
      householdId,
      attribution: row.attribution,
    },
    scope,
  );
}

async function householdIdByAccount(
  scope: HouseholdLedgerScope,
  ids: readonly string[],
): Promise<Map<string, string | null>> {
  if (ids.length === 0 || scope.filterUserIds.length === 0) return new Map();
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({
        id: accounts.id,
        householdId: accounts.householdId,
      })
      .from(accounts)
      .where(inArray(accounts.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row.householdId]));
  });
}

async function loadVisibleAccounts(userId: string) {
  const [ledger, profile, accountRows, illiquidOn] = await Promise.all([
    resolveHouseholdLedgerScope(userId, ALL_MEMBERS),
    getCaptainProfile(userId),
    getAccountsSettings(userId, ALL_MEMBERS),
    getIlliquidEnabled(userId),
  ]);
  const bookingScope: McpHouseholdBookingScope = {
    actorUserId: ledger.actorUserId,
    householdId: ledger.householdId,
    memberUserIds: ledger.filterUserIds,
  };
  const householdById = await householdIdByAccount(
    ledger,
    accountRows.map((row) => row.id),
  );
  return {
    scope: bookingScope,
    profile,
    currency: homeCurrency(profile.baseCurrency),
    householdById,
    accounts: accountRows.filter((row) =>
      visibleAccount(row, bookingScope, householdById.get(row.id) ?? null),
    ),
    illiquidOn,
  };
}

/**
 * Closing map the Konten ring reads, limited to the accounts already kept.
 * A missing loan or a missing rate stays out rather than becoming zero.
 */
async function loadRingClosings(
  userId: string,
  rows: readonly AccountSettingsRow[],
  baseCurrency: string,
): Promise<Record<string, number | null>> {
  const visible = new Set(rows.map((row) => row.id));
  const loanIds = [
    ...rows
      .filter((row) =>
        isLoanEligibleOther({
          accountType: row.accountType,
          remoteKind: row.aisRemoteKind,
        }),
      )
      .map((row) => row.id),
    ...rows
      .map((row) =>
        isIlliquidAccountType(row.accountType) ? row.linkedLoanAccountId : null,
      )
      .filter((id): id is string => Boolean(id)),
  ];
  const currencies = new Set<string>([baseCurrency]);
  for (const row of rows) currencies.add(row.nativeCurrency);
  const [statements, loanClosingsNative, rates] = await Promise.all([
    getLatestAccountStatements(userId, 30, ALL_MEMBERS).catch(() => []),
    loanIds.length > 0
      ? getLatestClosingByAccountIds(userId, loanIds, ALL_MEMBERS).catch(
          (): Record<string, number | null> => ({}),
        )
      : Promise.resolve<Record<string, number | null>>({}),
    getFxRatesToBase([...currencies], baseCurrency),
  ]);
  const loanById = new Map(rows.map((row) => [row.id, row]));
  const loanClosings: Record<string, number | null> = {};
  for (const [id, closing] of Object.entries(loanClosingsNative)) {
    if (!visible.has(id)) continue;
    const loan = loanById.get(id);
    loanClosings[id] = amountInBaseCurrency(
      closing,
      loan?.nativeCurrency ?? baseCurrency,
      baseCurrency,
      rates,
    );
  }
  const byAccount = overlayAccountStatementClosings(
    latestStatementByAccountId(statements),
    loanClosings,
  );
  const out: Record<string, number | null> = {};
  for (const [id, statement] of byAccount) {
    if (!visible.has(id)) continue;
    out[id] = statement.closingBalance;
  }
  return out;
}

function ringRow(row: AccountSettingsRow): McpNetWorthRow | null {
  if (!row.userId) return null;
  return {
    id: row.id,
    accountType: row.accountType,
    totalValue: row.totalValue,
    isActive: row.isActive,
    includeInTotal: row.includeInTotal,
    yourValue: row.yourValue,
    yourValueBase: row.yourValueBase,
    nativeCurrency: row.nativeCurrency,
    linkedLoanAccountId: row.linkedLoanAccountId,
    remainingPrincipal: row.remainingPrincipal,
    remainingPrincipalBase: row.remainingPrincipalBase,
    loanClosingBase: row.loanClosingBase,
    loanBalanceKnown: row.loanBalanceKnown,
    receivableFxMissing: row.receivableFxMissing,
    aisRemoteKind: row.aisRemoteKind,
    isPortemonnaie: row.isPortemonnaie === true,
    statementBook: row.statementBook === true,
    illiquidCategory: mcpIlliquidCategory({
      accountType: row.accountType,
      illiquidMeta: row.illiquidMeta,
    }),
  };
}

/**
 * Balance the Konten cell shows.
 * A Sachwert keeps its own currency. An unknown loan is null, not zero, and
 * so is a bank account that has bookings but no balance.
 */
function listedBalance(
  row: AccountSettingsRow,
  home: string,
): { balance: number | null; currency: string } {
  if (isIlliquidAccountType(row.accountType)) {
    return {
      balance: illiquidListDisplayValue({ yourValue: row.yourValue }),
      currency: homeCurrency(row.nativeCurrency || home),
    };
  }
  if (row.loanBalanceKnown === false || row.balanceMissing) {
    return { balance: null, currency: home };
  }
  const value = Number(row.totalValue);
  return {
    balance: Number.isFinite(value) ? value : null,
    currency: home,
  };
}

/** `get_net_worth`. Partner-private accounts are left out before the ring. */
export async function mcpGetNetWorth(
  context: McpWealthCall,
): Promise<McpNetWorthPage & { note: string }> {
  const note = mcpArt9ResponseNote({
    unmaskOwn: context.includeArt9,
    locale: context.locale,
  });
  const loaded = await loadVisibleAccounts(context.userId);
  const visibleIds = new Set(loaded.accounts.map((row) => row.id));
  const [rawBook, closings] = await Promise.all([
    loadKontenRingMarketBook(context.userId, ALL_MEMBERS),
    loadRingClosings(context.userId, loaded.accounts, loaded.currency),
  ]);
  const rows = loaded.accounts.flatMap((row) => {
    const mapped = ringRow(row);
    return mapped ? [mapped] : [];
  });
  return {
    ...projectMcpNetWorth({
      rows,
      moduleEnabled: loaded.illiquidOn,
      currency: loaded.currency,
      locale: context.locale,
      scope: bridgeNetWorthScopeForFocus(loaded.profile.captainFocus),
      marketBook: mcpVisibleMarketBook(rawBook, visibleIds),
      statementClosingByAccountId: closings,
    }),
    note,
  };
}

/** `list_accounts`. No IBAN and no provider name. */
export async function mcpListAccounts(context: McpWealthCall): Promise<{
  accounts: McpAccountPublic[];
  currency: string;
  note: string;
  truncated: boolean;
  total: number;
}> {
  const note = mcpArt9ResponseNote({
    unmaskOwn: context.includeArt9,
    locale: context.locale,
  });
  const loaded = await loadVisibleAccounts(context.userId);
  const page = projectMcpAccounts({
    scope: loaded.scope,
    currency: loaded.currency,
    unmaskOwn: context.includeArt9,
    limit: MCP_TOOL_ROW_CAP,
    illiquidEnabled: loaded.illiquidOn,
    accounts: loaded.accounts.flatMap((row) => {
      if (!row.userId) return [];
      if (!loaded.illiquidOn && isIlliquidAccountType(row.accountType)) {
        return [];
      }
      const listed = listedBalance(row, loaded.currency);
      return [
        {
          id: row.id,
          userId: row.userId,
          householdId: loaded.householdById.get(row.id) ?? null,
          name: row.name,
          attribution: row.attribution,
          accountType: row.accountType,
          balance: listed.balance,
          currency: listed.currency,
          isActive: row.isActive,
        },
      ];
    }),
  });
  return { ...page, currency: loaded.currency, note };
}
