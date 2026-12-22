import "server-only";

import { DomainError } from "@/lib/api/domain-error-shared";
import { loadCashOverview } from "@/lib/captain/budget/budget-cash-wallet";
import { cashAutoBookCandidates } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import {
  isActualsSplitEnabled,
  splitBudgetTransaction,
} from "@/lib/captain/budget/budget-split";
import { loadCashWalletSettings } from "@/lib/captain/budget/cash-wallet-settings";
import { withEnsuredUserSettingsWrite } from "@/lib/captain/profile/ensure-captain-profile";
import { withUserDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import { logger } from "@/lib/logger";

/** The actor's own auto-category setting (default OFF, migration 0171). */
export async function getCashAutoCategory(userId: string): Promise<boolean> {
  return withUserDb(
    userId,
    async (db) => (await loadCashWalletSettings(db, userId)).autoCategory,
  );
}

/** The actor's auto-book toggle (settings card). */
export async function getCashToggleSettings(
  userId: string,
): Promise<{ autoCategory: boolean }> {
  return withUserDb(userId, async (db) => {
    const settings = await loadCashWalletSettings(db, userId);
    return { autoCategory: settings.autoCategory };
  });
}

export async function setCashAutoCategory(
  userId: string,
  enabled: boolean,
): Promise<void> {
  if (enabled && !isActualsSplitEnabled()) {
    throw new DomainError("SPLIT_DISABLED", { httpStatus: 409 });
  }
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    await db
      .insert(userSettings)
      .values({ userId, cashAutoCategory: enabled, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { cashAutoCategory: enabled, updatedAt: new Date() },
      });
  });
}

/**
 * Book the actor's own open withdrawals as "Bargeld ausgegeben" when the
 * setting is ON. Only open, never-split ones (S2-d). Own rows only ({ kind: "me" }): another member's setting
 * decides for their rows. One failing slip never blocks the others.
 */
export async function autoBookOpenCashWithdrawals(
  userId: string,
): Promise<{ booked: number }> {
  if (!(await getCashAutoCategory(userId))) return { booked: 0 };
  const me = { kind: "me" } as const;
  const overview = await loadCashOverview(userId, me);
  let booked = 0;
  for (const open of cashAutoBookCandidates(overview.open)) {
    try {
      // Legs are re-read under FOR UPDATE inside splitBudgetTransaction so a
      // concurrent manual Aufteilen cannot be overwritten from a stale plan.
      const result = await splitBudgetTransaction(
        userId,
        open.budgetTransactionId,
        {
          // Placeholder: replaced by planCashAutoFromOpenAmount under the row lock.
          parts: [
            {
              amount: open.amount,
              category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
            },
          ],
          remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        },
        me,
        { planCashAutoFromOpenAmount: open.amount },
      );
      if (result) booked += 1;
    } catch (error) {
      // State only: never payee names or amounts.
      logger.warn("[cash-auto-book] slip skipped", {
        code: (error as { code?: string } | null)?.code ?? null,
      });
    }
  }
  return { booked };
}
