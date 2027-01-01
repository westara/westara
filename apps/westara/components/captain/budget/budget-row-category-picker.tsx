"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { type SyntheticEvent, useId, useState } from "react";

import { BudgetCategorySelect } from "@/components/captain/budget/budget-category-select";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetRowCategory } from "@/hooks/use-budget-row-category";
import { isUncategorizedBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { cn } from "@/lib/utils";

/** A split booking is sorted part by part in its own sheet. */
export function budgetRowTakesCategory(
  row: Pick<BudgetTransactionRow, "splitRole">,
): boolean {
  return row.splitRole == null;
}

/** The event came from the picker or from its list, which hangs in a portal. */
export function budgetRowCategoryOwnsEvent(event: SyntheticEvent): boolean {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  return (
    !event.currentTarget.contains(target) ||
    target.closest("[data-budget-row-category]") != null
  );
}

/**
 * The category of a booking, changed right where it stands. A long month has
 * many rows, so the full picker only mounts on the first click.
 */
export function BudgetRowCategoryPicker({
  row,
  rowCategory,
  className,
}: {
  row: BudgetTransactionRow;
  rowCategory: BudgetRowCategory;
  className?: string;
}) {
  const t = useTranslations("budget.review");
  const copy = useBudgetCopy();
  const id = useId();
  const [mounted, setMounted] = useState(false);
  // Show the pick at once; the row follows when it is saved.
  const [saving, setSaving] = useState<string | null>(null);
  const value = saving ?? row.category;
  const asks = isUncategorizedBudgetCategory(value);
  const label = asks ? t("choose") : copy.categoryLabel(value);
  const ariaLabel = t("rowAria", {
    label: rowCategory.labelFor(row),
    category: copy.categoryLabel(value),
  });
  const triggerClass = cn(
    "budget-row-category",
    asks && "budget-row-category--asks",
    className,
  );

  return (
    <span className="block min-w-0" data-budget-row-category>
      {mounted ? (
        <BudgetCategorySelect
          id={id}
          value={value}
          options={rowCategory.optionsFor(row.flow)}
          suggestionValue={rowCategory.suggestionFor(row)}
          copy={copy}
          flow={row.flow}
          ariaLabel={ariaLabel}
          triggerLabel={asks ? label : undefined}
          className={triggerClass}
          defaultOpen
          onValueChange={(next) => {
            setSaving(next);
            void rowCategory.save(row, next).finally(() => setSaving(null));
          }}
        />
      ) : (
        <button
          type="button"
          className={cn(
            "budget-form-select captain-touch inline-flex items-center justify-between gap-2 text-left",
            triggerClass,
          )}
          aria-haspopup="listbox"
          aria-expanded={false}
          aria-label={ariaLabel}
          onClick={() => setMounted(true)}
        >
          <span className="flex min-w-0 flex-1 items-center gap-2 font-medium text-foreground">
            {asks ? null : (
              <BudgetCategoryTile category={value} flow={row.flow} />
            )}
            <span className="min-w-0 truncate">{label}</span>
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground/45"
            aria-hidden
          />
        </button>
      )}
    </span>
  );
}
