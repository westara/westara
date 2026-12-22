"use client";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { buildBudgetCategoryHoverText } from "@/lib/captain/budget/budget-category-hover-shared";
import { cn } from "@/lib/utils";

type BudgetCategoryHoverLabelProps = {
  /** Localized category name shown in the cell. */
  label: string;
  /** Short definition from `categoryHints` (may be missing for custom cats). */
  hint?: string | null;
  className?: string;
};

/**
 * Calm category label for dense Actuals lists.
 * Shows the Budget category definition on hover/focus — no ⓘ per row.
 * Uses a non-button trigger so it stays safe inside clickable table rows.
 */
export function BudgetCategoryHoverLabel({
  label,
  hint,
  className,
}: BudgetCategoryHoverLabelProps) {
  const hoverText = buildBudgetCategoryHoverText(hint);

  if (!hoverText) {
    return <span className={className}>{label}</span>;
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              "inline max-w-full cursor-help truncate rounded-sm text-inherit",
              "underline decoration-dotted decoration-muted-foreground/30 underline-offset-2",
              "transition-[text-decoration-color] duration-200",
              "hover:decoration-muted-foreground/55",
              className,
            )}
            // Native fallback for touch long-press / environments without rich tooltips.
            title={hoverText}
          />
        }
      >
        {label}
      </TooltipTrigger>
      <TooltipContent
        variant="panel"
        side="top"
        align="start"
        className="max-w-[16rem] leading-relaxed"
      >
        {hoverText}
      </TooltipContent>
    </Tooltip>
  );
}
