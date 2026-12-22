import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import {
  BUDGET_RULE_CASH_WITHDRAWAL_PRIORITY,
  isCashWithdrawalRuleNeedle,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  budgetFlowForCategory,
  isAllowedBudgetCategory,
  isBudgetAccountTransferCategory,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCustomCategory } from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  BUDGET_RULE_DEFAULT_PRIORITY,
  type BudgetRuleRow,
  type BudgetRuleSource,
  isBudgetRuleSource,
  normalizeBudgetRuleDisplayPayee,
  normalizePayeeNeedle,
} from "@/lib/captain/budget/budget-rules-shared";
import type { CaptainDb } from "@/lib/db";
import { budgetRules } from "@/lib/db/domain-schema";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";
import type { BudgetRuleCreateInput } from "@/lib/validations";

export function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function mapRuleRow(row: {
  id: string;
  payeeContains: string;
  amountMin: string | number | null;
  amountMax: string | number | null;
  displayPayee?: string | null;
  destinationAccountId?: string | null;
  linkedContractId?: string | null;
  category: string;
  flow: string;
  priority: number;
  source?: string | null;
  lastAppliedAt: Date | null;
  createdAt: Date;
}): BudgetRuleRow {
  const flow = row.flow === "income" ? "income" : "expense";
  const source: BudgetRuleSource | null = isBudgetRuleSource(row.source)
    ? row.source
    : null;
  return {
    id: row.id,
    payeeContains: row.payeeContains,
    amountMin: num(row.amountMin),
    amountMax: num(row.amountMax),
    displayPayee: normalizeBudgetRuleDisplayPayee(row.displayPayee),
    destinationAccountId: row.destinationAccountId ?? null,
    linkedContractId: row.linkedContractId ?? null,
    category: normalizeBudgetCategory(row.category, flow),
    flow,
    priority: row.priority,
    source,
    lastAppliedAt: row.lastAppliedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function loadBudgetRules(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<BudgetRuleRow[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .select()
    .from(budgetRules)
    .where(
      and(
        ledgerUserIdPredicate(budgetRules.userId, userIds),
        eq(budgetRules.superseded, false),
      ),
    )
    .orderBy(desc(budgetRules.priority), desc(budgetRules.createdAt));

  return rows.map(mapRuleRow);
}

export function normalizeRuleInput(
  input: BudgetRuleCreateInput,
  custom: readonly BudgetCustomCategory[] = [],
) {
  const flow = input.flow ?? budgetFlowForCategory(input.category);
  const category = normalizeBudgetCategory(input.category, flow);
  if (!isAllowedBudgetCategory(category, flow, custom)) {
    throw new DomainError("INVALID_CATEGORY");
  }

  const payeeContains = normalizePayeeNeedle(input.payeeContains);
  if (!payeeContains) throw new DomainError("INVALID_PAYEE");

  const amountMin = input.amountMin ?? null;
  const amountMax = input.amountMax ?? null;
  if (amountMin != null && amountMax != null && amountMin > amountMax) {
    throw new DomainError("INVALID_AMOUNT_RANGE");
  }

  const cashNeedle = isCashWithdrawalRuleNeedle(payeeContains);
  const transfer = isBudgetAccountTransferCategory(category);
  if (input.destinationAccountId && !cashNeedle) {
    throw new DomainError("INVALID_CASH_DESTINATION", {
      message: "Choose a manual cash account for this withdrawal",
    });
  }
  const destinationAccountId =
    cashNeedle && transfer ? (input.destinationAccountId ?? null) : null;

  return {
    payeeContains,
    amountMin,
    amountMax,
    displayPayee: normalizeBudgetRuleDisplayPayee(input.displayPayee),
    destinationAccountId,
    category,
    flow,
    priority:
      input.priority ??
      (cashNeedle
        ? BUDGET_RULE_CASH_WITHDRAWAL_PRIORITY
        : BUDGET_RULE_DEFAULT_PRIORITY),
  };
}
