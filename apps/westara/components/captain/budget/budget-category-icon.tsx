"use client";

import {
  BUDGET_CATEGORY_ICON_STYLE,
  type BudgetCategoryIconStyle,
  resolveBudgetCategoryIconKey,
} from "@/lib/captain/budget/budget-category-icons-shared";
import { BUDGET_CATEGORY_LUCIDE_ICONS } from "@/lib/captain/budget/budget-category-lucide-icons";
import { cn } from "@/lib/utils";

import { BUDGET_CATEGORY_WESTARA_ICONS } from "./budget-category-westara-icons";

type BudgetCategoryIconProps = {
  /** Canonical DB category value (EN), not a localized label. */
  category: string;
  className?: string;
  /** Override product default (`BUDGET_CATEGORY_ICON_STYLE`) for previews. */
  style?: BudgetCategoryIconStyle;
};

/**
 * Quiet category glyph for tables, pickers, and chips.
 * Product default is Westara monoline; pass `style="lucide"` only for rollback.
 */
export function BudgetCategoryIcon({
  category,
  className,
  style = BUDGET_CATEGORY_ICON_STYLE,
}: BudgetCategoryIconProps) {
  const key = resolveBudgetCategoryIconKey(category);
  // Lucide reads well at ~18px; Westara monoline needs a bit more optical weight.
  const glyphClass = cn(
    style === "westara"
      ? "size-[1.375rem] shrink-0 text-muted-foreground/80"
      : "size-[1.125rem] shrink-0 text-muted-foreground/80",
    className,
  );

  if (style === "lucide") {
    const Lucide = BUDGET_CATEGORY_LUCIDE_ICONS[key];
    return <Lucide className={glyphClass} strokeWidth={1.75} aria-hidden />;
  }

  const Westara = BUDGET_CATEGORY_WESTARA_ICONS[key];
  return <Westara className={glyphClass} />;
}
