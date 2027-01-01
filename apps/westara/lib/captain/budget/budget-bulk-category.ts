import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  BUDGET_BULK_CATEGORY_MAX,
  type BudgetBulkCategoryItem,
} from "@/lib/captain/budget/budget-bulk-category-shared";
import { assertDesignatedPortemonnaieNonNegative } from "@/lib/captain/budget/budget-cash-floor";
import { assertCashWalletWriteAllowed } from "@/lib/captain/budget/budget-cash-wallet";
import {
  type BudgetFlow,
  isAllowedBudgetCategory,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { getBudgetCustomCategories } from "@/lib/captain/budget/budget-custom-categories";
import {
  budgetSplitPatchTouchesFrozenFields,
  budgetSplitRoleOf,
} from "@/lib/captain/budget/budget-split-shared";
import { rollupForTransaction } from "@/lib/captain/budget/budget-transactions-rollup";
import { budgetTransactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

/**
 * Set the category of several bookings at once. Each booking keeps its flow,
 * amount, date and account. All or nothing: one booking the actor may not
 * write, a split whole, or a category that does not fit a booking refuses the
 * whole request and nothing is written.
 */
export async function categorizeBudgetTransactions(
  actorUserId: string,
  items: readonly BudgetBulkCategoryItem[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ updated: number }> {
  const wanted = new Map(items.map((item) => [item.id, item.category]));
  if (wanted.size === 0) return { updated: 0 };
  if (wanted.size > BUDGET_BULK_CATEGORY_MAX) {
    throw new DomainError("CATEGORIZE_TOO_MANY", { httpStatus: 400 });
  }
  const refuse = (count: number) =>
    new DomainError("CATEGORIZE_ROWS_NOT_WRITABLE", {
      httpStatus: 409,
      details: { count: String(count) },
    });
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) throw refuse(wanted.size);

  const updated = await withHouseholdLedgerWrite(
    scope,
    async (db: CaptainDb) => {
      const candidates = await db
        .select({
          id: budgetTransactions.id,
          userId: budgetTransactions.userId,
          accountId: budgetTransactions.accountId,
          date: budgetTransactions.date,
          category: budgetTransactions.category,
          flow: budgetTransactions.flow,
          splitRole: budgetTransactions.splitRole,
        })
        .from(budgetTransactions)
        .where(
          and(
            ledgerUserIdPredicate(
              budgetTransactions.userId,
              scope.filterUserIds,
            ),
            inArray(budgetTransactions.id, [...wanted.keys()]),
          ),
        );
      const rows = candidates.filter((row) =>
        canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: row.userId,
          filter: scope.filter,
        }),
      );
      const refused = wanted.size - rows.length;
      if (refused > 0) throw refuse(refused);
      if (
        rows.some((row) =>
          budgetSplitPatchTouchesFrozenFields({
            splitRole: budgetSplitRoleOf(row.splitRole),
            patch: { category: true },
          }),
        )
      ) {
        throw new DomainError("SPLIT_FROZEN", { httpStatus: 409 });
      }

      const accountIds = new Set(rows.map((row) => row.accountId));
      for (const accountId of accountIds) {
        await assertCashWalletWriteAllowed(db, {
          actorUserId: scope.actorUserId,
          personFilter: scope.filter,
          memberUserIds: scope.memberUserIds,
          accountId,
        });
      }

      const owners = [...new Set(rows.map((row) => row.userId))];
      const changes: {
        id: string;
        userId: string;
        date: string;
        flow: BudgetFlow;
        before: string;
        after: string;
      }[] = [];
      for (const owner of owners) {
        const custom = await getBudgetCustomCategories(owner);
        for (const row of rows) {
          if (row.userId !== owner) continue;
          const flow: BudgetFlow = row.flow === "income" ? "income" : "expense";
          const after = normalizeBudgetCategory(wanted.get(row.id) ?? "", flow);
          if (!isAllowedBudgetCategory(after, flow, custom)) {
            throw new DomainError("INVALID_CATEGORY");
          }
          if (after === row.category) continue;
          changes.push({
            id: row.id,
            userId: owner,
            date: String(row.date),
            flow,
            before: row.category,
            after,
          });
        }
      }

      const writes = new Map<
        string,
        { userId: string; category: string; ids: string[] }
      >();
      // One rollup per owner, month, category and flow, however many bookings.
      const rollups = new Map<
        string,
        { userId: string; date: string; category: string; flow: BudgetFlow }
      >();
      for (const change of changes) {
        const writeKey = `${change.userId}|${change.after}`;
        const write = writes.get(writeKey) ?? {
          userId: change.userId,
          category: change.after,
          ids: [],
        };
        write.ids.push(change.id);
        writes.set(writeKey, write);
        for (const category of [change.before, change.after]) {
          rollups.set(
            `${change.userId}|${change.date.slice(0, 7)}|${change.flow}|${category}`,
            {
              userId: change.userId,
              date: change.date,
              category,
              flow: change.flow,
            },
          );
        }
      }
      for (const write of writes.values()) {
        await db
          .update(budgetTransactions)
          .set({ category: write.category, updatedAt: new Date() })
          .where(
            and(
              eq(budgetTransactions.userId, write.userId),
              inArray(budgetTransactions.id, write.ids),
            ),
          );
      }
      for (const bucket of rollups.values()) {
        await rollupForTransaction(
          db,
          bucket.userId,
          bucket.date,
          bucket.category,
          bucket.flow,
        );
      }
      for (const owner of owners) {
        await assertDesignatedPortemonnaieNonNegative(
          db,
          owner,
          rows.filter((row) => row.userId === owner).map((r) => r.accountId),
        );
      }
      return changes.length;
    },
  );

  await recordStaffDomainMutation({
    actorUserId,
    action: "data.budget_tx.bulk_update",
    entityType: "budget_transaction",
    metadata: { updated, count: wanted.size, field: "category" },
  });
  return { updated };
}
