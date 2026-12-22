import "server-only";

import { and, eq } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  armedAtmDestinationAccountId,
  assertEligibleCashTin,
  cashApplyPostRows,
  postMatchedCashWithdrawalTransfers,
} from "@/lib/captain/budget/budget-cash-withdrawal";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  budgetFlowForCategory,
  isAllowedBudgetCategory,
  isBudgetAccountTransferCategory,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { loadBudgetCustomCategoriesFromDb } from "@/lib/captain/budget/budget-custom-categories";
import {
  findRuleConflicts,
  normalizeRulePattern,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import { assertLoanInstallmentContract } from "@/lib/captain/budget/budget-rule-linked-contract";
import {
  type BudgetRuleApplyChange,
  type BudgetRuleApplyPlanItem,
  planBudgetRulesApply,
  planItemToApplyChange,
  serializeApplyPlanByRule,
} from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import {
  loadBudgetRules,
  mapRuleRow,
  num,
} from "@/lib/captain/budget/budget-rules-map";
import { touchBudgetRuleApplied } from "@/lib/captain/budget/budget-rules-read";
import {
  type BudgetRuleCandidate,
  type BudgetRuleRow,
  filterTransactionsByApplyDateRange,
  findDuplicateBudgetRules,
  normalizeBudgetRuleDisplayPayee,
  normalizePayeeNeedle,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  throwRuleDuplicateAfterUniqueViolation,
  type UniqueRuleRace,
} from "@/lib/captain/budget/budget-rules-write";
import { budgetSplitRoleOf } from "@/lib/captain/budget/budget-split-shared";
import { rollupForTransactionChange } from "@/lib/captain/budget/budget-transactions-rollup";
import { resolvedRuleLinkedContractId } from "@/lib/captain/contracts/loan-obligation-links-shared";
import {
  loadAccountBookHouseholdIdMap,
  revealBudgetTransactionRows,
  sealBudgetBookFields,
} from "@/lib/captain/crypto/household-envelope";
import type { CaptainDb } from "@/lib/db";
import { budgetRules, budgetTransactions } from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import type {
  BudgetRulePatchInput,
  BudgetRulesApplyBulkInput,
} from "@/lib/validations";

export {
  applyBudgetRulesToBankCsvRows,
  applyBudgetRulesToCreateInput,
  applyBudgetRulesToCreateInputs,
  testBudgetRule,
} from "@/lib/captain/budget/budget-rules-apply";
export {
  findBudgetRuleDuplicates,
  getBudgetRules,
  getBudgetRulesAnalytics,
  getBudgetRulesForDataUser,
  getBudgetRulesRecentAnalytics,
  touchBudgetRuleApplied,
  touchBudgetRulesApplied,
} from "@/lib/captain/budget/budget-rules-read";
export {
  createBudgetRule,
  deleteBudgetRule,
  reorderBudgetRules,
} from "@/lib/captain/budget/budget-rules-write";

export async function updateBudgetRule(
  actorUserId: string,
  id: string,
  patch: BudgetRulePatchInput,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{ row: BudgetRuleRow; duplicates: BudgetRuleRow[] } | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  let rowOwnerId: string | null = null;
  let uniqueRace: UniqueRuleRace | null = null;
  let result: { row: BudgetRuleRow; duplicates: BudgetRuleRow[] } | null;
  try {
    result = await withHouseholdLedgerWrite(scope, async (db) => {
      const [current] = await db
        .select()
        .from(budgetRules)
        .where(
          and(
            eq(budgetRules.id, id),
            ledgerUserIdPredicate(budgetRules.userId, scope.filterUserIds),
          ),
        )
        .limit(1);
      if (!current) return null;
      if (
        !canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: current.userId,
          filter: scope.filter,
        })
      ) {
        throw new HouseholdWriteAccessError();
      }
      const userId = current.userId;
      rowOwnerId = userId;
      const custom = await loadBudgetCustomCategoriesFromDb(db, userId);

      const currentFlow: "income" | "expense" =
        current.flow === "income" ? "income" : "expense";

      // Resolve next flow/category together so category↔flow stay consistent.
      let nextFlow: "income" | "expense" = currentFlow;
      if (patch.flow != null) {
        nextFlow = patch.flow;
      } else if (patch.category != null) {
        nextFlow = budgetFlowForCategory(patch.category);
      }

      const nextCategory =
        patch.category != null
          ? normalizeBudgetCategory(patch.category, nextFlow)
          : current.category;

      if (!isAllowedBudgetCategory(nextCategory, nextFlow, custom)) {
        throw new DomainError("INVALID_CATEGORY");
      }

      const nextAmountMin =
        patch.amountMin !== undefined
          ? (patch.amountMin ?? null)
          : num(current.amountMin);
      const nextAmountMax =
        patch.amountMax !== undefined
          ? (patch.amountMax ?? null)
          : num(current.amountMax);
      if (
        nextAmountMin != null &&
        nextAmountMax != null &&
        nextAmountMin > nextAmountMax
      ) {
        throw new DomainError("INVALID_AMOUNT_RANGE");
      }

      const nextPayee =
        patch.payeeContains != null
          ? normalizePayeeNeedle(patch.payeeContains)
          : current.payeeContains;
      if (!nextPayee) throw new DomainError("INVALID_PAYEE");

      const cashNeedle = isCashWithdrawalRuleNeedle(nextPayee);
      const wasCash = isCashWithdrawalRuleNeedle(current.payeeContains);
      const transfer = isBudgetAccountTransferCategory(nextCategory);
      if (wasCash && !cashNeedle && transfer) {
        throw new DomainError("INVALID_CASH_DESTINATION", {
          message: "Choose a manual cash account for this withdrawal",
        });
      }
      if (patch.destinationAccountId && !cashNeedle) {
        throw new DomainError("INVALID_CASH_DESTINATION", {
          message: "Choose a manual cash account for this withdrawal",
        });
      }
      const requestedDestination =
        patch.destinationAccountId !== undefined
          ? patch.destinationAccountId
          : (current.destinationAccountId ?? null);
      const nextDestination = await armedAtmDestinationAccountId(db, userId, {
        payeeContains: nextPayee,
        category: nextCategory,
        destinationAccountId:
          cashNeedle && transfer ? requestedDestination : null,
      });
      if (
        nextDestination &&
        nextDestination === requestedDestination &&
        cashNeedle &&
        transfer
      ) {
        await assertEligibleCashTin(
          db,
          userId,
          nextDestination,
          patch.hostAccountIds ?? [],
        );
      }

      const nextLinkedContractId = resolvedRuleLinkedContractId({
        category: nextCategory,
        linkedContractId:
          patch.linkedContractId !== undefined
            ? patch.linkedContractId
            : (current.linkedContractId ?? null),
      });
      if (nextLinkedContractId) {
        await assertLoanInstallmentContract(db, nextLinkedContractId);
      }

      const candidate: BudgetRuleCandidate = {
        id,
        payeeContains: nextPayee,
        amountMin: nextAmountMin,
        amountMax: nextAmountMax,
        category: nextCategory,
        flow: nextFlow,
      };
      const existing = await loadBudgetRules(db, [userId]);
      const conflicts = findRuleConflicts(existing, candidate, id);
      const duplicates = findDuplicateBudgetRules(existing, candidate, id);
      const exact = conflicts.exact[0];
      if (exact) {
        throw new DomainError("RULE_DUPLICATE", {
          httpStatus: 409,
          details: { existingRuleId: exact.id },
        });
      }

      const nextNormalizedPattern = normalizeRulePattern(nextPayee) || null;

      try {
        const [row] = await db
          .update(budgetRules)
          .set({
            ...(patch.payeeContains != null
              ? { payeeContains: nextPayee }
              : {}),
            ...(patch.amountMin !== undefined
              ? {
                  amountMin:
                    nextAmountMin != null ? String(nextAmountMin) : null,
                }
              : {}),
            ...(patch.amountMax !== undefined
              ? {
                  amountMax:
                    nextAmountMax != null ? String(nextAmountMax) : null,
                }
              : {}),
            ...(patch.displayPayee !== undefined
              ? {
                  displayPayee: normalizeBudgetRuleDisplayPayee(
                    patch.displayPayee,
                  ),
                }
              : {}),
            destinationAccountId: nextDestination,
            linkedContractId: nextLinkedContractId,
            ...(patch.category != null || patch.flow != null
              ? { category: nextCategory, flow: nextFlow }
              : {}),
            ...(patch.priority != null ? { priority: patch.priority } : {}),
            ...(patch.payeeContains != null ||
            patch.flow != null ||
            patch.category != null
              ? { normalizedPattern: nextNormalizedPattern }
              : {}),
          })
          .where(and(eq(budgetRules.id, id), eq(budgetRules.userId, userId)))
          .returning();

        return row ? { row: mapRuleRow(row), duplicates } : null;
      } catch (err) {
        if (isPostgresUniqueViolation(err) && nextNormalizedPattern) {
          // Do not query `db`. Postgres has aborted this transaction (25P02).
          uniqueRace = {
            userId,
            candidate,
            excludeId: id,
            loaded: existing,
          };
        }
        throw err;
      }
    });
  } catch (err) {
    if (uniqueRace && isPostgresUniqueViolation(err)) {
      await throwRuleDuplicateAfterUniqueViolation(scope, uniqueRace);
    }
    throw err;
  }

  if (result) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_rule.update",
      entityType: "budget_rule",
      entityId: result.row.id,
      metadata: {
        category: result.row.category,
        flow: result.row.flow,
        priority: result.row.priority,
        dataUserId: rowOwnerId,
      },
    });
  }
  return result;
}

export type ApplyBudgetRuleToPastOptions = {
  /** When set, only update these transaction ids (must still match the rule). */
  transactionIds?: readonly string[];
  fromDate?: string;
  toDate?: string;
};

/** Apply a saved rule's category/flow to past transactions that match it.
 * Updates rollups. Returns counts of how many were matched and actually changed.
 */
export async function applyBudgetRuleToPastTransactions(
  actorUserId: string,
  ruleId: string,
  options: ApplyBudgetRuleToPastOptions = {},
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{
  updated: number;
  matched: number;
  changes: BudgetRuleApplyChange[];
}> {
  const bulk = await applyBudgetRulesBulk(
    actorUserId,
    {
      ruleIds: [ruleId],
      transactionIds: options.transactionIds
        ? [...options.transactionIds]
        : undefined,
      fromDate: options.fromDate,
      toDate: options.toDate,
      dryRun: false,
    },
    personFilter,
  );
  return {
    updated: bulk.updated,
    matched: bulk.matched,
    changes: bulk.changes ?? [],
  };
}

export type ApplyBudgetRulesBulkResult = {
  updated: number;
  matched: number;
  skipped: number;
  byRule: { ruleId: string; count: number }[];
  proposed?: BudgetRuleApplyPlanItem[];
  totalProposed?: number;
  /** Present after a successful write — for client undo. */
  changes?: BudgetRuleApplyChange[];
};

const APPLY_BULK_PREVIEW_DEFAULT = 100;

/**
 * Priority-aware bulk apply (or dry-run plan) across selected rules.
 * Each transaction is assigned at most one winning rule.
 */
export async function applyBudgetRulesBulk(
  actorUserId: string,
  input: BudgetRulesApplyBulkInput,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<ApplyBudgetRulesBulkResult> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const dryRun = input.dryRun === true;
  const previewLimit = input.limit ?? APPLY_BULK_PREVIEW_DEFAULT;

  const applyRules = async (db: CaptainDb) => {
    const allRules = await loadBudgetRules(db, [userId]);
    const rules =
      input.ruleIds != null && input.ruleIds.length > 0
        ? allRules.filter((rule) => input.ruleIds?.includes(rule.id))
        : allRules;

    if (rules.length === 0) {
      return {
        updated: 0,
        matched: 0,
        skipped: 0,
        byRule: [],
        proposed: dryRun ? [] : undefined,
        totalProposed: dryRun ? 0 : undefined,
        changes: dryRun ? undefined : [],
      };
    }

    const txRows = await revealBudgetTransactionRows(
      await db
        .select()
        .from(budgetTransactions)
        .where(eq(budgetTransactions.userId, userId)),
    );

    const mapped = filterTransactionsByApplyDateRange(
      txRows.map((row) => ({
        id: row.id,
        date: String(row.date),
        payee: row.payee,
        amount: num(row.amount) ?? 0,
        flow: (row.flow === "income" ? "income" : "expense") as
          | "income"
          | "expense",
        category: row.category,
        bankPayee: row.bankPayee ?? null,
        splitRole: budgetSplitRoleOf(row.splitRole),
      })),
      input.fromDate && input.toDate
        ? { fromDate: input.fromDate, toDate: input.toDate }
        : null,
    );

    const fullPlan = planBudgetRulesApply(rules, mapped, {
      ruleIds: rules.map((r) => r.id),
      onlyMismatches: true,
    });

    let workItems = fullPlan.items;
    if (input.transactionIds != null && input.transactionIds.length > 0) {
      const allow = new Set(input.transactionIds);
      workItems = fullPlan.items.filter((item) =>
        allow.has(item.transactionId),
      );
    }

    if (dryRun) {
      const dryByRule = new Map<string, number>();
      for (const item of workItems) {
        dryByRule.set(item.ruleId, (dryByRule.get(item.ruleId) ?? 0) + 1);
      }
      return {
        updated: 0,
        matched: workItems.length,
        skipped: 0,
        byRule: serializeApplyPlanByRule(dryByRule),
        proposed: workItems.slice(0, previewLimit),
        totalProposed: workItems.length,
      };
    }

    const beforeById = new Map(
      mapped.map((tx) => [
        tx.id,
        { date: tx.date, category: tx.category, flow: tx.flow },
      ]),
    );

    let updated = 0;
    const byRuleCounts = new Map<string, number>();
    const touchedRules = new Set<string>();
    const changes: BudgetRuleApplyChange[] = [];
    const householdByAccount = await loadAccountBookHouseholdIdMap(
      txRows.map((row) => row.accountId ?? ""),
    );
    const accountByTx = new Map(
      txRows.map((row) => [row.id, row.accountId ?? null]),
    );
    const revealedById = new Map(txRows.map((row) => [row.id, row]));
    const { rows: cashRows, cashItemIds } = cashApplyPostRows(
      workItems,
      rules,
      revealedById,
    );
    const cashPost = await postMatchedCashWithdrawalTransfers(
      db,
      userId,
      cashRows,
      { rules },
    );
    const cashSettled = new Set(cashPost.settledIds);
    const cashCreated = new Map(
      cashPost.created.map((row) => [row.budgetTransactionId, row]),
    );
    const applicableItems = workItems.filter(
      (item) =>
        !cashItemIds.has(item.transactionId) ||
        cashSettled.has(item.transactionId),
    );

    for (const item of applicableItems) {
      const before = beforeById.get(item.transactionId);
      if (!before) continue;

      const householdId =
        householdByAccount.get(accountByTx.get(item.transactionId) ?? "") ??
        null;
      const renamePayee = item.toPayee !== item.fromPayee;
      const sealed = renamePayee
        ? await sealBudgetBookFields(householdId, {
            payee: item.toPayee,
            bankPayee: item.toBankPayee,
          })
        : null;

      const [updatedRow] = await db
        .update(budgetTransactions)
        .set({
          category: item.toCategory,
          flow: item.toFlow,
          ...(renamePayee
            ? {
                payee: sealed?.payee ?? item.toPayee,
                bankPayee: sealed?.bankPayee,
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(budgetTransactions.id, item.transactionId),
            eq(budgetTransactions.userId, userId),
          ),
        )
        .returning();

      if (!updatedRow) continue;

      await rollupForTransactionChange(db, userId, before, {
        date: String(updatedRow.date),
        category: item.toCategory,
        flow: item.toFlow,
      });
      updated += 1;
      byRuleCounts.set(item.ruleId, (byRuleCounts.get(item.ruleId) ?? 0) + 1);
      touchedRules.add(item.ruleId);
      const deposit = cashCreated.get(item.transactionId);
      changes.push({
        ...planItemToApplyChange(item),
        ...(deposit
          ? {
              cashDeposit: {
                logbookTransactionId: deposit.logbookTransactionId,
                accountId: deposit.accountId,
                amount: deposit.amount,
                date: deposit.date,
                name: deposit.name,
              },
            }
          : {}),
      });
    }

    for (const ruleId of touchedRules) {
      await touchBudgetRuleApplied(db, userId, ruleId);
    }

    if (updated > 0) {
      logger.info("budget.rules.apply_bulk", {
        userId,
        updated,
        matched: workItems.length,
        ruleCount: rules.length,
      });
    }

    return {
      updated,
      matched: workItems.length,
      skipped: workItems.length - updated,
      byRule: serializeApplyPlanByRule(byRuleCounts),
      changes,
    };
  };

  const result = dryRun
    ? await withHouseholdLedgerDb(scope, applyRules)
    : await withHouseholdLedgerWrite(scope, applyRules);

  if (!dryRun && result.updated > 0) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_tx.bulk_update",
      entityType: "budget_transaction",
      metadata: {
        updatedCount: result.updated,
        matched: result.matched,
        skipped: result.skipped,
        ruleCount: input.ruleIds?.length ?? result.byRule.length,
        source: "budget_rules_apply",
        dataUserId: userId,
      },
    });
  }
  return result;
}
