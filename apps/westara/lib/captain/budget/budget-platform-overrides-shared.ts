/**
 * Platform-wide built-in budget category overrides (ops-managed).
 * Household custom categories remain in user_settings.
 */

import type {
  BudgetCategoryOption,
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_ENTRY_KINDS,
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
  BUDGET_FLOWS,
  BUDGET_INCOME_CATEGORY_OPTIONS,
  BUDGET_RECURRENCES,
  isBudgetCategoryOption,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  applyPlatformCategoryOverrides,
  type BudgetPlatformCategoryOverride,
  findPlatformCategoryOverride,
} from "@/lib/captain/budget/budget-platform-override-shape-shared";

export type { BudgetPlatformCategoryOverride };
export { findPlatformCategoryOverride };

export const BUDGET_PLATFORM_OVERRIDES_QUERY_KEY = [
  "budget-platform-overrides",
] as const;

export const PLATFORM_BUDGET_SETTINGS_ID = "default" as const;

export function platformOverrideKey(
  row: Pick<BudgetPlatformCategoryOverride, "flow" | "label">,
): string {
  return `${row.flow}:${row.label.trim()}`;
}

export function normalizeBudgetPlatformOverrides(
  raw: unknown,
): BudgetPlatformCategoryOverride[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const out: BudgetPlatformCategoryOverride[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;

    const flowRaw = row.flow;
    if (typeof flowRaw !== "string" || !isBudgetFlow(flowRaw)) continue;
    const flow = flowRaw;

    const label =
      typeof row.label === "string" ? row.label.trim().slice(0, 64) : "";
    if (!label || !isBudgetCategoryOption(label, flow)) continue;

    const key = platformOverrideKey({ flow, label });
    if (seen.has(key)) continue;
    seen.add(key);

    const override: BudgetPlatformCategoryOverride = { flow, label };

    if (row.hidden === true) {
      override.hidden = true;
    }

    const kindRaw = row.defaultKind;
    if (
      typeof kindRaw === "string" &&
      (BUDGET_ENTRY_KINDS as readonly string[]).includes(kindRaw)
    ) {
      override.defaultKind = kindRaw as BudgetEntryKind;
    }

    if ("defaultRecurrence" in row) {
      const recurrenceRaw = row.defaultRecurrence;
      if (recurrenceRaw === null) {
        override.defaultRecurrence = null;
      } else if (
        typeof recurrenceRaw === "string" &&
        (BUDGET_RECURRENCES as readonly string[]).includes(recurrenceRaw)
      ) {
        override.defaultRecurrence = recurrenceRaw as BudgetRecurrence;
      }
    }

    if (typeof row.hint === "string") {
      const hint = row.hint.trim().slice(0, 120);
      if (hint) override.hint = hint;
    }

    const hasPatch =
      override.hidden === true ||
      override.defaultKind != null ||
      "defaultRecurrence" in override ||
      override.hint != null;

    if (hasPatch) {
      out.push(override);
    }
  }

  return out;
}

function builtInCategoryOptionsForFlow(
  flow: BudgetFlow,
): readonly BudgetCategoryOption[] {
  return flow === "income"
    ? BUDGET_INCOME_CATEGORY_OPTIONS
    : BUDGET_EXPENSE_CATEGORY_OPTIONS;
}

export function budgetCategoryOptionsWithPlatformOverrides(
  flow: BudgetFlow,
  overrides: readonly BudgetPlatformCategoryOverride[] = [],
): BudgetCategoryOption[] {
  return applyPlatformCategoryOverrides(
    builtInCategoryOptionsForFlow(flow),
    flow,
    overrides,
  );
}

function isBudgetFlow(value: string): value is BudgetFlow {
  return (BUDGET_FLOWS as readonly string[]).includes(value);
}
