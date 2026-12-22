import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import type { BudgetRulesAnalytics } from "@/lib/captain/budget/budget-rules-analytics-shared";
import {
  BUDGET_RULES_RECENT_DAYS,
  computeBudgetRulesAnalytics,
  computeBudgetRulesRecentAnalytics,
} from "@/lib/captain/budget/budget-rules-analytics-shared";
import { loadBudgetRules } from "@/lib/captain/budget/budget-rules-map";
import {
  type BudgetRuleCandidate,
  type BudgetRuleRow,
  findDuplicateBudgetRules,
} from "@/lib/captain/budget/budget-rules-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions-read";
import type { CaptainDb } from "@/lib/db";
import { budgetRules } from "@/lib/db/domain-schema";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

export async function touchBudgetRuleApplied(
  db: CaptainDb,
  userId: string,
  ruleId: string,
): Promise<void> {
  await touchBudgetRulesApplied(db, userId, [ruleId]);
}

/**
 * Analytics stamp only. Never fail Holen / bulk persist because two remotes
 * touched the same rule in parallel.
 */
export async function touchBudgetRulesApplied(
  db: CaptainDb,
  userId: string,
  ruleIds: readonly string[],
): Promise<void> {
  const ids = [...new Set(ruleIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return;
  try {
    await db
      .update(budgetRules)
      .set({ lastAppliedAt: new Date() })
      .where(and(inArray(budgetRules.id, ids), eq(budgetRules.userId, userId)));
  } catch (err) {
    logger.warn("budget_rules.touch_applied_failed", {
      userId: userId.slice(0, 8),
      ruleCount: ids.length,
      message: err instanceof Error ? err.message.slice(0, 180) : "error",
    });
  }
}

export async function getBudgetRules(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<BudgetRuleRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) =>
    loadBudgetRules(db, scope.filterUserIds),
  );
}

/** Rules of the ledger row owner. Never opens a session as another member. */
export async function getBudgetRulesForDataUser(
  actorUserId: string,
  dataUserId: string,
): Promise<BudgetRuleRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, {
    kind: "person",
    userId: dataUserId,
  });
  if (!scope.filterUserIds.includes(dataUserId)) return [];
  return withHouseholdLedgerDb(scope, (db) =>
    loadBudgetRules(db, [dataUserId]),
  );
}

export async function getBudgetRulesAnalytics(
  actorUserId: string,
  year: number,
  month: number,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<BudgetRulesAnalytics> {
  const prevMonth = month <= 1 ? 12 : month - 1;
  const prevYear = month <= 1 ? year - 1 : year;
  const [rules, currentTx, previousTx] = await Promise.all([
    getBudgetRules(actorUserId, personFilter),
    getBudgetTransactions(actorUserId, { year, month }, personFilter),
    getBudgetTransactions(
      actorUserId,
      {
        year: prevYear,
        month: prevMonth,
      },
      personFilter,
    ),
  ]);
  // One list spanning both months so pure compute can derive MoM hit-rate delta.
  return computeBudgetRulesAnalytics(
    rules,
    [...previousTx, ...currentTx],
    year,
    month,
  );
}

/**
 * Rules page status over the last 90 days ending `todayIso` (captain TZ).
 * Reads each calendar month the window touches, then cuts to the window.
 */
export async function getBudgetRulesRecentAnalytics(
  actorUserId: string,
  todayIso: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
  /** The same actor and filter's rules, when the caller already reads them. */
  loadedRules?: Promise<BudgetRuleRow[]>,
): Promise<BudgetRulesAnalytics> {
  // All bookings: the coverage line keeps to the 90-day window, the per-rule
  // counts cover all time (the same bookings a rule's details list).
  const [rules, transactions] = await Promise.all([
    loadedRules ?? getBudgetRules(actorUserId, personFilter),
    getBudgetTransactions(actorUserId, { unbounded: true }, personFilter),
  ]);
  return computeBudgetRulesRecentAnalytics(
    rules,
    transactions,
    todayIso,
    BUDGET_RULES_RECENT_DAYS,
  );
}

export async function findBudgetRuleDuplicates(
  actorUserId: string,
  candidate: BudgetRuleCandidate,
  excludeId?: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<BudgetRuleRow[]> {
  const rules = await getBudgetRules(actorUserId, personFilter);
  return findDuplicateBudgetRules(rules, candidate, excludeId);
}
