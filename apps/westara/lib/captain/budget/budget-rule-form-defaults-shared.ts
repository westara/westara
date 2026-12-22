/** Defaults for the Autopilot rule form — scratch Add vs Merken prefill vs edit. */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { parseBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";
import {
  type BudgetRuleAmountMode,
  type BudgetRuleRow,
  budgetRuleAmountModeFromBounds,
  normalizeBudgetRuleDisplayPayee,
  normalizePayeeNeedle,
  payeeContainsFromDescription,
  payeeContainsSuggestions,
} from "@/lib/captain/budget/budget-rules-shared";
import { resolvedRuleLinkedContractId } from "@/lib/captain/contracts/loan-obligation-links-shared";

export type BudgetRuleFormDefaults = {
  payeeContains: string;
  flow: BudgetFlow;
  category: string;
  displayPayee: string;
  amountMode: BudgetRuleAmountMode;
  amountMin: number | null;
  amountMax: number | null;
  exactAmount: number | null;
  suggestions: string[];
};

export type BuildBudgetRuleFormDefaultsInput = {
  mode: "create" | "edit";
  /**
   * Rules-page Add: empty Empfänger, no pattern chips — ignore leftover
   * booking text, last edit, or list search.
   */
  scratch?: boolean;
  rule?: BudgetRuleRow | null;
  initialPayee?: string;
  sourcePayee?: string;
  initialCategory?: string;
  initialFlow?: BudgetFlow;
  initialAmount?: number | null;
  initialAmountMin?: number | null;
  initialAmountMax?: number | null;
  initialAmountMode?: BudgetRuleAmountMode;
};

function defaultCategoryForFlow(flow: BudgetFlow, initialCategory?: string) {
  if (initialCategory) return initialCategory;
  return flow === "income" ? "Salary — Full-time" : "Groceries";
}

function isScratchCreate(input: BuildBudgetRuleFormDefaultsInput): boolean {
  if (input.mode !== "create") return false;
  if (input.scratch) return true;
  return !input.initialPayee?.trim() && !input.sourcePayee?.trim();
}

/** Empty Add-rule form. Never prefill a needle. */
export function budgetRuleFormScratchDefaults(
  input: Pick<
    BuildBudgetRuleFormDefaultsInput,
    "initialFlow" | "initialCategory" | "initialAmountMode"
  > = {},
): BudgetRuleFormDefaults {
  const flow = input.initialFlow ?? "expense";
  return {
    payeeContains: "",
    flow,
    category: defaultCategoryForFlow(flow, input.initialCategory),
    displayPayee: "",
    amountMode: input.initialAmountMode ?? "any",
    amountMin: null,
    amountMax: null,
    exactAmount: null,
    suggestions: [],
  };
}

export function buildBudgetRuleFormDefaults(
  input: BuildBudgetRuleFormDefaultsInput,
): BudgetRuleFormDefaults {
  if (isScratchCreate(input)) {
    return budgetRuleFormScratchDefaults(input);
  }

  const rawSource = input.sourcePayee?.trim() || input.initialPayee || "";
  const suggestions = payeeContainsSuggestions(rawSource);

  if (input.mode === "edit" && input.rule) {
    const amountMode = budgetRuleAmountModeFromBounds(
      input.rule.amountMin,
      input.rule.amountMax,
    );
    return {
      payeeContains: input.rule.payeeContains,
      flow: input.rule.flow,
      category: input.rule.category,
      displayPayee: input.rule.displayPayee ?? "",
      amountMode,
      amountMin: input.rule.amountMin,
      amountMax: input.rule.amountMax,
      exactAmount:
        amountMode === "exact"
          ? (input.rule.amountMin ?? input.rule.amountMax)
          : null,
      suggestions:
        suggestions.length > 0 ? suggestions : [input.rule.payeeContains],
    };
  }

  const initialPayee = input.initialPayee?.trim() ?? "";
  const extracted =
    initialPayee.toLowerCase() || payeeContainsFromDescription(rawSource);
  const hasBand =
    input.initialAmountMin != null || input.initialAmountMax != null;
  const amountMode: BudgetRuleAmountMode =
    input.initialAmountMode ?? (hasBand ? "range" : "any");
  const flow = input.initialFlow ?? "expense";

  return {
    payeeContains: extracted,
    flow,
    displayPayee: "",
    category: defaultCategoryForFlow(flow, input.initialCategory),
    amountMode,
    amountMin:
      amountMode === "range"
        ? (input.initialAmountMin ?? input.initialAmount ?? null)
        : null,
    amountMax:
      amountMode === "range"
        ? (input.initialAmountMax ?? input.initialAmount ?? null)
        : null,
    exactAmount:
      amountMode === "exact" &&
      input.initialAmount != null &&
      input.initialAmount > 0
        ? input.initialAmount
        : null,
    suggestions:
      suggestions.length > 0 ? suggestions : extracted ? [extracted] : [],
  };
}

/** The rule form's fields as typed — amounts are the raw input text. */
export type BudgetRuleFormValues = {
  payeeContains: string;
  flow: BudgetFlow;
  category: string;
  displayPayee: string;
  linkedContractId: string | null;
  amountMode: BudgetRuleAmountMode;
  amountMin: string;
  amountMax: string;
  exactAmount: string;
};

function amountSaveKey(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const value = parseBudgetMoneyInput(trimmed);
  // Unparseable stays as typed: it counts as a change, and submit explains it.
  return value == null ? `raw:${trimmed}` : String(value);
}

/**
 * What a save would store, as one comparable key. Two forms with the same key
 * save the same rule: "REWE " and "rewe", "12" and "12,00", any amount mode
 * that yields the same bounds. Edit keeps Save off while the key is unchanged.
 */
export function budgetRuleFormSaveKey(values: BudgetRuleFormValues): string {
  let amount: [string, string];
  if (values.amountMode === "exact") {
    const exact = amountSaveKey(values.exactAmount);
    amount = [exact, exact];
  } else if (values.amountMode === "range") {
    amount = [amountSaveKey(values.amountMin), amountSaveKey(values.amountMax)];
  } else {
    amount = ["", ""];
  }
  return JSON.stringify([
    normalizePayeeNeedle(values.payeeContains),
    values.flow,
    values.category,
    normalizeBudgetRuleDisplayPayee(values.displayPayee) ?? "",
    resolvedRuleLinkedContractId({
      category: values.category,
      linkedContractId: values.linkedContractId,
    }) ?? "",
    ...amount,
  ]);
}
