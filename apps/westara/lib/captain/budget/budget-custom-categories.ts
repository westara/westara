import "server-only";

import { and, eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  type BudgetCustomCategory,
  type BudgetCustomCategoryRename,
  customCategoryKey,
  normalizeBudgetCustomCategories,
  normalizeBudgetCustomCategoryLabel,
  removedBudgetCustomCategories,
} from "@/lib/captain/budget/budget-custom-categories-shared";
import { groupExactDuplicateBudgetRules } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  detachContractsCategory,
  renameContractsCategory,
} from "@/lib/captain/contracts/contracts";
import { ensureCaptainProfileShell } from "@/lib/captain/profile/ensure-captain-profile";
import { withServiceDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import {
  budgetEntries,
  budgetRules,
  budgetTransactions,
} from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

export async function loadBudgetCustomCategoriesFromDb(
  db: CaptainDb,
  dataUserId: string,
): Promise<BudgetCustomCategory[]> {
  const [row] = await db
    .select({ categories: userSettings.budgetCustomCategories })
    .from(userSettings)
    .where(eq(userSettings.userId, dataUserId))
    .limit(1);
  return normalizeBudgetCustomCategories(row?.categories ?? []);
}

export async function getBudgetCustomCategories(
  dataUserId: string,
): Promise<BudgetCustomCategory[]> {
  try {
    return await withServiceDb((db) =>
      loadBudgetCustomCategoriesFromDb(db, dataUserId),
    );
  } catch (error) {
    logger.error("budget.custom_categories_read_failed", { err: error });
    return [];
  }
}

export async function getBudgetCustomCategoriesForActor(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<BudgetCustomCategory[]> {
  try {
    const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
    const targetId =
      personFilter.kind === "person" ? scope.filterUserIds[0] : actorUserId;
    if (!targetId) return [];
    return await getBudgetCustomCategories(targetId);
  } catch (error) {
    logger.error("budget.custom_categories_actor_read_failed", { err: error });
    return [];
  }
}

async function persistBudgetCustomCategories(
  db: CaptainDb,
  dataUserId: string,
  categories: BudgetCustomCategory[],
): Promise<void> {
  await db
    .insert(userSettings)
    .values({
      userId: dataUserId,
      budgetCustomCategories: categories,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: {
        budgetCustomCategories: categories,
        updatedAt: new Date(),
      },
    });
}

/**
 * Drop matching plan lines, actuals, and rules for removed household labels.
 * Transactions first so leftover rollup markers can be deleted with the plan rows.
 */
async function cascadeRemovedBudgetCustomCategories(
  db: CaptainDb,
  dataUserId: string,
  removed: readonly BudgetCustomCategory[],
): Promise<{ transactions: number; entries: number; rules: number }> {
  let transactions = 0;
  let entries = 0;
  let rules = 0;

  for (const row of removed) {
    const txDeleted = await db
      .delete(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, dataUserId),
          eq(budgetTransactions.category, row.label),
          eq(budgetTransactions.flow, row.flow),
        ),
      )
      .returning({ id: budgetTransactions.id });
    transactions += txDeleted.length;

    const entryDeleted = await db
      .delete(budgetEntries)
      .where(
        and(
          eq(budgetEntries.userId, dataUserId),
          eq(budgetEntries.category, row.label),
          eq(budgetEntries.flow, row.flow),
        ),
      )
      .returning({ id: budgetEntries.id });
    entries += entryDeleted.length;

    const ruleDeleted = await db
      .delete(budgetRules)
      .where(
        and(
          eq(budgetRules.userId, dataUserId),
          eq(budgetRules.category, row.label),
          eq(budgetRules.flow, row.flow),
        ),
      )
      .returning({ id: budgetRules.id });
    rules += ruleDeleted.length;

    await detachContractsCategory(db, dataUserId, row.label);
  }

  return { transactions, entries, rules };
}

function normalizeBudgetCustomCategoryRename(
  rename: BudgetCustomCategoryRename,
): BudgetCustomCategoryRename {
  return {
    from: {
      label: normalizeBudgetCustomCategoryLabel(rename.from.label),
      flow: rename.from.flow,
    },
    to: {
      label: normalizeBudgetCustomCategoryLabel(rename.to.label),
      flow: rename.to.flow,
    },
  };
}

function assertBudgetCustomCategoryRename(
  previous: readonly BudgetCustomCategory[],
  next: readonly BudgetCustomCategory[],
  rename: BudgetCustomCategoryRename,
): void {
  if (customCategoryKey(rename.from) === customCategoryKey(rename.to)) return;
  if (!rename.from.label || !rename.to.label) {
    throw new DomainError("CUSTOM_CATEGORY_RENAME_SOURCE", {
      httpStatus: 400,
      message: "Could not save categories.",
    });
  }
  if (
    !previous.some(
      (row) => customCategoryKey(row) === customCategoryKey(rename.from),
    )
  ) {
    throw new DomainError("CUSTOM_CATEGORY_RENAME_SOURCE", {
      httpStatus: 400,
      message: "Could not save categories.",
    });
  }
  if (
    !next.some((row) => customCategoryKey(row) === customCategoryKey(rename.to))
  ) {
    throw new DomainError("CUSTOM_CATEGORY_RENAME_TARGET", {
      httpStatus: 400,
      message: "Could not save categories.",
    });
  }
  if (
    previous.some(
      (row) => customCategoryKey(row) === customCategoryKey(rename.to),
    )
  ) {
    throw new DomainError("CUSTOM_CATEGORY_RENAME_CONFLICT", {
      httpStatus: 409,
      message: "Category already added",
    });
  }
}

/**
 * Move plan lines, actuals, rules, and contracts onto the new label/flow
 * before a missing old key would be cascade-deleted.
 */
async function renameBudgetCustomCategoryReferences(
  db: CaptainDb,
  dataUserId: string,
  rename: BudgetCustomCategoryRename,
): Promise<BudgetRuleRow[]> {
  if (customCategoryKey(rename.from) === customCategoryKey(rename.to)) {
    return [];
  }

  await db
    .update(budgetTransactions)
    .set({
      category: rename.to.label,
      flow: rename.to.flow,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(budgetTransactions.userId, dataUserId),
        eq(budgetTransactions.category, rename.from.label),
        eq(budgetTransactions.flow, rename.from.flow),
      ),
    );

  await db
    .update(budgetEntries)
    .set({
      category: rename.to.label,
      flow: rename.to.flow,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(budgetEntries.userId, dataUserId),
        eq(budgetEntries.category, rename.from.label),
        eq(budgetEntries.flow, rename.from.flow),
      ),
    );

  await db
    .update(budgetRules)
    .set({
      category: rename.to.label,
      flow: rename.to.flow,
    })
    .where(
      and(
        eq(budgetRules.userId, dataUserId),
        eq(budgetRules.category, rename.from.label),
        eq(budgetRules.flow, rename.from.flow),
      ),
    );

  await renameContractsCategory(
    db,
    dataUserId,
    rename.from.label,
    rename.to.label,
  );

  // Exact twins after rewrite — surface for cleanup; do not delete.
  const ruleRows = await db
    .select()
    .from(budgetRules)
    .where(eq(budgetRules.userId, dataUserId));
  const mapped: BudgetRuleRow[] = ruleRows.map((row) => ({
    id: row.id,
    payeeContains: row.payeeContains,
    amountMin: row.amountMin == null ? null : Number(row.amountMin),
    amountMax: row.amountMax == null ? null : Number(row.amountMax),
    category: row.category,
    flow: row.flow === "income" ? "income" : "expense",
    priority: row.priority,
    lastAppliedAt: row.lastAppliedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    displayPayee: row.displayPayee ?? null,
  }));
  return groupExactDuplicateBudgetRules(mapped).flat();
}

async function saveBudgetCustomCategoriesWithCascade(
  db: CaptainDb,
  dataUserId: string,
  previous: readonly BudgetCustomCategory[],
  next: BudgetCustomCategory[],
  rename: BudgetCustomCategoryRename | null,
): Promise<BudgetRuleRow[]> {
  const normalizedRename = rename
    ? normalizeBudgetCustomCategoryRename(rename)
    : null;
  if (normalizedRename) {
    assertBudgetCustomCategoryRename(previous, next, normalizedRename);
  }

  const removed = removedBudgetCustomCategories(previous, next).filter(
    (row) =>
      !normalizedRename ||
      customCategoryKey(row) !== customCategoryKey(normalizedRename.from),
  );

  let ruleDuplicates: BudgetRuleRow[] = [];
  try {
    await db.transaction(async (tx) => {
      if (
        normalizedRename &&
        customCategoryKey(normalizedRename.from) !==
          customCategoryKey(normalizedRename.to)
      ) {
        ruleDuplicates = await renameBudgetCustomCategoryReferences(
          tx,
          dataUserId,
          normalizedRename,
        );
        logger.info("budget.custom_category.rename", {
          userId: dataUserId,
          flowChanged: normalizedRename.from.flow !== normalizedRename.to.flow,
          labelChanged:
            normalizedRename.from.label !== normalizedRename.to.label,
          ruleDuplicateCount: ruleDuplicates.length,
        });
      }
      await persistBudgetCustomCategories(tx, dataUserId, next);
      if (removed.length === 0) return;
      const cascade = await cascadeRemovedBudgetCustomCategories(
        tx,
        dataUserId,
        removed,
      );
      logger.info("budget.custom_category.cascade", {
        userId: dataUserId,
        removedCount: removed.length,
        ...cascade,
      });
    });
  } catch (error) {
    if (isPostgresUniqueViolation(error)) {
      throw new DomainError("CUSTOM_CATEGORY_RENAME_CONFLICT", {
        httpStatus: 409,
        message: "Category already added",
      });
    }
    throw error;
  }
  return ruleDuplicates;
}

export type BudgetCustomCategoriesSaveResult = {
  categories: BudgetCustomCategory[];
  /** Exact twin Autopilot rules after rename — cleanup list only, not deleted. */
  ruleDuplicates: BudgetRuleRow[];
};

export async function setBudgetCustomCategories(
  dataUserId: string,
  categories: BudgetCustomCategory[],
  rename: BudgetCustomCategoryRename | null = null,
): Promise<BudgetCustomCategoriesSaveResult> {
  const normalized = normalizeBudgetCustomCategories(categories);
  await ensureCaptainProfileShell(dataUserId);
  const previous = await getBudgetCustomCategories(dataUserId);
  const ruleDuplicates = await withServiceDb(async (db) => {
    return saveBudgetCustomCategoriesWithCascade(
      db,
      dataUserId,
      previous,
      normalized,
      rename,
    );
  });
  return { categories: normalized, ruleDuplicates };
}

export async function setBudgetCustomCategoriesForActor(
  actorUserId: string,
  categories: BudgetCustomCategory[],
  personFilter: HouseholdPersonFilter = { kind: "me" },
  rename: BudgetCustomCategoryRename | null = null,
): Promise<BudgetCustomCategoriesSaveResult> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const dataUserId = assertLedgerWriteUserId(scope);
  const normalized = normalizeBudgetCustomCategories(categories);
  await ensureCaptainProfileShell(dataUserId);
  const previous = await getBudgetCustomCategories(dataUserId);
  const ruleDuplicates = await withHouseholdLedgerWrite(scope, async (db) => {
    return saveBudgetCustomCategoriesWithCascade(
      db,
      dataUserId,
      previous,
      normalized,
      rename,
    );
  });
  return { categories: normalized, ruleDuplicates };
}
