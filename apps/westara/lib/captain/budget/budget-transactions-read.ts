/**
 * Budget transaction list reads.
 * Kept out of budget-transactions.ts so rules can load rows without a
 * value-import back through wallet, split, and reconcile.
 */

import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { parseBudgetSpendAccountId } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import { loadClearedTwinPartners } from "@/lib/captain/budget/budget-actuals-cleared-twin";
import {
  budgetActualsClearedTwinStillCovers,
  budgetActualsIsClearedHashedTwin,
} from "@/lib/captain/budget/budget-actuals-cleared-twin-shared";
import { normalizeBudgetInboxSearchQuery } from "@/lib/captain/budget/budget-inbox-search-shared";
import { attachBudgetSplitLegCounts } from "@/lib/captain/budget/budget-split-leg-counts";
import { isAccountStatementSource } from "@/lib/captain/budget/budget-statement-shared";
import {
  budgetTransactionLoadNeedsExplicitScope,
  isBudgetIsoDate,
  mapBudgetTransactionRow,
} from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  budgetTransactionOlderThanCursorClause,
  dateRangeClause,
  excludePortfolioAccountActualsClause,
  inboxCategoryMatchClause,
  monthBucketClause,
  occupiesImportSkipSlotClause,
  yearBucketClause,
} from "@/lib/captain/budget/budget-transactions-rollup";
import { searchBudgetTransactionsInDb } from "@/lib/captain/budget/budget-transactions-search";
import {
  BUDGET_TRANSACTIONS_YEAR_FETCH_MAX,
  type BudgetTransactionRow,
  type BudgetTransactionsPage,
  decodeBudgetTransactionCursor,
  encodeBudgetTransactionCursor,
  normalizeBudgetTransactionCategoryFilter,
} from "@/lib/captain/budget/budget-transactions-shared";
import {
  budgetActualsVisibleClause,
  budgetTransactionCreatedAtExactSql,
} from "@/lib/captain/budget/budget-transactions-visibility";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { accountStatements, budgetTransactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const mapRow = mapBudgetTransactionRow;

export async function mapRevealedBudgetRows(
  rows: Array<Parameters<typeof mapRow>[0] & { accountId?: string | null }>,
): Promise<BudgetTransactionRow[]> {
  const revealed = await revealBudgetTransactionRows(rows);
  return revealed.map((row) => mapRow(row));
}

/** List/page columns — skip unused envelope internals. */
const budgetTransactionListSelect = {
  id: budgetTransactions.id,
  userId: budgetTransactions.userId,
  date: budgetTransactions.date,
  payee: budgetTransactions.payee,
  bankPayee: budgetTransactions.bankPayee,
  amount: budgetTransactions.amount,
  flow: budgetTransactions.flow,
  category: budgetTransactions.category,
  notes: budgetTransactions.notes,
  accountId: budgetTransactions.accountId,
  statementId: budgetTransactions.statementId,
  importHash: budgetTransactions.importHash,
  importNote: budgetTransactions.importNote,
  cleared: budgetTransactions.cleared,
  transferPairId: budgetTransactions.transferPairId,
  contractId: budgetTransactions.contractId,
  splitParentId: budgetTransactions.splitParentId,
  splitRole: budgetTransactions.splitRole,
  createdAt: budgetTransactions.createdAt,
  updatedAt: budgetTransactions.updatedAt,
} as const;

export type GetBudgetTransactionsFilters = {
  year?: number;
  month?: number;
  /**
   * Exact category match (canonical English label).
   * Year-All + category avoids client-filtering the newest-N page only.
   */
  category?: string | null;
  /** Cash/`other` host — Istwerte for one account. */
  accountId?: string | null;
  /** Year-All only: opaque cursor from previous page. */
  cursor?: string | null;
  /** Year-All only: page size (default BUDGET_TRANSACTIONS_YEAR_FETCH_MAX). */
  limit?: number;
  /** Year-All: normalized inbox query. Scans the period instead of SQL ILIKE. */
  search?: string | null;
  /** Category-label locale for `search`. Omitted matches every product locale. */
  locale?: string | null;
  /**
   * Inclusive start (`YYYY-MM-DD`). Pair with `toExclusive`.
   * Bridge / CFO lookbacks must use this instead of dumping the table.
   */
  from?: string;
  /** Exclusive end (`YYYY-MM-DD`). Ignored unless `from` is set. */
  toExclusive?: string;
  /**
   * Opt-in full history. Autopilot suggest / rule test / unfiltered API only.
   * Bridge morning path must not set this.
   */
  unbounded?: boolean;
  /**
   * Month list for bank-import preview. Includes cleared and split-identity
   * rows that still occupy an import hash. Legs stay out.
   */
  importImpact?: boolean;
};

/**
 * Year-All Actuals page — newest first, cursor-paginated.
 * Month-scoped and unfiltered callers should use `getBudgetTransactions`.
 * Pass `category` so Year-All category filters hit the full year, not page 1.
 */
export async function getBudgetTransactionsPage(
  actorUserId: string,
  filters: {
    year: number;
    month?: number;
    category?: string | null;
    accountId?: string | null;
    cursor?: string | null;
    limit?: number;
    search?: string | null;
    locale?: string | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionsPage> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return { rows: [], hasMore: false, nextCursor: null };
  }
  const userIds = scope.filterUserIds;
  const limit = Math.min(
    BUDGET_TRANSACTIONS_YEAR_FETCH_MAX,
    Math.max(1, filters.limit ?? BUDGET_TRANSACTIONS_YEAR_FETCH_MAX),
  );
  const category = normalizeBudgetTransactionCategoryFilter(filters.category);
  const accountId = parseBudgetSpendAccountId(filters.accountId);
  const search = normalizeBudgetInboxSearchQuery(filters.search);

  return withHouseholdLedgerDb(scope, async (db) => {
    if (search) {
      const page = await searchBudgetTransactionsInDb(db, userIds, {
        year: filters.year,
        month: filters.month,
        category,
        accountId,
        cursor: filters.cursor,
        limit,
        search,
        locale: filters.locale,
      });
      if (page.rows.length === 0) return page;
      return {
        ...page,
        rows: await attachBudgetSplitLegCounts(db, userIds, page.rows),
      };
    }
    const conditions = [
      ledgerUserIdPredicate(budgetTransactions.userId, userIds),
    ];
    if (filters.month != null) {
      conditions.push(monthBucketClause(filters.year, filters.month));
    } else {
      conditions.push(yearBucketClause(filters.year));
    }
    if (category) {
      conditions.push(inboxCategoryMatchClause(category));
    }
    if (accountId) {
      conditions.push(eq(budgetTransactions.accountId, accountId));
    }
    conditions.push(budgetActualsVisibleClause());

    const cursor = decodeBudgetTransactionCursor(filters.cursor);
    if (cursor) {
      conditions.push(budgetTransactionOlderThanCursorClause(cursor));
    }

    const raw = await db
      .select({
        ...budgetTransactionListSelect,
        createdAtExact: budgetTransactionCreatedAtExactSql(),
      })
      .from(budgetTransactions)
      .where(and(...conditions))
      .orderBy(
        desc(budgetTransactions.date),
        desc(budgetTransactions.createdAt),
        desc(budgetTransactions.id),
      )
      .limit(limit + 1);

    const hasMore = raw.length > limit;
    const slice = hasMore ? raw.slice(0, limit) : raw;
    const rows = await attachBudgetSplitLegCounts(
      db,
      userIds,
      await mapRevealedBudgetRows(
        slice.map(({ createdAtExact: _exact, ...row }) => ({
          ...row,
          date: String(row.date),
        })),
      ),
    );
    // Cursor from the DB row, not the mapped one: the mapped createdAt is
    // `toISOString()` (ms) and would skip same-insert siblings on that date.
    const lastRaw = slice[slice.length - 1];
    return {
      rows,
      hasMore,
      nextCursor:
        hasMore && lastRaw
          ? encodeBudgetTransactionCursor({
              date: String(lastRaw.date),
              createdAt:
                lastRaw.createdAtExact || lastRaw.createdAt.toISOString(),
              id: lastRaw.id,
            })
          : null,
    };
  });
}

export async function getBudgetTransactions(
  actorUserId: string,
  filters?: GetBudgetTransactionsFilters,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionRow[]> {
  // Year-All (year set, month omitted): first page only — use getBudgetTransactionsPage for more.
  if (filters?.year != null && filters?.month == null) {
    const page = await getBudgetTransactionsPage(
      actorUserId,
      {
        year: filters.year,
        category: filters.category,
        accountId: filters.accountId,
        cursor: filters.cursor,
        limit: filters.limit,
        search: filters.search,
        locale: filters.locale,
      },
      personFilter,
    );
    return page.rows;
  }

  if (budgetTransactionLoadNeedsExplicitScope(filters)) {
    throw new DomainError("UNBOUNDED_ACTUALS");
  }
  if (filters?.from != null && !isBudgetIsoDate(filters.from)) {
    throw new DomainError("INVALID_DATE");
  }
  if (filters?.toExclusive != null && !isBudgetIsoDate(filters.toExclusive)) {
    throw new DomainError("INVALID_DATE");
  }

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const category = normalizeBudgetTransactionCategoryFilter(filters?.category);
  const accountId = parseBudgetSpendAccountId(filters?.accountId);
  return withHouseholdLedgerDb(scope, async (db) => {
    const conditions = [
      ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
    ];
    if (filters?.year != null && filters?.month != null) {
      conditions.push(monthBucketClause(filters.year, filters.month));
    } else if (filters?.from) {
      conditions.push(dateRangeClause(filters.from, filters.toExclusive));
    }
    if (category) {
      conditions.push(inboxCategoryMatchClause(category));
    }
    if (accountId) {
      conditions.push(eq(budgetTransactions.accountId, accountId));
    }
    if (filters?.importImpact) {
      conditions.push(occupiesImportSkipSlotClause());
      conditions.push(excludePortfolioAccountActualsClause());
    } else {
      conditions.push(budgetActualsVisibleClause());
    }

    const rows = filters?.importImpact
      ? await db
          .select({
            ...budgetTransactionListSelect,
            statementSource: accountStatements.source,
            linkedImportHash: budgetTransactions.linkedImportHash,
          })
          .from(budgetTransactions)
          .leftJoin(
            accountStatements,
            and(
              eq(budgetTransactions.statementId, accountStatements.id),
              eq(accountStatements.userId, budgetTransactions.userId),
            ),
          )
          .where(and(...conditions))
          .orderBy(
            asc(budgetTransactions.date),
            asc(budgetTransactions.createdAt),
          )
      : await db
          .select(budgetTransactionListSelect)
          .from(budgetTransactions)
          .where(and(...conditions))
          .orderBy(
            asc(budgetTransactions.date),
            asc(budgetTransactions.createdAt),
          );

    const sourceById = filters?.importImpact
      ? new Map(
          rows.map((row) => {
            const raw = "statementSource" in row ? row.statementSource : null;
            const link =
              "linkedImportHash" in row ? row.linkedImportHash : null;
            return [
              row.id,
              {
                source: typeof raw === "string" ? raw : null,
                linkedImportHash: typeof link === "string" ? link : null,
              },
            ] as const;
          }),
        )
      : null;
    const mapped = await attachBudgetSplitLegCounts(
      db,
      scope.filterUserIds,
      await mapRevealedBudgetRows(
        rows.map((row) => ({
          ...row,
          date: String(row.date),
        })),
      ),
    );
    if (!sourceById) return mapped;
    // Hidden twins: judge the reconcile partner here, even outside the month.
    const partners = await loadClearedTwinPartners(
      db,
      scope.filterUserIds,
      mapped,
    );
    return mapped.map((row) => {
      const extra = sourceById.get(row.id);
      return {
        ...row,
        statementSource: isAccountStatementSource(extra?.source)
          ? extra.source
          : null,
        linkedImportHash: extra?.linkedImportHash ?? null,
        ...(budgetActualsIsClearedHashedTwin(row)
          ? {
              clearedTwinCovers: budgetActualsClearedTwinStillCovers(
                row,
                partners,
              ),
            }
          : {}),
      };
    });
  });
}
