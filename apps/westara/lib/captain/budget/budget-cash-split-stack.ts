/**
 * Portemonnaie S3 F5 (flag on): Aufteilen as a stack. Every sheet split goes
 * through `cashSplitAppend`, which records the step on the identity row in
 * the same transaction as the legs; every undo (toast, sheet step 2, Verlauf)
 * goes through `undoLastCashSplit`, which removes only the most recent step.
 */

import "server-only";

import { DomainError } from "@/lib/api/domain-error-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import {
  type CashStackUndoOutcome,
  splitBudgetTransaction,
} from "@/lib/captain/budget/budget-split";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type CashSplitPart = {
  amount: number;
  category: string;
  notes: string | null;
};

async function assertFlagOn(userId: string) {
  if (!(await isPortemonnaieEnabledForUser(userId))) {
    throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
}

/** One Aufteilen step from the cash sheet (append, or replace for S4 autoRest). */
export async function cashSplitAppend(
  actorUserId: string,
  identityId: string,
  input: {
    mode: "append" | "replace";
    parts: CashSplitPart[];
    remainderCategory: string;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
  options?: {
    /** Ausgabe keeps the unspent rest as Kontentransfer, still in the tin. */
    skipCashAutoCategory?: boolean;
    /** Ausgabe may close the slip as one real category. */
    allowSingleSpendLeg?: boolean;
  },
) {
  await assertFlagOn(actorUserId);
  // Legs and cash_split_steps commit together, under the identity row lock.
  return splitBudgetTransaction(actorUserId, identityId, input, personFilter, {
    recordCashStack: true,
    skipCashAutoCategory: options?.skipCashAutoCategory === true,
    allowSingleSpendLeg: options?.allowSingleSpendLeg === true,
  });
}

/** Undo only the most recent step. Returns what was done. */
export async function undoLastCashSplit(
  actorUserId: string,
  identityId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ undone: "none" | "unsplit" | "step"; linesLeft: number }> {
  await assertFlagOn(actorUserId);
  const outcome: CashStackUndoOutcome = { undone: "none", linesLeft: 0 };
  await splitBudgetTransaction(
    actorUserId,
    identityId,
    {
      mode: "replace",
      parts: [],
      remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
    },
    personFilter,
    { undoCashStack: true, cashStackOutcome: outcome },
  );
  return outcome;
}
