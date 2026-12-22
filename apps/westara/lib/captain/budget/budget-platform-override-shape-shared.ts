/**
 * Platform category override shape and the pure merge onto a built-in list.
 * No import of the category catalog, so the catalog can call this without a cycle.
 */

export type BudgetPlatformOverrideFlow = "expense" | "income";

export type BudgetPlatformOverrideKind = "fixed" | "variable" | "one_time";

export type BudgetPlatformOverrideRecurrence =
  | "monthly"
  | "quarterly"
  | "half_yearly"
  | "yearly";

export type BudgetPlatformCategoryOption = {
  value: string;
  defaultKind: BudgetPlatformOverrideKind | null;
  defaultRecurrence: BudgetPlatformOverrideRecurrence | null;
  hint: string;
};

export type BudgetPlatformCategoryOverride = {
  flow: BudgetPlatformOverrideFlow;
  /** Must match a built-in category label for the flow. */
  label: string;
  hidden?: boolean;
  defaultKind?: BudgetPlatformOverrideKind;
  /** Omit = no patch; null = fixed bill without billing rhythm. */
  defaultRecurrence?: BudgetPlatformOverrideRecurrence | null;
  hint?: string;
};

export function findPlatformCategoryOverride(
  overrides: readonly BudgetPlatformCategoryOverride[],
  label: string,
  flow: BudgetPlatformOverrideFlow,
): BudgetPlatformCategoryOverride | undefined {
  const normalized = label.trim();
  return overrides.find(
    (row) => row.flow === flow && row.label.trim() === normalized,
  );
}

/** Merge ops overrides onto built-in catalog rows; drop hidden from pickers. */
export function applyPlatformCategoryOverrides(
  base: readonly BudgetPlatformCategoryOption[],
  flow: BudgetPlatformOverrideFlow,
  overrides: readonly BudgetPlatformCategoryOverride[] = [],
): BudgetPlatformCategoryOption[] {
  return base
    .map((option) => {
      const patch = findPlatformCategoryOverride(overrides, option.value, flow);
      if (!patch) return option;
      return {
        value: option.value,
        defaultKind: patch.defaultKind ?? option.defaultKind,
        defaultRecurrence:
          patch.defaultRecurrence !== undefined
            ? patch.defaultRecurrence
            : option.defaultRecurrence,
        hint: patch.hint ?? option.hint,
      };
    })
    .filter(
      (option) =>
        !findPlatformCategoryOverride(overrides, option.value, flow)?.hidden,
    );
}
