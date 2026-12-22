import "server-only";

import { and, eq, inArray, ne } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  bankCsvImportHashRefusalKeys,
  rewriteBankCsvRefKeyAccount,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { rewriteLinkedImportHashForAccount } from "@/lib/captain/budget/budget-import-slot-link";
import { budgetSplitRoleOf } from "@/lib/captain/budget/budget-split-shared";
import type { CaptainDb } from "@/lib/db";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";

/**
 * One rule set for moving Actuals to another Konto. Used by the single edit
 * (PATCH) and the bulk move, so both write the same import keys.
 */
export type BudgetAccountMoveRow = {
  id: string;
  userId: string;
  accountId: string | null;
  importHash: string | null;
  linkedImportHash?: string | null;
  splitRole?: string | null;
};

/** A split identity or leg keeps its Konto (same rule as the PATCH guard). */
export function assertAccountMoveSplitFree(
  rows: readonly Pick<BudgetAccountMoveRow, "splitRole">[],
): void {
  for (const row of rows) {
    const role = budgetSplitRoleOf(row.splitRole ?? null);
    if (role === "identity" || role === "leg") {
      throw new DomainError("SPLIT_FROZEN", { httpStatus: 409 });
    }
  }
}

function currencyOf(value: string | null | undefined): string {
  return value?.trim().toUpperCase() || "EUR";
}

/**
 * Amounts are stored in the Konto currency, so a move to a Konto in another
 * currency would silently change the value. Refuse instead of converting.
 */
export async function assertAccountMoveCurrencyMatches(
  db: CaptainDb,
  input: {
    userId: string;
    targetAccountId: string;
    sourceAccountIds: readonly (string | null)[];
  },
): Promise<void> {
  const sources = [
    ...new Set(
      input.sourceAccountIds.filter(
        (id): id is string => Boolean(id) && id !== input.targetAccountId,
      ),
    ),
  ];
  if (sources.length === 0) return;
  const rows = await db
    .select({ id: accounts.id, nativeCurrency: accounts.nativeCurrency })
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, input.userId),
        inArray(accounts.id, [input.targetAccountId, ...sources]),
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row.nativeCurrency]));
  if (!byId.has(input.targetAccountId)) {
    throw new DomainError("ACCOUNT_NOT_FOUND", { httpStatus: 404 });
  }
  const target = currencyOf(byId.get(input.targetAccountId));
  for (const source of sources) {
    if (byId.has(source) && currencyOf(byId.get(source)) !== target) {
      throw new DomainError("ACCOUNT_CURRENCY_MISMATCH", { httpStatus: 409 });
    }
  }
}

/**
 * Rescope the bank identity (bankcsv ref key) and the linked line of one row
 * to the target Konto. Throws IMPORT_HASH_CONFLICT when the target already
 * holds that bank line, so a later re-import neither duplicates nor collides.
 */
export async function rescopeImportKeysForAccountMove(
  db: CaptainDb,
  row: BudgetAccountMoveRow,
  targetAccountId: string,
): Promise<{ importHash: string | null; linkedImportHash: string | null }> {
  const fromAccountId = row.accountId ?? "";
  const importHash = row.importHash
    ? rewriteBankCsvRefKeyAccount(
        row.importHash,
        fromAccountId,
        targetAccountId,
      )
    : row.importHash;
  if (importHash) {
    const [existing] = await db
      .select({ id: budgetTransactions.id })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, row.userId),
          inArray(
            budgetTransactions.importHash,
            // Both directions: an old plain twin and a new servicer twin.
            bankCsvImportHashRefusalKeys(importHash),
          ),
          ne(budgetTransactions.id, row.id),
        ),
      )
      .limit(1);
    if (existing) {
      throw new DomainError("IMPORT_HASH_CONFLICT", { httpStatus: 409 });
    }
  }
  // F7b (#370 S2-2): the line a Holen/manual row stands for moves with it.
  const linkedImportHash = await rewriteLinkedImportHashForAccount(db, {
    userId: row.userId,
    rowId: row.id,
    linkedImportHash: row.linkedImportHash ?? null,
    fromAccountId,
    toAccountId: targetAccountId,
  });
  return { importHash: importHash ?? null, linkedImportHash };
}
