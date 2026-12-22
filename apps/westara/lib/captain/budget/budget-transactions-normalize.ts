import "server-only";

import { and, eq } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  budgetFlowForCategory,
  isAllowedBudgetCategory,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCustomCategory } from "@/lib/captain/budget/budget-custom-categories-shared";
import { hasBudgetTransactionAccountId } from "@/lib/captain/budget/budget-transaction-account-shared";
import { periodFromBudgetTransactionDate } from "@/lib/captain/budget/budget-transactions-shared";
import { accounts } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import type { BudgetTransactionCreateInput } from "@/lib/validations";

export function requireBudgetTransactionAccountId(
  accountId: string | null | undefined,
): string {
  if (!hasBudgetTransactionAccountId(accountId)) {
    throw new DomainError("ACCOUNT_REQUIRED");
  }
  return accountId.trim();
}

export async function tenantAccountExists(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .limit(1);
  return row != null;
}

export async function tenantAccountType(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ accountType: accounts.accountType })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .limit(1);
  return row?.accountType ?? null;
}

export async function assertAccountFeedsActuals(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<void> {
  const accountType = await tenantAccountType(db, userId, accountId);
  if (!accountTypeFeedsActuals(accountType)) {
    throw new DomainError("ACCOUNT_NOT_FOUND", { httpStatus: 404 });
  }
}

export function normalizeCreateInput(
  input: BudgetTransactionCreateInput & { bankPayee?: string | null },
  custom: readonly BudgetCustomCategory[] = [],
) {
  const flow = input.flow ?? budgetFlowForCategory(input.category);
  const category = normalizeBudgetCategory(input.category, flow);
  if (!isAllowedBudgetCategory(category, flow, custom)) {
    throw new DomainError("INVALID_CATEGORY");
  }
  const amount = Math.abs(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new DomainError("INVALID_AMOUNT");
  }
  const period = periodFromBudgetTransactionDate(input.date);
  if (!period) throw new DomainError("INVALID_DATE");
  return {
    flow,
    category,
    amount,
    period,
    payee: (input.payee ?? "").trim().slice(0, 256),
    bankPayee: (input.bankPayee ?? "").trim().slice(0, 256) || null,
    notes: input.notes?.trim().slice(0, 500) ?? null,
    accountId: requireBudgetTransactionAccountId(input.accountId),
    statementId: input.statementId ?? null,
    importHash: input.importHash ?? null,
    importNote: input.importNote?.trim().slice(0, 500) ?? null,
    cleared: input.cleared ?? false,
  };
}
