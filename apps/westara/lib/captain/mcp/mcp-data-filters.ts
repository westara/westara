/**
 * MCP outbound data filters.
 *
 * Three rules apply to every tool response:
 *  (c) Only the token holder's own and joint data. A partner's private
 *      accounts are filtered out.
 *  (d) Art. 9 categories, payees and memos are dropped unless this token
 *      has Art. 9 consent and the row is the holder's own account. Joint
 *      stays dropped. Dropped amounts are in no total, bucket or count.
 *  (e) IBANs are masked to the last four.
 *  (h) BANKSapi-sourced rows are blocked unless `MCP_BLOCK_BANKSAPI=false`.
 *
 * The filters live here so the same rules apply to every tool, not just the
 * ones that remember to call them.
 */

import type { SQL } from "drizzle-orm";
import { desc, sql } from "drizzle-orm";
import { isMcpBanksapiBlockEnabled } from "@/lib/captain/mcp/mcp-flags";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import { normalizeAccountAttribution } from "@/lib/household/attribution-shared";

/**
 * AIS-imported budget rows carry `import_hash` = `bankais:{provider}:…`.
 * The provider is the second segment, so the source is derivable without a
 * schema change.
 */
const BANK_AIS_HASH_PREFIX = "bankais:";

/** Provider whose rows the connector blocks while the trial runs. */
export const MCP_BLOCKED_AIS_PROVIDER = "banksapi";

/**
 * SQL predicate that excludes blocked-provider rows.
 *
 * Rows without an import hash (manual entries) never match. Rows from other
 * providers keep their normal `bankais:` prefix and are kept.
 */
export function mcpBlockedSourceClause(): SQL {
  if (!isMcpBanksapiBlockEnabled()) {
    return sql`true`;
  }
  return sql`(${budgetTransactions.importHash} IS NULL OR ${budgetTransactions.importHash} NOT LIKE ${`${BANK_AIS_HASH_PREFIX}${MCP_BLOCKED_AIS_PROVIDER}:%`})`;
}

/**
 * True when an import hash belongs to the blocked provider.
 *
 * Used to filter already-loaded rows (for example the summary path, which
 * aggregates in memory rather than in SQL).
 */
export function isMcpBlockedImportHash(
  importHash: string | null | undefined,
): boolean {
  if (!isMcpBanksapiBlockEnabled()) return false;
  if (!importHash) return false;
  return importHash.startsWith(
    `${BANK_AIS_HASH_PREFIX}${MCP_BLOCKED_AIS_PROVIDER}:`,
  );
}

/** Provider id encoded in an AIS import hash, or null. */
export function mcpImportHashProvider(
  importHash: string | null | undefined,
): string | null {
  if (!importHash?.startsWith(BANK_AIS_HASH_PREFIX)) return null;
  const rest = importHash.slice(BANK_AIS_HASH_PREFIX.length);
  const separator = rest.indexOf(":");
  if (separator <= 0) return null;
  return rest.slice(0, separator);
}

/**
 * Account attributions the connector may read.
 *
 * `mine` and `joint` are the token holder's own and shared data. `partner`
 * is another person's private data and is excluded. `unassigned` is kept:
 * the captain has not assigned it to anybody, so it reads as their own.
 */
export const MCP_ALLOWED_ACCOUNT_ATTRIBUTIONS = [
  "unassigned",
  "mine",
  "joint",
] as const;

export type McpAccountAttribution =
  (typeof MCP_ALLOWED_ACCOUNT_ATTRIBUTIONS)[number];

/**
 * Own-account rule for Art. 9 unmask (L-155 FIX 2).
 *
 * Own when the account belongs to the actor and is `mine` or `unassigned`,
 * or when the booking has no account and belongs to the actor. Joint and
 * partner are not own. A missing account row is not own.
 */
export function mcpBookingOwnedByActor(input: {
  actorUserId: string;
  bookingUserId: string;
  accountId: string | null;
  accountUserId: string | null;
  accountAttribution: string | null | undefined;
}): boolean {
  if (!input.accountId) {
    return input.bookingUserId === input.actorUserId;
  }
  if (!input.accountUserId || input.accountUserId !== input.actorUserId) {
    return false;
  }
  const attribution = normalizeAccountAttribution(input.accountAttribution);
  return attribution === "mine" || attribution === "unassigned";
}

export function isMcpAllowedAccountAttribution(
  value: string | null | undefined,
): boolean {
  if (!value) return false;
  return (MCP_ALLOWED_ACCOUNT_ATTRIBUTIONS as readonly string[]).includes(
    value,
  );
}

/**
 * Household the connector reads for `list_transactions`.
 *
 * `memberUserIds` is the ledger filter (every member when the token is in
 * the household). A partner-attributed account stays out.
 */
export type McpHouseholdBookingScope = {
  actorUserId: string;
  householdId: string | null;
  memberUserIds: readonly string[];
};

export type McpHouseholdAccount = {
  id: string;
  userId: string;
  householdId: string | null;
  attribution: string;
  /**
   * Ignored for visibility. A bank link is not a share. Omitted means manual.
   */
  connectionStatus?: string | null;
};

/** Inclusive `YYYY-MM-DD` window. Omit a bound to leave that side open. */
export function mcpBookingDateInWindow(
  date: string,
  from?: string | null,
  to?: string | null,
): boolean {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

/**
 * Newest booking date first, then insert time, then id.
 * ISO dates sort lexicographically.
 */
export function compareMcpBookingsNewestFirst(
  a: { date: string; createdAt: string; id: string },
  b: { date: string; createdAt: string; id: string },
): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

function accountInHousehold(
  account: { userId: string; householdId: string | null },
  scope: McpHouseholdBookingScope,
): boolean {
  if (!scope.memberUserIds.includes(account.userId)) return false;
  if (
    account.householdId &&
    scope.householdId &&
    account.householdId !== scope.householdId
  ) {
    return false;
  }
  return true;
}

/**
 * An account `list_transactions` may read.
 *
 * The token holder's own unassigned, mine, and joint accounts are in.
 * Another member's account is in only when `normalizeAccountAttribution`
 * is `joint` — the label the captain sets to share that account. A bank
 * link does not share it. Partner-attributed accounts stay out.
 */
export function mcpHouseholdAccountVisible(
  account: McpHouseholdAccount,
  scope: McpHouseholdBookingScope,
): boolean {
  if (!accountInHousehold(account, scope)) return false;
  if (!isMcpAllowedAccountAttribution(account.attribution)) return false;
  if (account.userId === scope.actorUserId) return true;
  return normalizeAccountAttribution(account.attribution) === "joint";
}

/** True when this booking may appear in `list_transactions`. */
export function mcpBookingRowVisible(input: {
  scope: McpHouseholdBookingScope;
  userId: string;
  accountId: string | null;
  accounts: readonly McpHouseholdAccount[];
  date: string;
  from?: string | null;
  to?: string | null;
}): boolean {
  if (!input.scope.memberUserIds.includes(input.userId)) return false;
  if (!mcpBookingDateInWindow(input.date, input.from, input.to)) return false;
  if (!input.accountId) return input.userId === input.scope.actorUserId;
  const account = input.accounts.find((row) => row.id === input.accountId);
  if (!account) return false;
  return mcpHouseholdAccountVisible(account, input.scope);
}

/** Same order as `compareMcpBookingsNewestFirst`, for the SQL read. */
export function mcpBookingNewestFirstOrder(): SQL[] {
  return [
    desc(budgetTransactions.date),
    desc(budgetTransactions.createdAt),
    desc(budgetTransactions.id),
  ];
}

/** Inclusive booking-date bounds. `to` is not the next day. */
export function mcpBookingDateClause(
  from?: string | null,
  to?: string | null,
): SQL | undefined {
  if (from && to) {
    return sql`${budgetTransactions.date} >= ${from} AND ${budgetTransactions.date} <= ${to}`;
  }
  if (from) return sql`${budgetTransactions.date} >= ${from}`;
  if (to) return sql`${budgetTransactions.date} <= ${to}`;
  return undefined;
}

function mcpHouseholdAccountSql(scope: McpHouseholdBookingScope): SQL {
  if (scope.memberUserIds.length === 0) return sql`false`;
  const household = scope.householdId
    ? sql`(${accounts.householdId} IS NULL OR ${accounts.householdId} = ${scope.householdId})`
    : sql`true`;
  return sql`${accounts.userId} IN ${[...scope.memberUserIds]} AND ${accounts.attribution} IN ${[...MCP_ALLOWED_ACCOUNT_ATTRIBUTIONS]} AND ${household} AND (
    ${accounts.userId} = ${scope.actorUserId}
    OR ${accounts.attribution} = 'joint'
  )`;
}

/** Accounts whose name and last four may be returned. */
export function mcpVisibleAccountClause(scope: McpHouseholdBookingScope): SQL {
  return mcpHouseholdAccountSql(scope);
}

/**
 * Bookings on those accounts, from `budget_transactions`.
 * A row with no account is the token holder's own manual booking.
 */
export function mcpVisibleBookingClause(scope: McpHouseholdBookingScope): SQL {
  if (scope.memberUserIds.length === 0) return sql`false`;
  return sql`${budgetTransactions.userId} IN ${[...scope.memberUserIds]} AND (
    (${budgetTransactions.accountId} IS NULL AND ${budgetTransactions.userId} = ${scope.actorUserId})
    OR ${budgetTransactions.accountId} IN (
      SELECT ${accounts.id} FROM ${accounts} WHERE ${mcpHouseholdAccountSql(scope)}
    )
  )`;
}

/** In-memory twin of the SQL filter. Newest booking date first. */
export function selectMcpHouseholdBookings<
  T extends {
    id: string;
    date: string;
    createdAt: string;
    userId: string;
    accountId: string | null;
  },
>(
  rows: readonly T[],
  householdAccounts: readonly McpHouseholdAccount[],
  scope: McpHouseholdBookingScope,
  window?: { from?: string | null; to?: string | null },
): T[] {
  return rows
    .filter((row) =>
      mcpBookingRowVisible({
        scope,
        userId: row.userId,
        accountId: row.accountId,
        accounts: householdAccounts,
        date: row.date,
        from: window?.from,
        to: window?.to,
      }),
    )
    .sort(compareMcpBookingsNewestFirst);
}
