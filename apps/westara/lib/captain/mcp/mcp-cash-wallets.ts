import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { linkedAccountIds } from "@/lib/captain/budget/budget-cash-linked-accounts";
import { revealRowsAccountBookFields } from "@/lib/captain/crypto/household-envelope";
import { CASH_ACTIVITY_TRANSACTION_TYPES } from "@/lib/captain/fleet/fleet-shared";
import { mcpArt9ResponseNote } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpCashWalletSource,
  projectMcpCashWallets,
} from "@/lib/captain/mcp/mcp-cash-wallets-shared";
import {
  type McpHouseholdBookingScope,
  mcpVisibleAccountClause,
} from "@/lib/captain/mcp/mcp-data-filters";
import { MCP_TOOL_ROW_CAP } from "@/lib/captain/mcp/mcp-shared";
import { defaultSymbolForAccountType } from "@/lib/captain/pricing/instrument-identity-shared";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts, transactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";

export type McpCashWalletsPage = {
  wallets: Array<{
    id: string;
    name: string;
    currency: string;
    balance: number;
    ownership: "own" | "joint";
    lastActivity: string | null;
  }>;
  note: string;
  truncated: boolean;
  /** Shown wallets. A masked name does not drop the wallet. */
  total: number;
};

type McpCashWalletCall = {
  userId: string;
  includeArt9: boolean;
  locale?: string | null;
};

function art9Note(context: McpCashWalletCall): string {
  return mcpArt9ResponseNote({
    unmaskOwn: context.includeArt9,
    locale: context.locale,
  });
}

function emptyPage(note: string): McpCashWalletsPage {
  return { wallets: [], note, truncated: false, total: 0 };
}

function activityDay(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const day = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/**
 * Latest cash-ledger date for the wallet's cash symbol.
 * Same activity types as the Fleet cash “last activity” date.
 * A budget booking line is not returned.
 */
function lastActivityForAccount(
  accountId: string,
  currency: string,
  rows: readonly {
    accountId: string;
    symbol: string;
    lastActivityDate: string | Date | null;
  }[],
): string | null {
  const symbol = defaultSymbolForAccountType("bank_cash", currency);
  const symbols = new Set([symbol]);
  if (symbol === "EUR") symbols.add("CASH");
  let best: string | null = null;
  for (const row of rows) {
    if (row.accountId !== accountId) continue;
    if (!symbols.has(row.symbol.trim().toUpperCase())) continue;
    const day = activityDay(row.lastActivityDate);
    if (day && (best == null || day > best)) best = day;
  }
  return best;
}

/**
 * `get_cash_wallets` — Portemonnaie balances.
 *
 * Household scope is All, same as `list_transactions`, so a joint wallet
 * owned by another member can appear. The projection then keeps own and
 * joint only. Partner-private wallets stay out.
 */
export async function mcpGetCashWallets(
  context: McpCashWalletCall,
): Promise<McpCashWalletsPage> {
  const note = art9Note(context);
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
        connectionStatus: accounts.connectionStatus,
        nativeCurrency: accounts.nativeCurrency,
        isActive: accounts.isActive,
        isPortemonnaie: accounts.isPortemonnaie,
        statementBook: accounts.statementBook,
      })
      .from(accounts)
      .where(
        and(
          mcpVisibleAccountClause(bookingScope),
          eq(accounts.accountType, "bank_cash"),
          eq(accounts.isActive, true),
          eq(accounts.statementBook, false),
        ),
      );
    if (accountRows.length === 0) return emptyPage(note);

    const revealed = await revealRowsAccountBookFields(accountRows);
    const rawName = new Map(accountRows.map((row) => [row.id, row.name]));

    const [linkRows, bankLinked] = await Promise.all([
      db
        .select({ walletAccountId: cashWalletLinks.walletAccountId })
        .from(cashWalletLinks)
        .where(
          ledgerUserIdPredicate(cashWalletLinks.userId, scope.filterUserIds),
        ),
      (async () => {
        const linked = new Set<string>();
        for (const userId of scope.filterUserIds) {
          const ids = accountRows
            .filter((row) => row.userId === userId)
            .map((row) => row.id);
          for (const id of await linkedAccountIds(db, userId, ids)) {
            linked.add(id);
          }
        }
        return linked;
      })(),
    ]);
    const linkedWalletIds = new Set(linkRows.map((row) => row.walletAccountId));

    const sources: McpCashWalletSource[] = revealed.map((row) => ({
      id: row.id,
      userId: row.userId,
      householdId: row.householdId,
      name: row.name ?? "",
      rawName: rawName.get(row.id) ?? null,
      attribution: row.attribution,
      accountType: row.accountType,
      connectionStatus: row.connectionStatus,
      nativeCurrency: row.nativeCurrency,
      isActive: row.isActive,
      isPortemonnaie: row.isPortemonnaie,
      statementBook: row.statementBook,
      hasBankLink: bankLinked.has(row.id),
      isLinkedWallet: linkedWalletIds.has(row.id),
      balance: 0,
      lastActivity: null,
    }));

    const eligibleIds = sources
      .filter((row) => row.isPortemonnaie || row.isLinkedWallet)
      .map((row) => row.id);
    if (eligibleIds.length === 0) return emptyPage(note);

    const [balances, activityRows] = await Promise.all([
      loadCashWalletBalances(db, scope.filterUserIds, eligibleIds),
      db
        .select({
          accountId: transactions.accountId,
          symbol: transactions.symbol,
          lastActivityDate: sql<string>`max(${transactions.transactionDate})`,
        })
        .from(transactions)
        .where(
          and(
            ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
            inArray(transactions.accountId, eligibleIds),
            inArray(transactions.transactionType, [
              ...CASH_ACTIVITY_TRANSACTION_TYPES,
            ]),
          ),
        )
        .groupBy(transactions.accountId, transactions.symbol),
    ]);

    const filled = sources.map((row) => ({
      ...row,
      balance: balances.get(row.id) ?? 0,
      lastActivity: lastActivityForAccount(
        row.id,
        row.nativeCurrency?.trim().toUpperCase() || "EUR",
        activityRows,
      ),
    }));

    const page = projectMcpCashWallets({
      scope: bookingScope,
      wallets: filled,
      unmaskOwn: context.includeArt9,
      limit: MCP_TOOL_ROW_CAP,
    });
    return { ...page, note };
  });
}
