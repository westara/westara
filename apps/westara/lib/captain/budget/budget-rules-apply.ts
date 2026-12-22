import "server-only";

import { budgetFlowForCategory } from "@/lib/captain/budget/budget-categories-shared";
import { loadBudgetRules } from "@/lib/captain/budget/budget-rules-map";
import {
  getBudgetRules,
  getBudgetRulesForDataUser,
  touchBudgetRuleApplied,
  touchBudgetRulesApplied,
} from "@/lib/captain/budget/budget-rules-read";
import {
  applyBudgetRulesToCategory,
  applyBudgetRuleToImportRow,
  type BudgetRuleCandidate,
  type BudgetRuleRow,
  type BudgetRuleTestTransaction,
  findTransactionsMatchingRule,
  normalizePayeeNeedle,
  ruleMatchesTransaction,
} from "@/lib/captain/budget/budget-rules-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions-read";
import type { BudgetTransactionCreateInput } from "@/lib/captain/budget/budget-transactions-shared";
import type { CaptainDb } from "@/lib/db";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import type { BudgetRuleTestInput } from "@/lib/validations";

export async function testBudgetRule(
  userId: string,
  input: BudgetRuleTestInput,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{
  matches: BudgetRuleTestTransaction[];
  totalChecked: number;
  totalMatched?: number;
}> {
  const candidate: BudgetRuleCandidate = {
    payeeContains: normalizePayeeNeedle(input.payeeContains),
    amountMin: input.amountMin ?? null,
    amountMax: input.amountMax ?? null,
    category: input.category,
    flow: input.flow ?? "expense",
  };

  const transactions = await getBudgetTransactions(
    userId,
    { unbounded: true },
    personFilter,
  );
  const mapped: BudgetRuleTestTransaction[] = transactions.map((tx) => ({
    id: tx.id,
    date: tx.date,
    payee: tx.payee,
    amount: tx.amount,
    flow: tx.flow,
    category: tx.category,
    bankPayee: tx.bankPayee ?? null,
  }));

  const allMatches = mapped.filter((tx) =>
    ruleMatchesTransaction(candidate, tx),
  );
  const totalMatched = allMatches.length;

  return {
    matches: findTransactionsMatchingRule(candidate, mapped, input.limit ?? 15),
    totalChecked: mapped.length,
    totalMatched,
  };
}

export async function applyBudgetRulesToCreateInput(
  db: CaptainDb,
  userId: string,
  input: BudgetTransactionCreateInput,
  rules?: BudgetRuleRow[],
): Promise<BudgetTransactionCreateInput> {
  const flow = input.flow ?? budgetFlowForCategory(input.category);
  const loaded = rules ?? (await loadBudgetRules(db, [userId]));
  const applied = applyBudgetRuleToImportRow(loaded, {
    ...input,
    payee: input.payee ?? "",
    flow,
  });
  if (!applied.ruleId) return input;
  await touchBudgetRuleApplied(db, userId, applied.ruleId);
  return applied.row;
}

export async function applyBudgetRulesToCreateInputs(
  db: CaptainDb,
  userId: string,
  inputs: BudgetTransactionCreateInput[],
): Promise<BudgetTransactionCreateInput[]> {
  const rules = await loadBudgetRules(db, [userId]);
  const touched = new Set<string>();
  const results: BudgetTransactionCreateInput[] = [];
  for (const input of inputs) {
    const flow = input.flow ?? budgetFlowForCategory(input.category);
    const applied = applyBudgetRuleToImportRow(rules, {
      ...input,
      payee: input.payee ?? "",
      flow,
    });
    if (!applied.ruleId) {
      results.push(input);
      continue;
    }
    touched.add(applied.ruleId);
    results.push(applied.row);
  }
  await touchBudgetRulesApplied(db, userId, [...touched]);
  return results;
}

export async function applyBudgetRulesToBankCsvRows<
  T extends {
    description: string;
    amount: number;
    flow: "income" | "expense";
    category: string;
  },
>(userId: string, rows: T[], rulesUserId?: string): Promise<T[]> {
  const owner = rulesUserId?.trim() || userId;
  const rules =
    owner === userId
      ? await getBudgetRules(userId)
      : await getBudgetRulesForDataUser(userId, owner);
  return rows.map((row) => {
    const updated = applyBudgetRulesToCategory(rules, {
      payee: row.description,
      amount: row.amount,
      flow: row.flow,
      category: row.category,
    });
    return {
      ...row,
      category: updated.category,
      flow: updated.flow,
    };
  });
}
