import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { canActorClearOwnCaptainData } from "@/lib/captain/profile/data-danger-shared";
import { withUserDb } from "@/lib/db";
import {
  accountStatements,
  accounts,
  aumSnapshots,
  btcWatchConnections,
  budgetEntries,
  budgetRules,
  budgetTransactions,
  closedPositionsLegacy,
  dividendsLegacy,
  holdings,
  householdContracts,
  importJobs,
  transactions,
} from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
} from "@/lib/household/ledger-scope";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

export type ClearBudgetResult = {
  budgetTransactions: number;
  budgetEntries: number;
  budgetRules: number;
  accountStatements: number;
  householdContracts: number;
};

export type ClearPortfolioResult = {
  transactions: number;
  holdings: number;
  closedPositions: number;
  dividends: number;
  aumSnapshots: number;
  importJobs: number;
  btcWatchConnections: number;
};

export type DataClearErrorCode = "NOT_DATA_OWNER";

export class DataClearError extends Error {
  readonly code: DataClearErrorCode;

  constructor(code: DataClearErrorCode, message: string) {
    super(message);
    this.name = "DataClearError";
    this.code = code;
  }
}

/**
 * Wipes apply to the actor’s own user_id rows only — never remapped onto the
 * household owner. Invited members stay blocked while other surfaces still
 * show the owner’s books (false “cleared” on shared numbers).
 */
export async function assertCanClearOwnCaptainData(
  actorUserId: string,
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, { kind: "me" });
  assertLedgerWriteUserId(scope);
  if (
    !canActorClearOwnCaptainData({ isInvitedMember: scope.isInvitedMember })
  ) {
    throw new DataClearError(
      "NOT_DATA_OWNER",
      "Only the household owner can clear shared budget and portfolio data. Ask the owner, or clear data on your own account after leaving.",
    );
  }
}

export function mapDataClearError(error: unknown): {
  status: number;
  message: string;
  code?: DataClearErrorCode | "RATE_LIMITED" | "INTERNAL_ERROR";
} {
  if (error instanceof HouseholdWriteAccessError) {
    return {
      status: 403,
      message: error.message,
      code: "NOT_DATA_OWNER",
    };
  }
  if (error instanceof DataClearError) {
    return {
      status: error.code === "NOT_DATA_OWNER" ? 403 : 400,
      message: error.message,
      code: error.code,
    };
  }
  if (error instanceof Error && error.message.includes("Rate limit")) {
    return {
      status: 429,
      message: error.message,
      code: "RATE_LIMITED",
    };
  }
  return {
    status: 500,
    message: error instanceof Error ? error.message : "Could not clear data.",
    code: "INTERNAL_ERROR",
  };
}

/**
 * Wipe plan + actuals for the signed-in captain (own user_id rows only).
 * Keeps accounts, bank connections, and custom household categories.
 */
export async function clearCaptainBudgetData(
  userId: string,
): Promise<ClearBudgetResult> {
  await assertCanClearOwnCaptainData(userId);

  const result = await withUserDb(userId, async (db) => {
    const [[txCount], [entryCount], [ruleCount], [stmtCount], [contractCount]] =
      await Promise.all([
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(budgetTransactions)
          .where(eq(budgetTransactions.userId, userId)),
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(budgetEntries)
          .where(eq(budgetEntries.userId, userId)),
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(budgetRules)
          .where(eq(budgetRules.userId, userId)),
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(accountStatements)
          .where(eq(accountStatements.userId, userId)),
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(householdContracts)
          .where(eq(householdContracts.userId, userId)),
      ]);

    // transactions reference account_statements — clear children first
    await db
      .delete(budgetTransactions)
      .where(eq(budgetTransactions.userId, userId));
    await db
      .delete(accountStatements)
      .where(eq(accountStatements.userId, userId));
    await db.delete(budgetRules).where(eq(budgetRules.userId, userId));
    await db.delete(budgetEntries).where(eq(budgetEntries.userId, userId));
    await db
      .delete(householdContracts)
      .where(eq(householdContracts.userId, userId));

    return {
      budgetTransactions: txCount?.n ?? 0,
      budgetEntries: entryCount?.n ?? 0,
      budgetRules: ruleCount?.n ?? 0,
      accountStatements: stmtCount?.n ?? 0,
      householdContracts: contractCount?.n ?? 0,
    };
  });

  await recordStaffDomainMutation({
    actorUserId: userId,
    action: "data.clear.budget",
    entityType: "user",
    entityId: userId,
    metadata: {
      budgetTransactions: result.budgetTransactions,
      budgetEntries: result.budgetEntries,
      budgetRules: result.budgetRules,
      accountStatements: result.accountStatements,
      writeUserId: userId,
    },
  });
  return result;
}

/**
 * Wipe depot activity for the signed-in captain (own user_id rows only).
 * Keeps account shells empty; disconnects Bitcoin watch so Fleet stays clean.
 */
export async function clearCaptainPortfolioData(
  userId: string,
): Promise<ClearPortfolioResult> {
  await assertCanClearOwnCaptainData(userId);

  const result = await withUserDb(userId, async (db) => {
    const [
      [txCount],
      [holdingCount],
      [closedCount],
      [divCount],
      [aumCount],
      [importCount],
      [btcCount],
    ] = await Promise.all([
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(transactions)
        .where(eq(transactions.userId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(holdings)
        .where(eq(holdings.userId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(closedPositionsLegacy)
        .where(eq(closedPositionsLegacy.userId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(dividendsLegacy)
        .where(eq(dividendsLegacy.userId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(aumSnapshots)
        .where(eq(aumSnapshots.userId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(importJobs)
        .where(eq(importJobs.userId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(btcWatchConnections)
        .where(eq(btcWatchConnections.userId, userId)),
    ]);

    await db.delete(transactions).where(eq(transactions.userId, userId));
    await db.delete(holdings).where(eq(holdings.userId, userId));
    await db
      .delete(closedPositionsLegacy)
      .where(eq(closedPositionsLegacy.userId, userId));
    await db.delete(dividendsLegacy).where(eq(dividendsLegacy.userId, userId));
    await db.delete(aumSnapshots).where(eq(aumSnapshots.userId, userId));
    await db.delete(importJobs).where(eq(importJobs.userId, userId));

    // Drop encrypted zpubs + watch state so Fleet does not keep live BTC after wipe
    await db
      .delete(btcWatchConnections)
      .where(eq(btcWatchConnections.userId, userId));
    await db
      .update(accounts)
      .set({ connectionStatus: "manual", updatedAt: new Date() })
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.accountType, "btc_wallet"),
        ),
      );

    return {
      transactions: txCount?.n ?? 0,
      holdings: holdingCount?.n ?? 0,
      closedPositions: closedCount?.n ?? 0,
      dividends: divCount?.n ?? 0,
      aumSnapshots: aumCount?.n ?? 0,
      importJobs: importCount?.n ?? 0,
      btcWatchConnections: btcCount?.n ?? 0,
    };
  });

  await recordStaffDomainMutation({
    actorUserId: userId,
    action: "data.clear.portfolio",
    entityType: "user",
    entityId: userId,
    metadata: {
      transactions: result.transactions,
      holdings: result.holdings,
      closedPositions: result.closedPositions,
      dividends: result.dividends,
      aumSnapshots: result.aumSnapshots,
      importJobs: result.importJobs,
      btcWatchConnections: result.btcWatchConnections,
      writeUserId: userId,
    },
  });
  return result;
}
