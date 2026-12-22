import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { parseBudgetSpendAccountId } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import { budgetInboxSearchCategoryLabel } from "@/lib/captain/budget/budget-inbox-search-labels-shared";
import { budgetTransactionMatchesSearch } from "@/lib/captain/budget/budget-inbox-search-shared";
import { mapBudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  budgetTransactionOlderThanCursorClause,
  inboxCategoryMatchClause,
  monthBucketClause,
  yearBucketClause,
} from "@/lib/captain/budget/budget-transactions-rollup";
import {
  BUDGET_TRANSACTION_SEARCH_BATCH,
  BUDGET_TRANSACTION_SEARCH_SCAN_CAP,
  budgetTransactionSearchCursorQueryMatches,
  decodeBudgetTransactionSearchCursor,
  encodeBudgetTransactionSearchCursor,
} from "@/lib/captain/budget/budget-transactions-search-cursor-shared";
import {
  type BudgetTransactionListCursor,
  type BudgetTransactionRow,
  type BudgetTransactionsPage,
  normalizeBudgetTransactionCategoryFilter,
} from "@/lib/captain/budget/budget-transactions-shared";
import {
  budgetActualsVisibleClause,
  budgetTransactionCreatedAtExactSql,
} from "@/lib/captain/budget/budget-transactions-visibility";
import {
  loadBudgetBookKeys,
  type PreloadedBookKeys,
  revealBudgetTransactionRows,
  revealRowsAccountBookFields,
} from "@/lib/captain/crypto/household-envelope";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";
import { logger } from "@/lib/logger";

/** List columns shared with the year page. */
const budgetTransactionSearchSelect = {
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
  /**
   * Microseconds, UTC. `Date.toISOString()` drops them, and a keyset cursor
   * built from the truncated value skips sibling rows from the same insert.
   */
  createdAtExact: budgetTransactionCreatedAtExactSql().as("created_at_exact"),
} as const;

export type BudgetTransactionSearchFilters = {
  year: number;
  month?: number;
  category?: string | null;
  accountId?: string | null;
  cursor?: string | null;
  limit: number;
  /** Already normalized. Empty string does not call this function. */
  search: string;
  locale?: string | null;
};

function mergeBookKeys(
  base: PreloadedBookKeys,
  extra: PreloadedBookKeys,
): PreloadedBookKeys {
  const householdByAccount = new Map(base.householdByAccount);
  const deks = new Map(base.deks);
  for (const [id, householdId] of extra.householdByAccount) {
    householdByAccount.set(id, householdId);
  }
  for (const [id, dek] of extra.deks) {
    deks.set(id, dek);
  }
  return { householdByAccount, deks };
}

/**
 * Year scan for an encrypted payee. Batches of 500, decrypt, then the same
 * matcher the inbox uses. Cursor is the last scanned row, not the last hit.
 */
export async function searchBudgetTransactionsInDb(
  db: CaptainDb,
  userIds: readonly string[],
  filters: BudgetTransactionSearchFilters,
): Promise<BudgetTransactionsPage> {
  const search = filters.search;
  const verdict = budgetTransactionSearchCursorQueryMatches(
    filters.cursor,
    search,
  );
  if (verdict === "mismatch") {
    throw new DomainError("SEARCH_CURSOR_MISMATCH", {
      httpStatus: 400,
      message: "That search page is out of date. Search again.",
    });
  }
  const decoded =
    verdict === "match"
      ? decodeBudgetTransactionSearchCursor(filters.cursor)
      : null;
  let scanCursor: BudgetTransactionListCursor | null = decoded
    ? { date: decoded.date, createdAt: decoded.createdAt, id: decoded.id }
    : null;

  const category = normalizeBudgetTransactionCategoryFilter(filters.category);
  const accountId = parseBudgetSpendAccountId(filters.accountId);
  const limit = filters.limit;
  const started = Date.now();

  const accountRows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      householdId: accounts.householdId,
    })
    .from(accounts)
    .where(inArray(accounts.userId, [...userIds]));
  const revealedAccounts = await revealRowsAccountBookFields(accountRows);
  const accountNameById = new Map<string, string>();
  for (const account of revealedAccounts) {
    const name = account.name?.trim();
    if (name) accountNameById.set(account.id, name);
  }

  const loadedAccountIds = new Set<string>(accountNameById.keys());
  let bookKeys = await loadBudgetBookKeys([...loadedAccountIds]);

  const baseConditions = [
    ledgerUserIdPredicate(budgetTransactions.userId, userIds),
    filters.month != null
      ? monthBucketClause(filters.year, filters.month)
      : yearBucketClause(filters.year),
    ...(category ? [inboxCategoryMatchClause(category)] : []),
    ...(accountId ? [eq(budgetTransactions.accountId, accountId)] : []),
    budgetActualsVisibleClause(),
  ];

  const matches: BudgetTransactionRow[] = [];
  let scanned = 0;
  let hasMore = false;
  let lastScanned: BudgetTransactionListCursor | null = null;

  while (
    matches.length < limit &&
    scanned < BUDGET_TRANSACTION_SEARCH_SCAN_CAP
  ) {
    const take = Math.min(
      BUDGET_TRANSACTION_SEARCH_BATCH,
      BUDGET_TRANSACTION_SEARCH_SCAN_CAP - scanned,
    );
    const conditions = [...baseConditions];
    if (scanCursor) {
      conditions.push(budgetTransactionOlderThanCursorClause(scanCursor));
    }
    const raw = await db
      .select(budgetTransactionSearchSelect)
      .from(budgetTransactions)
      .where(and(...conditions))
      .orderBy(
        desc(budgetTransactions.date),
        desc(budgetTransactions.createdAt),
        desc(budgetTransactions.id),
      )
      .limit(take + 1);
    const moreInDb = raw.length > take;
    const page = moreInDb ? raw.slice(0, take) : raw;
    if (page.length === 0) {
      hasMore = false;
      break;
    }

    const missingAccounts = [
      ...new Set(
        page
          .map((row) => row.accountId)
          .filter((id): id is string =>
            Boolean(id && !loadedAccountIds.has(id)),
          ),
      ),
    ];
    if (missingAccounts.length > 0) {
      bookKeys = mergeBookKeys(
        bookKeys,
        await loadBudgetBookKeys(missingAccounts),
      );
      for (const id of missingAccounts) loadedAccountIds.add(id);
    }

    const revealed = await revealBudgetTransactionRows(
      page.map((row) => ({ ...row, date: String(row.date) })),
      bookKeys,
    );
    const mapped = revealed.map((row) =>
      mapBudgetTransactionRow(
        row as Parameters<typeof mapBudgetTransactionRow>[0],
      ),
    );
    const exactCreatedAt = revealed.map((row) => row.createdAtExact);

    let stopped = false;
    for (let i = 0; i < mapped.length; i++) {
      const row = mapped[i];
      if (!row) break;
      lastScanned = {
        date: row.date,
        createdAt: exactCreatedAt[i] || row.createdAt,
        id: row.id,
      };
      scanned += 1;
      if (
        budgetTransactionMatchesSearch(row, search, {
          categoryLabel: budgetInboxSearchCategoryLabel(
            row.category,
            filters.locale,
          ),
          accountLabel: row.accountId
            ? (accountNameById.get(row.accountId) ?? null)
            : null,
        })
      ) {
        matches.push(row);
      }
      if (matches.length >= limit) {
        stopped = true;
        const consumedAll = i === mapped.length - 1;
        hasMore = !consumedAll || moreInDb;
        break;
      }
    }
    if (stopped) break;
    if (!moreInDb) {
      hasMore = false;
      break;
    }
    if (scanned >= BUDGET_TRANSACTION_SEARCH_SCAN_CAP) {
      hasMore = true;
      break;
    }
    const tail = mapped[mapped.length - 1];
    const tailExact = exactCreatedAt[mapped.length - 1];
    if (!tail) break;
    scanCursor = {
      date: tail.date,
      createdAt: tailExact || tail.createdAt,
      id: tail.id,
    };
  }

  logger.info("budget.transactions.search", {
    year: filters.year,
    month: filters.month ?? null,
    scanned,
    matched: matches.length,
    hasMore,
    scanMs: Date.now() - started,
    capped: scanned >= BUDGET_TRANSACTION_SEARCH_SCAN_CAP,
    queryLength: search.length,
  });

  return {
    rows: matches,
    hasMore,
    nextCursor:
      hasMore && lastScanned
        ? encodeBudgetTransactionSearchCursor(lastScanned, search)
        : null,
  };
}
