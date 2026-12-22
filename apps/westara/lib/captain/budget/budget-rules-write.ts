import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  armedAtmDestinationAccountId,
  assertEligibleCashTin,
} from "@/lib/captain/budget/budget-cash-withdrawal";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { getBudgetCustomCategories } from "@/lib/captain/budget/budget-custom-categories";
import {
  exactDuplicateRuleId,
  findRuleConflicts,
  normalizeRulePattern,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import { assertLoanInstallmentContract } from "@/lib/captain/budget/budget-rule-linked-contract";
import {
  loadBudgetRules,
  mapRuleRow,
  normalizeRuleInput,
} from "@/lib/captain/budget/budget-rules-map";
import {
  type BudgetRuleCandidate,
  type BudgetRuleRow,
  type BudgetRuleSource,
  findDuplicateBudgetRules,
  isBudgetRuleSource,
  prioritiesForReorder,
} from "@/lib/captain/budget/budget-rules-shared";
import { resolvedRuleLinkedContractId } from "@/lib/captain/contracts/loan-obligation-links-shared";
import { budgetRules } from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import {
  assertLedgerWriteUserId,
  type HouseholdLedgerScope,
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
import type { BudgetRuleCreateInput } from "@/lib/validations";

export type UniqueRuleRace = {
  userId: string;
  candidate: BudgetRuleCandidate;
  excludeId?: string;
  /** Rules loaded before the write. Not a query on the aborted transaction. */
  loaded: readonly BudgetRuleRow[];
};

/**
 * 23505 aborts the surrounding ledger transaction. Map RULE_DUPLICATE from
 * the pre-read when it already shows the exact row; otherwise the winner
 * committed after that read and must be loaded on a new connection.
 */
export async function throwRuleDuplicateAfterUniqueViolation(
  scope: HouseholdLedgerScope,
  race: UniqueRuleRace,
): Promise<never> {
  const seen = exactDuplicateRuleId(
    race.loaded,
    race.candidate,
    race.excludeId,
  );
  if (seen) {
    throw new DomainError("RULE_DUPLICATE", {
      httpStatus: 409,
      details: { existingRuleId: seen },
    });
  }
  const fresh = await withHouseholdLedgerDb(scope, (db) =>
    loadBudgetRules(db, [race.userId]),
  );
  const existingRuleId = exactDuplicateRuleId(
    fresh,
    race.candidate,
    race.excludeId,
  );
  throw new DomainError("RULE_DUPLICATE", {
    httpStatus: 409,
    ...(existingRuleId ? { details: { existingRuleId } } : {}),
  });
}

export async function createBudgetRule(
  actorUserId: string,
  input: BudgetRuleCreateInput,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{ row: BudgetRuleRow; duplicates: BudgetRuleRow[] }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const custom = await getBudgetCustomCategories(userId);
  let uniqueRace: UniqueRuleRace | null = null;
  let result: { row: BudgetRuleRow; duplicates: BudgetRuleRow[] };
  try {
    result = await withHouseholdLedgerWrite(scope, async (db) => {
      const normalized = normalizeRuleInput(input, custom);
      const destinationAccountId = await armedAtmDestinationAccountId(
        db,
        userId,
        normalized,
      );
      if (
        destinationAccountId &&
        destinationAccountId === normalized.destinationAccountId
      ) {
        await assertEligibleCashTin(
          db,
          userId,
          destinationAccountId,
          input.hostAccountIds ?? [],
        );
      }
      const linkedContractId = resolvedRuleLinkedContractId({
        category: normalized.category,
        linkedContractId: input.linkedContractId,
      });
      if (linkedContractId) {
        await assertLoanInstallmentContract(db, linkedContractId);
      }
      const existing = await loadBudgetRules(db, [userId]);
      const conflicts = findRuleConflicts(existing, normalized);
      const duplicates = findDuplicateBudgetRules(existing, normalized);
      const exact = conflicts.exact[0];
      if (exact) {
        if (input.onConflict === "use_existing") {
          return { row: exact, duplicates };
        }
        if (input.onConflict === "update_existing") {
          const [patched] = await db
            .update(budgetRules)
            .set({
              category: normalized.category,
              displayPayee: normalized.displayPayee,
              flow: normalized.flow,
              destinationAccountId,
            })
            .where(
              and(eq(budgetRules.id, exact.id), eq(budgetRules.userId, userId)),
            )
            .returning();
          if (!patched) throw new Error("UPDATE_FAILED");
          return { row: mapRuleRow(patched), duplicates };
        }
        throw new DomainError("RULE_DUPLICATE", {
          httpStatus: 409,
          details: { existingRuleId: exact.id },
        });
      }

      const normalizedPattern =
        normalizeRulePattern(normalized.payeeContains) || null;
      const source: BudgetRuleSource = isBudgetRuleSource(input.source)
        ? input.source
        : "user";

      try {
        const [row] = await db
          .insert(budgetRules)
          .values({
            userId,
            payeeContains: normalized.payeeContains,
            amountMin:
              normalized.amountMin != null
                ? String(normalized.amountMin)
                : null,
            amountMax:
              normalized.amountMax != null
                ? String(normalized.amountMax)
                : null,
            displayPayee: normalized.displayPayee,
            destinationAccountId,
            linkedContractId,
            category: normalized.category,
            flow: normalized.flow,
            priority: normalized.priority,
            source,
            normalizedPattern,
            superseded: false,
          })
          .returning();

        if (!row) throw new Error("INSERT_FAILED");
        return { row: mapRuleRow(row), duplicates };
      } catch (err) {
        if (isPostgresUniqueViolation(err) && normalizedPattern) {
          // Do not query `db`. Postgres has aborted this transaction (25P02).
          uniqueRace = { userId, candidate: normalized, loaded: existing };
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

  await recordStaffDomainMutation({
    actorUserId,
    action: "data.budget_rule.create",
    entityType: "budget_rule",
    entityId: result.row.id,
    metadata: {
      category: result.row.category,
      flow: result.row.flow,
      priority: result.row.priority,
      dataUserId: userId,
    },
  });
  return result;
}

export async function reorderBudgetRules(
  actorUserId: string,
  orderedIds: string[],
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<BudgetRuleRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const existing = await loadBudgetRules(db, [userId]);
    if (
      orderedIds.length !== existing.length ||
      new Set(orderedIds).size !== orderedIds.length
    ) {
      throw new DomainError("INCOMPLETE_REORDER");
    }
    const existingIds = new Set(existing.map((rule) => rule.id));
    for (const id of orderedIds) {
      if (!existingIds.has(id)) {
        throw new DomainError("INVALID_REORDER_ID");
      }
    }
    if (orderedIds.length === 0) return existing;

    const priorityMap = prioritiesForReorder(orderedIds);
    const whens = sql.join(
      orderedIds.map((id) => {
        const priority = priorityMap.get(id);
        if (priority == null) {
          throw new DomainError("INVALID_REORDER_ID");
        }
        return sql`WHEN ${id}::uuid THEN ${priority}::integer`;
      }),
      sql` `,
    );
    await db
      .update(budgetRules)
      .set({
        priority: sql`CASE ${budgetRules.id} ${whens} ELSE ${budgetRules.priority} END`,
      })
      .where(
        and(
          inArray(budgetRules.id, orderedIds),
          eq(budgetRules.userId, userId),
        ),
      );
    return loadBudgetRules(db, [userId]);
  });
}

export async function deleteBudgetRule(
  actorUserId: string,
  id: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<boolean> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return false;
  let rowOwnerId: string | null = null;
  const ok = await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select({
        id: budgetRules.id,
        userId: budgetRules.userId,
        payeeContains: budgetRules.payeeContains,
        category: budgetRules.category,
      })
      .from(budgetRules)
      .where(
        and(
          eq(budgetRules.id, id),
          ledgerUserIdPredicate(budgetRules.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!existing) return false;
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: existing.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    if (isCashWithdrawalRuleNeedle(existing.payeeContains)) {
      throw new DomainError("CASH_RULE_LOCKED", { httpStatus: 409 });
    }
    rowOwnerId = existing.userId;
    const deleted = await db
      .delete(budgetRules)
      .where(
        and(eq(budgetRules.id, id), eq(budgetRules.userId, existing.userId)),
      )
      .returning({ id: budgetRules.id });
    return deleted.length > 0;
  });

  if (ok) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_rule.delete",
      entityType: "budget_rule",
      entityId: id,
      metadata: { dataUserId: rowOwnerId },
    });
  }
  return ok;
}
