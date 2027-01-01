import "server-only";

import { and, eq, gte, or, type SQL, sql } from "drizzle-orm";

import { getAccountsSettings } from "@/lib/captain/accounts";
import { resolveBankAisSetupProgress } from "@/lib/captain/bank-ais/bank-ais-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { NON_REAL_BUDGET_IMPORT_PREFIXES } from "@/lib/captain/budget/budget-statement-activity-shared";
import { monthBucketClause } from "@/lib/captain/budget/budget-transactions-rollup";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  resolveCashLinked,
  resolveFleetAccountsLinked,
  resolveHasAnyAccount,
  resolveHasInvestmentAccount,
  resolveHasPortfolioAccount,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import { defaultHouseholdNameFromEmail } from "@/lib/captain/core/household-name-shared";
import { hasFleetData } from "@/lib/captain/fleet/fleet-state";
import {
  getCaptainDisplayIdentity,
  getCaptainProfile,
} from "@/lib/captain/profile";
import {
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { type CaptainDb, withUserDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import {
  accounts,
  bankAisConnections,
  btcWatchConnections,
  budgetRules,
  budgetTransactions,
  transactions,
} from "@/lib/db/domain-schema";
import type { HouseholdOverview } from "@/lib/household/household-shared";
import { getHouseholdOverview } from "@/lib/household/overview";

const RECENT_ACTIVITY_DAYS = 14;

async function currentBudgetPeriodForUser(
  userId: string,
): Promise<{ year: number; month: number }> {
  try {
    const profile = await getCaptainProfile(userId);
    return calendarPeriodInTimeZone(
      profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE,
    );
  } catch {
    return calendarPeriodInTimeZone(DEFAULT_CAPTAIN_TIMEZONE);
  }
}

function priorBudgetPeriod(
  year: number,
  month: number,
): {
  year: number;
  month: number;
} {
  return month === 1
    ? { year: year - 1, month: 12 }
    : { year, month: month - 1 };
}

function activitySinceDate(now: Date): string {
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - RECENT_ACTIVITY_DAYS);
  return since.toISOString().slice(0, 10);
}

async function queryOnboardingAccountFlags(
  db: CaptainDb,
  userId: string,
): Promise<{ accountType: string }[]> {
  return db
    .select({ accountType: accounts.accountType })
    .from(accounts)
    .where(eq(accounts.userId, userId));
}

/**
 * A booking of the captain's own: imported, synced, or entered by hand.
 * Demo, starter, legacy and reconcile rows stay out, and so do split legs,
 * since the booking they came from decides.
 */
export function realBudgetBookingClause(): SQL {
  const hash = sql`lower(btrim(coalesce(${budgetTransactions.importHash}, '')))`;
  return and(
    sql`${budgetTransactions.splitRole} is distinct from 'leg'`,
    ...NON_REAL_BUDGET_IMPORT_PREFIXES.map(
      (prefix) => sql`${hash} not like ${`${prefix}%`}`,
    ),
  ) as SQL;
}

async function queryRealBudgetBooking(
  db: CaptainDb,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: budgetTransactions.id })
    .from(budgetTransactions)
    .where(
      and(eq(budgetTransactions.userId, userId), realBudgetBookingClause()),
    )
    .limit(1);

  return row != null;
}

/**
 * True once there is an account or a real booking. Empty starter accounts
 * count too when Ops hands them out, which is off by default.
 */
export async function hasFirstRealTask(userId: string): Promise<boolean> {
  return withUserDb(userId, async (db) => {
    const flags = await queryOnboardingAccountFlags(db, userId);
    return flags.length > 0 || (await queryRealBudgetBooking(db, userId));
  });
}

async function queryAnyBudgetTransaction(
  db: CaptainDb,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: budgetTransactions.id })
    .from(budgetTransactions)
    .where(eq(budgetTransactions.userId, userId))
    .limit(1);

  return row != null;
}

async function queryBudgetRulesForUser(
  db: CaptainDb,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: budgetRules.id })
    .from(budgetRules)
    .where(eq(budgetRules.userId, userId))
    .limit(1);

  return row != null;
}

async function queryRecentActualsForUser(
  db: CaptainDb,
  userId: string,
  year: number,
  month: number,
): Promise<boolean> {
  const prior = priorBudgetPeriod(year, month);
  const [row] = await db
    .select({ id: budgetTransactions.id })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        or(
          monthBucketClause(year, month),
          monthBucketClause(prior.year, prior.month),
        ),
      ),
    )
    .limit(1);

  return row != null;
}

async function queryRecentBudgetActivityForUser(
  db: CaptainDb,
  userId: string,
  sinceDate: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: budgetTransactions.id })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        gte(budgetTransactions.date, sinceDate),
      ),
    )
    .limit(1);

  return row != null;
}

function hasHouseholdActivity(
  rows: Awaited<ReturnType<typeof getBudgetRows>>,
  hasTransactions: boolean,
): boolean {
  if (hasTransactions) return true;
  return rows.some((row) => row.planned > 0 || row.actual > 0);
}

async function queryRecentLogbookActivity(
  db: CaptainDb,
  userId: string,
  sinceDate: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        gte(transactions.transactionDate, sinceDate),
      ),
    )
    .limit(1);

  return row != null;
}

/** Consent · assign · first fetch ticks for Einrichten. */
async function queryOpenBankingSetupProgressForUser(
  db: CaptainDb,
  userId: string,
) {
  const rows = await db
    .select({
      status: bankAisConnections.status,
      accountId: bankAisConnections.accountId,
      lastError: bankAisConnections.lastError,
      lastSyncedAt: bankAisConnections.lastSyncedAt,
    })
    .from(bankAisConnections)
    .where(
      and(
        eq(bankAisConnections.userId, userId),
        eq(bankAisConnections.status, "linked"),
      ),
    );

  return resolveBankAisSetupProgress(
    rows.map((row) => ({
      status: row.status,
      accountId: row.accountId,
      lastError: row.lastError,
      lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    })),
  );
}

/** True when captain has linked a watch-only xpub (active or error, not disconnected). */
async function queryBtcWatchConnectedForUser(
  db: CaptainDb,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: btcWatchConnections.id })
    .from(btcWatchConnections)
    .where(
      and(
        eq(btcWatchConnections.userId, userId),
        or(
          eq(btcWatchConnections.status, "active"),
          eq(btcWatchConnections.status, "error"),
        ),
      ),
    )
    .limit(1);

  return row != null;
}

function hasBudgetPlanFromRows(
  rows: Awaited<ReturnType<typeof getBudgetRows>>,
): boolean {
  return rows.some((row) => row.planned > 0);
}

/**
 * One household overview per snapshot: the family step and the household name
 * both read it. A failed read counts as no household.
 */
function onboardingHouseholdOverview(
  userId: string,
  preload?: FamilyWealthOnboardingPreload,
): Promise<HouseholdOverview | null> {
  if (preload?.householdOverview !== undefined) {
    return Promise.resolve(preload.householdOverview);
  }
  return getHouseholdOverview(userId).catch(() => null);
}

/** Second member or pending invite = family onboarding step done. */
async function hasFamilyMemberForUser(
  householdOverview: Promise<HouseholdOverview | null>,
): Promise<boolean> {
  const overview = await householdOverview;
  if (!overview) return false;
  return overview.memberCount > 1 || overview.pendingInviteCount > 0;
}

async function householdNameFieldsForUser(
  userId: string,
  householdOverview: Promise<HouseholdOverview | null>,
): Promise<{
  householdName: string | null;
  suggestedHouseholdName: string;
}> {
  const [overview, identity] = await Promise.all([
    householdOverview,
    getCaptainDisplayIdentity(userId).catch(() => null),
  ]);
  return {
    householdName: overview?.name?.trim() || null,
    suggestedHouseholdName: defaultHouseholdNameFromEmail(
      identity?.email ?? null,
    ),
  };
}

/**
 * True once core setup was stamped complete. Read so a stricter step does
 * not reopen a finished setup (2026-12-21). A failed read counts as not done.
 */
async function querySetupCoreCompletedForUser(
  db: CaptainDb,
  userId: string,
): Promise<boolean> {
  try {
    const [row] = await db
      .select({ at: userSettings.setupCoreCompletedAt })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return row?.at != null;
  } catch {
    return false;
  }
}

export type FamilyWealthOnboardingPreload = {
  hasPortfolio?: boolean;
  cashOnHand?: number;
  budgetRows?: BudgetEntryRow[];
  /**
   * The page's own overview (`null`: no household), so one Übersicht load
   * reads it once. Left out, the snapshot reads it itself.
   */
  householdOverview?: HouseholdOverview | null;
};

/** Server snapshot for progressive family-wealth onboarding on Bridge. */
export async function getFamilyWealthOnboardingSnapshot(
  userId: string,
  preload?: FamilyWealthOnboardingPreload,
): Promise<FamilyWealthOnboardingSnapshot> {
  const householdOverview = onboardingHouseholdOverview(userId, preload);
  const { year, month } = await currentBudgetPeriodForUser(userId);
  const now = new Date();
  const sinceDate = activitySinceDate(now);

  // Batch all 10 user-scoped table reads into ONE `withUserDb` transaction
  // (avoids 10 separate BEGIN/set_config/COMMIT tx roundtrips on a max=3 pool).
  const [fleetLive, rows, tenantFlags, hasFamilyMember, nameFields] =
    await Promise.all([
      preload?.hasPortfolio != null
        ? Promise.resolve(preload.hasPortfolio)
        : hasFleetData(userId),
      preload?.budgetRows ?? getBudgetRows(userId),
      withUserDb(userId, async (db) => {
        const [
          hasTransactions,
          hasRealBooking,
          hasRules,
          hasActuals,
          hasBudgetActivity,
          accountFlags,
          logbookActive,
          hasBtcWatch,
          openBanking,
          setupCoreCompleted,
        ] = await Promise.all([
          queryAnyBudgetTransaction(db, userId),
          queryRealBudgetBooking(db, userId),
          queryBudgetRulesForUser(db, userId),
          queryRecentActualsForUser(db, userId, year, month),
          queryRecentBudgetActivityForUser(db, userId, sinceDate),
          queryOnboardingAccountFlags(db, userId),
          queryRecentLogbookActivity(db, userId, sinceDate),
          queryBtcWatchConnectedForUser(db, userId),
          queryOpenBankingSetupProgressForUser(db, userId),
          querySetupCoreCompletedForUser(db, userId),
        ]);
        return {
          hasTransactions,
          hasRealBooking,
          hasRules,
          hasActuals,
          hasBudgetActivity,
          accountFlags,
          logbookActive,
          hasBtcWatch,
          openBanking,
          setupCoreCompleted,
        };
      }),
      hasFamilyMemberForUser(householdOverview),
      householdNameFieldsForUser(userId, householdOverview),
    ]);

  const {
    hasTransactions,
    hasRealBooking,
    hasRules,
    hasActuals,
    hasBudgetActivity,
    accountFlags,
    logbookActive,
    hasBtcWatch,
    openBanking,
    setupCoreCompleted,
  } = tenantFlags;

  const cashOnHand = preload?.cashOnHand ?? 0;

  return {
    hasPortfolio: fleetLive,
    hasHousehold: hasHouseholdActivity(rows, hasTransactions),
    hasRealBooking,
    hasAnyAccount: resolveHasAnyAccount(accountFlags),
    hasPortfolioAccount: resolveHasPortfolioAccount(accountFlags),
    hasInvestmentAccount: resolveHasInvestmentAccount(accountFlags),
    setupCoreCompleted,
    hasCashLinked: resolveCashLinked([], cashOnHand),
    hasBudgetRules: hasRules,
    hasRecentActuals: hasActuals,
    hasFleetPositions: resolveFleetAccountsLinked(
      accountFlags.map((account) => ({
        accountType: account.accountType,
        positionCount: 0,
        transactionCount: 0,
      })),
    ),
    hasRecentActivity: logbookActive || hasBudgetActivity,
    hasBtcWatchConnected: hasBtcWatch,
    hasOpenBankingConnected: openBanking.connected,
    hasOpenBankingMapped: openBanking.mapped,
    hasOpenBankingSynced: openBanking.synced,
    hasFamilyMember,
    hasBudgetPlan: hasBudgetPlanFromRows(rows),
    householdName: nameFields.householdName,
    suggestedHouseholdName: nameFields.suggestedHouseholdName,
    year,
    month,
  };
}

/**
 * Lightweight snapshot for header / sidebar Getting started chrome.
 * hasRealBooking matches the full snapshot so the ring and Einrichten
 * agree on the first booking. hasHousehold stays the broader activity flag.
 */
export async function getFamilyWealthSetupSnapshot(
  userId: string,
): Promise<FamilyWealthOnboardingSnapshot> {
  const householdOverview = onboardingHouseholdOverview(userId);
  const [
    { year, month },
    fleetLive,
    tenantFlags,
    accounts,
    hasFamilyMember,
    budgetRows,
    nameFields,
  ] = await Promise.all([
    // The period only labels the result; no read below needs it.
    currentBudgetPeriodForUser(userId),
    hasFleetData(userId),
    withUserDb(userId, async (db) => {
      const [hasTransactions, hasRealBooking, hasBtcWatch, openBanking] =
        await Promise.all([
          queryAnyBudgetTransaction(db, userId),
          queryRealBudgetBooking(db, userId),
          queryBtcWatchConnectedForUser(db, userId),
          queryOpenBankingSetupProgressForUser(db, userId),
        ]);
      return { hasTransactions, hasRealBooking, hasBtcWatch, openBanking };
    }),
    getAccountsSettings(userId),
    hasFamilyMemberForUser(householdOverview),
    getBudgetRows(userId),
    householdNameFieldsForUser(userId, householdOverview),
  ]);

  const { hasTransactions, hasRealBooking, hasBtcWatch, openBanking } =
    tenantFlags;

  const cashOnHand = accounts.reduce(
    (sum, row) => sum + (row.cashValue > 0 ? row.cashValue : 0),
    0,
  );

  return {
    hasPortfolio: fleetLive,
    hasHousehold: hasHouseholdActivity(budgetRows, hasTransactions),
    hasRealBooking,
    hasAnyAccount: resolveHasAnyAccount(accounts),
    hasPortfolioAccount: resolveHasPortfolioAccount(accounts),
    // The captain's own accounts, as the page snapshot reads them: the two
    // must agree on „Depot hinzugefügt“ (2026-12-22). `setupCoreCompleted`
    // comes from the caller, which already holds the setup prefs.
    hasInvestmentAccount: resolveHasInvestmentAccount(
      accounts.filter((account) => (account.userId ?? userId) === userId),
    ),
    hasCashLinked: resolveCashLinked(accounts, cashOnHand),
    hasBudgetRules: false,
    hasRecentActuals: hasTransactions,
    hasFleetPositions: resolveFleetAccountsLinked(accounts),
    hasRecentActivity: hasTransactions || fleetLive,
    hasBtcWatchConnected: hasBtcWatch,
    hasOpenBankingConnected: openBanking.connected,
    hasOpenBankingMapped: openBanking.mapped,
    hasOpenBankingSynced: openBanking.synced,
    hasFamilyMember,
    hasBudgetPlan: hasBudgetPlanFromRows(budgetRows),
    householdName: nameFields.householdName,
    suggestedHouseholdName: nameFields.suggestedHouseholdName,
    year,
    month,
  };
}
