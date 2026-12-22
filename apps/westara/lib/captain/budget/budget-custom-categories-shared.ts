/** Client-safe household custom budget categories — synced via user_settings. */

import type {
  BudgetCategoryOption,
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_ENTRY_KINDS,
  BUDGET_EXPENSE_CATEGORY_VALUES,
  BUDGET_FLOWS,
  BUDGET_INCOME_CATEGORY_VALUES,
  BUDGET_RECURRENCES,
  isBudgetCategoryOption,
  isIncomeBudgetCategoryAlias,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetPlatformCategoryOverride,
  budgetCategoryOptionsWithPlatformOverrides,
} from "@/lib/captain/budget/budget-platform-overrides-shared";
import {
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export const BUDGET_CUSTOM_CATEGORIES_MAX = 40;

/** Internal option.hint token for custom categories (not user-facing copy). */
export const BUDGET_CUSTOM_CATEGORY_HINT = "Custom category";

export const BUDGET_CUSTOM_CATEGORIES_QUERY_KEY = [
  "budget-custom-categories",
] as const;

export function budgetCustomCategoriesQueryKey(
  person?: string | null,
): readonly ["budget-custom-categories", string] {
  const raw =
    person !== undefined
      ? person
      : typeof window === "undefined"
        ? null
        : new URLSearchParams(window.location.search).get("person");
  return [
    "budget-custom-categories",
    serializeHouseholdPersonFilter(parseHouseholdPersonFilter(raw)),
  ] as const;
}

export const BUDGET_DEFAULT_CATEGORIES_STORAGE_KEY =
  "captain:budget-default-categories";

export type BudgetCustomCategory = {
  label: string;
  flow: BudgetFlow;
  defaultKind: BudgetEntryKind;
  defaultRecurrence: BudgetRecurrence;
};

export function isBudgetEntryKind(value: string): value is BudgetEntryKind {
  return (BUDGET_ENTRY_KINDS as readonly string[]).includes(value);
}

export function isBudgetFlow(value: string): value is BudgetFlow {
  return (BUDGET_FLOWS as readonly string[]).includes(value);
}

export function normalizeBudgetCustomCategoryLabel(label: string): string {
  return label.trim().slice(0, 48);
}

export function customCategoryKey(
  category: Pick<BudgetCustomCategory, "label" | "flow">,
): string {
  return `${category.flow}:${normalizeBudgetCustomCategoryLabel(category.label)}`;
}

export function findBudgetCustomCategory(
  categories: readonly BudgetCustomCategory[],
  label: string,
  flow: BudgetFlow,
): BudgetCustomCategory | undefined {
  const normalized = normalizeBudgetCustomCategoryLabel(label);
  return categories.find(
    (row) =>
      row.flow === flow &&
      normalizeBudgetCustomCategoryLabel(row.label) === normalized,
  );
}

/** Picker sentinel for “create a category”. Never stored as a label. */
export const BUDGET_CUSTOM_CATEGORY_CREATE_VALUE = "__custom__";

export type BudgetCustomCategoryInsertDefaults = {
  defaultKind?: BudgetEntryKind;
  defaultRecurrence?: BudgetRecurrence;
};

/**
 * Row to append on confirm. Null for an empty name, the create sentinel,
 * a built-in, a label already saved, or a list already at the cap.
 * A second call in the same save must see the first row in `existing`.
 */
export function budgetCustomCategoryToInsert(
  label: string,
  flow: BudgetFlow,
  existing: readonly BudgetCustomCategory[],
  defaults?: BudgetCustomCategoryInsertDefaults,
): BudgetCustomCategory | null {
  const normalized = normalizeBudgetCustomCategoryLabel(label);
  if (!normalized || normalized === BUDGET_CUSTOM_CATEGORY_CREATE_VALUE) {
    return null;
  }
  if (existing.length >= BUDGET_CUSTOM_CATEGORIES_MAX) return null;
  if (isBuiltInBudgetCategory(normalized, flow)) return null;
  if (findBudgetCustomCategory(existing, normalized, flow)) return null;

  const defaultKind = defaults?.defaultKind ?? "variable";
  const requested = defaults?.defaultRecurrence ?? "monthly";
  return {
    label: normalized,
    flow,
    defaultKind,
    defaultRecurrence: defaultKind === "fixed" ? requested : "monthly",
  };
}

/** Labels present in `previous` but not in `next` — used to cascade budget data. */
export function removedBudgetCustomCategories(
  previous: readonly BudgetCustomCategory[],
  next: readonly BudgetCustomCategory[],
): BudgetCustomCategory[] {
  const nextKeys = new Set(next.map((row) => customCategoryKey(row)));
  return previous.filter((row) => !nextKeys.has(customCategoryKey(row)));
}

export type BudgetCustomCategoryIdentity = Pick<
  BudgetCustomCategory,
  "label" | "flow"
>;

/** Identity change for one household label. Null when only defaults change. */
export type BudgetCustomCategoryRename = {
  from: BudgetCustomCategoryIdentity;
  to: BudgetCustomCategoryIdentity;
};

export function budgetCustomCategoriesEqual(
  left: BudgetCustomCategory,
  right: BudgetCustomCategory,
): boolean {
  return (
    left.label === right.label &&
    left.flow === right.flow &&
    left.defaultKind === right.defaultKind &&
    left.defaultRecurrence === right.defaultRecurrence
  );
}

/**
 * Replace one household category in place.
 * A label or flow change is a rename so callers can move existing budget rows
 * instead of treating the old key as a deletion.
 */
export function planBudgetCustomCategoryUpdate(
  categories: readonly BudgetCustomCategory[],
  from: BudgetCustomCategoryIdentity,
  to: BudgetCustomCategory,
):
  | {
      ok: true;
      categories: BudgetCustomCategory[];
      rename: BudgetCustomCategoryRename | null;
    }
  | { ok: false; reason: "missing" | "duplicate" } {
  const nextRow: BudgetCustomCategory = {
    label: normalizeBudgetCustomCategoryLabel(to.label),
    flow: to.flow,
    defaultKind: to.defaultKind,
    defaultRecurrence:
      to.defaultKind === "fixed" ? to.defaultRecurrence : "monthly",
  };
  if (!nextRow.label) return { ok: false, reason: "missing" };

  const fromKey = customCategoryKey(from);
  const toKey = customCategoryKey(nextRow);
  const index = categories.findIndex(
    (row) => customCategoryKey(row) === fromKey,
  );
  if (index < 0) return { ok: false, reason: "missing" };
  if (
    fromKey !== toKey &&
    categories.some((row) => customCategoryKey(row) === toKey)
  ) {
    return { ok: false, reason: "duplicate" };
  }

  const next = categories.map((row, rowIndex) =>
    rowIndex === index ? nextRow : row,
  );
  const source = categories[index];
  if (!source) return { ok: false, reason: "missing" };

  const rename =
    fromKey === toKey
      ? null
      : {
          from: {
            label: normalizeBudgetCustomCategoryLabel(source.label),
            flow: source.flow,
          },
          to: { label: nextRow.label, flow: nextRow.flow },
        };

  return { ok: true, categories: next, rename };
}

export function isBuiltInBudgetCategory(
  label: string,
  flow: BudgetFlow,
): boolean {
  const normalized = normalizeBudgetCustomCategoryLabel(label);
  if (isBudgetCategoryOption(normalized, flow)) return true;
  return flow === "income" && isIncomeBudgetCategoryAlias(normalized);
}

export function normalizeBudgetCustomCategories(
  raw: unknown,
): BudgetCustomCategory[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const out: BudgetCustomCategory[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const label = normalizeBudgetCustomCategoryLabel(
      typeof row.label === "string" ? row.label : "",
    );
    if (!label) continue;

    const flowRaw = row.flow;
    if (typeof flowRaw !== "string" || !isBudgetFlow(flowRaw)) continue;
    const flow = flowRaw;

    if (isBuiltInBudgetCategory(label, flow)) continue;

    const kindRaw = row.defaultKind;
    if (typeof kindRaw !== "string" || !isBudgetEntryKind(kindRaw)) continue;
    const defaultKind = kindRaw;

    const recurrenceRaw = row.defaultRecurrence;
    const defaultRecurrence =
      typeof recurrenceRaw === "string" &&
      (BUDGET_RECURRENCES as readonly string[]).includes(recurrenceRaw)
        ? (recurrenceRaw as BudgetRecurrence)
        : "monthly";

    const key = customCategoryKey({ label, flow });
    if (seen.has(key)) continue;
    seen.add(key);

    out.push({
      label,
      flow,
      defaultKind,
      defaultRecurrence:
        defaultKind === "fixed" ? defaultRecurrence : "monthly",
    });

    if (out.length >= BUDGET_CUSTOM_CATEGORIES_MAX) break;
  }

  return out;
}

/** Legacy localStorage names → expense variable rows for one-time migration. */
export function legacyLocalCustomCategoriesToRows(
  labels: string[],
): BudgetCustomCategory[] {
  return normalizeBudgetCustomCategories(
    labels.map((label) => ({
      label,
      flow: "expense",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
    })),
  );
}

export function customCategoriesForFlow(
  categories: readonly BudgetCustomCategory[],
  flow: BudgetFlow,
): BudgetCustomCategory[] {
  return categories.filter((row) => row.flow === flow);
}

export function customCategoryLabelsForFlow(
  categories: readonly BudgetCustomCategory[],
  flow: BudgetFlow,
): string[] {
  return customCategoriesForFlow(categories, flow).map((row) => row.label);
}

/** Built-in + household custom options for dropdowns (deduped, canonical first). */
export function budgetCategoryOptionsWithCustom(
  flow: BudgetFlow,
  custom: readonly BudgetCustomCategory[] = [],
  platform: readonly BudgetPlatformCategoryOverride[] = [],
): BudgetCategoryOption[] {
  const canonical = budgetCategoryOptionsWithPlatformOverrides(flow, platform);
  const customOpts = customCategoriesForFlow(custom, flow)
    .filter((row) => !canonical.some((option) => option.value === row.label))
    .map((row) => ({
      value: row.label,
      defaultKind: row.defaultKind,
      defaultRecurrence: row.defaultRecurrence,
      /** Stable token — not display copy; filter with BUDGET_CUSTOM_CATEGORY_HINT. */
      hint: BUDGET_CUSTOM_CATEGORY_HINT,
    }));

  const merged = [...canonical, ...customOpts];
  return merged.filter(
    (option, index, self) =>
      self.findIndex((row) => row.value === option.value) === index,
  );
}

export function resolveBudgetCategoryPalette(
  custom: readonly BudgetCustomCategory[] = [],
): string[] {
  const merged = [
    ...BUDGET_EXPENSE_CATEGORY_VALUES,
    ...BUDGET_INCOME_CATEGORY_VALUES,
    ...custom.map((row) => row.label),
  ];
  return [...new Set(merged)];
}

export function readLegacyCustomBudgetCategoryLabels(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(
      BUDGET_DEFAULT_CATEGORIES_STORAGE_KEY,
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === "string")
      .map((v) => normalizeBudgetCustomCategoryLabel(v))
      .filter(Boolean)
      .slice(0, BUDGET_CUSTOM_CATEGORIES_MAX);
  } catch {
    return [];
  }
}

export function clearLegacyCustomBudgetCategoryStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BUDGET_DEFAULT_CATEGORIES_STORAGE_KEY);
  } catch {
    // ignore
  }
}
