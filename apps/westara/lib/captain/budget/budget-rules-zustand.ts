import "server-only";

import { eq } from "drizzle-orm";

import { cfoPackTodayIso } from "@/lib/captain/ai/cfo-pack-shared";
import { groupExactDuplicateBudgetRules } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import { getBudgetRulesForDataUser } from "@/lib/captain/budget/budget-rules";
import {
  budgetRulesAssistantOwnerId,
  countMatchOrderChanges,
} from "@/lib/captain/budget/budget-rules-match-order-shared";
import {
  type BudgetRulesZustandBooking,
  type BudgetRulesZustandSnapshot,
  exactDuplicateRuleIds,
  isBudgetRuleUnused,
  scoreBudgetRulesZustand,
  zustandSuggestionsEnabled,
} from "@/lib/captain/budget/budget-rules-zustand-shared";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { getCaptainProfile } from "@/lib/captain/profile";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

const bookingSelect = {
  id: budgetTransactions.id,
  accountId: budgetTransactions.accountId,
  date: budgetTransactions.date,
  payee: budgetTransactions.payee,
  bankPayee: budgetTransactions.bankPayee,
  amount: budgetTransactions.amount,
  flow: budgetTransactions.flow,
  category: budgetTransactions.category,
  splitRole: budgetTransactions.splitRole,
} as const;

function emptySnapshot(ownerId: string): BudgetRulesZustandSnapshot {
  return {
    ownerId,
    scored: 0,
    ruleAgrees: 0,
    categorizedWithout: 0,
    autoCount: 0,
    pct: null,
    duplicateGroupCount: 0,
    duplicateRuleIds: [],
    unusedRuleIds: [],
    ownerRuleIds: [],
    ownerRuleCount: 0,
    suggestionsEnabled: false,
    canWrite: false,
  };
}

export type BudgetRulesAssistantState = {
  zustand: BudgetRulesZustandSnapshot;
  matchOrder: { ownerId: string; count: number };
};

/**
 * Zustand panel and D2 match-order preview for one owner. One read of the
 * owner's rules and bookings feeds both: match order looks at every booking,
 * the Zustand score keeps to its window itself.
 */
export async function loadBudgetRulesAssistantState(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  preloaded?: {
    timezone?: string;
  },
): Promise<BudgetRulesAssistantState> {
  const ownerId = budgetRulesAssistantOwnerId(actorUserId, personFilter);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (!scope.filterUserIds.includes(ownerId)) {
    return {
      zustand: emptySnapshot(actorUserId),
      matchOrder: { ownerId: actorUserId, count: 0 },
    };
  }

  const [timezone, rules, rows] = await Promise.all([
    preloaded?.timezone != null
      ? Promise.resolve(preloaded.timezone)
      : getCaptainProfile(actorUserId).then((profile) => profile.timezone),
    getBudgetRulesForDataUser(actorUserId, ownerId),
    withHouseholdLedgerDb(scope, async (db) => {
      const selected = await db
        .select(bookingSelect)
        .from(budgetTransactions)
        .where(eq(budgetTransactions.userId, ownerId));
      return revealBudgetTransactionRows(selected);
    }),
  ]);
  const today = cfoPackTodayIso(new Date(), timezone);
  const bookings: BudgetRulesZustandBooking[] = rows.map((row) => ({
    date: String(row.date),
    payee: row.payee ?? "",
    bankPayee: row.bankPayee,
    amount: Math.abs(Number(row.amount) || 0),
    flow: row.flow === "income" ? "income" : "expense",
    category: row.category,
    splitRole:
      row.splitRole === "identity" || row.splitRole === "leg"
        ? row.splitRole
        : null,
  }));
  const score = scoreBudgetRulesZustand({ rules, today, bookings });
  const now = new Date();
  return {
    zustand: {
      ownerId,
      ...score,
      duplicateGroupCount: groupExactDuplicateBudgetRules(rules).length,
      duplicateRuleIds: exactDuplicateRuleIds(rules),
      unusedRuleIds: rules
        .filter((rule) => isBudgetRuleUnused(rule, now))
        .map((rule) => rule.id),
      ownerRuleIds: rules.map((rule) => rule.id),
      ownerRuleCount: rules.length,
      suggestionsEnabled: zustandSuggestionsEnabled(
        scope.filterUserIds,
        ownerId,
      ),
      canWrite: canWriteHouseholdLedgerRow({
        actorUserId,
        actorRole: scope.role,
        rowUserId: ownerId,
        filter: personFilter,
      }),
    },
    matchOrder: { ownerId, count: countMatchOrderChanges(rules, bookings) },
  };
}
