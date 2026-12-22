/**
 * Which budget bookings are listed Actuals.
 *
 * One predicate for the Einnahmen & Ausgaben list (`/budget/spend`) and for
 * every MCP booking read, so an AI client sees the same rows and totals as
 * the app. Hidden here:
 *  - cleared hashed twins (the drop side of a reconcile or twin-import pair),
 *  - split identity rows (the bank total once legs exist; legs are listed),
 *  - bookings on depot (`bank_portfolio`) accounts.
 *
 * The in-memory twin is `budgetTransactionIsInboxHidden`
 * (budget-transactions-shared.ts). Keep both in step.
 *
 * Cash and balance readers (Konten value, manual-cash net worth, cash
 * balance history, Bridge cash line) keep their own split and account rules
 * but drop hashed twins with {@link notClearedHashedTwinClause}, so a
 * reconciled-away row never moves a shown total.
 */

import { and, eq, isNull, or, type SQL, sql } from "drizzle-orm";

import { accounts, budgetTransactions } from "@/lib/db/domain-schema";

/**
 * Not a cleared hashed twin (the drop side of a reconcile or twin-import
 * pair). A cleared manual row without hash is a Bargeld flag and stays.
 */
export function notClearedHashedTwinClause(): SQL {
  return or(
    eq(budgetTransactions.cleared, false),
    isNull(budgetTransactions.importHash),
  ) as SQL;
}

/** Inbox list: legs + unsplit. Hide identity-with-legs (bank total) and hashed twins. */
export function inboxVisibleClause(): SQL {
  return and(
    notClearedHashedTwinClause(),
    sql`${budgetTransactions.splitRole} is distinct from 'identity'`,
  ) as SQL;
}

/** Depot / securities never belong in Istwerte or budget rollups. */
export function excludePortfolioAccountActualsClause(): SQL {
  return sql`not exists (
    select 1 from ${accounts}
    where ${accounts.id} = ${budgetTransactions.accountId}
      and ${accounts.accountType} = 'bank_portfolio'
  )`;
}

/** Listed Actuals: {@link inboxVisibleClause} and no depot account. */
export function budgetActualsVisibleClause(): SQL {
  return and(
    inboxVisibleClause(),
    excludePortfolioAccountActualsClause(),
  ) as SQL;
}

/**
 * `created_at` with microseconds, UTC, as text for keyset cursors.
 *
 * `Date.toISOString()` keeps milliseconds only. Rows from one insert share
 * one `now()`, so a cursor built from the truncated value matches none of
 * the remaining siblings on that date and they drop off the next page.
 */
export function budgetTransactionCreatedAtExactSql() {
  return sql<string>`to_char(${budgetTransactions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}
