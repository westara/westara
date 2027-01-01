"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { BudgetRowRuleOffer } from "@/components/captain/budget/budget-row-rule-offer";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetRowCategory } from "@/hooks/use-budget-row-category";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { cn } from "@/lib/utils";

/**
 * A booking that just got its category in the "No category" list. It stays
 * where it is, ticked, with the way back right next to it.
 */
export function BudgetRowSettledCategory({
  row,
  rowCategory,
  stacked = false,
}: {
  row: BudgetTransactionRow;
  rowCategory: BudgetRowCategory;
  /** Undo under the name, where the column is narrow. */
  stacked?: boolean;
}) {
  const t = useTranslations("budget.review");
  const copy = useBudgetCopy();
  const undoRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);

  // The picker that had the focus is gone. Keep keyboard users in the row.
  useEffect(() => {
    if (document.activeElement === document.body) {
      undoRef.current?.focus({ preventScroll: true });
    }
  }, []);

  return (
    <span
      className={cn(
        "flex min-w-0 text-sm",
        stacked ? "flex-col items-start" : "min-h-10 items-center gap-1.5",
      )}
      data-budget-row-category
      data-budget-row-settled
    >
      <span className="flex max-w-full min-w-0 items-center gap-1.5">
        <Check
          className="size-4 shrink-0 text-[var(--captain-gold)]"
          strokeWidth={2.5}
          aria-hidden
        />
        <span className="min-w-0 truncate font-medium text-foreground">
          {copy.categoryLabel(row.category)}
        </span>
      </span>
      {stacked ? null : (
        <span className="text-muted-foreground" aria-hidden>
          ·
        </span>
      )}
      <span
        className={cn(
          "flex items-center gap-x-3",
          stacked && "ml-[1.375rem] min-h-6",
        )}
      >
        <button
          ref={undoRef}
          type="button"
          disabled={busy}
          aria-label={t("undoAria", { label: rowCategory.labelFor(row) })}
          className={cn(
            "captain-touch captain-focus-ring inline-flex shrink-0 items-center rounded-sm text-muted-foreground underline underline-offset-4 hover:text-foreground",
            stacked ? "min-h-6" : "min-h-10",
          )}
          onClick={() => {
            setBusy(true);
            void rowCategory.clear(row).finally(() => setBusy(false));
          }}
        >
          {t("undo")}
        </button>
        <BudgetRowRuleOffer
          key={row.category}
          row={row}
          rowCategory={rowCategory}
          className={stacked ? "min-h-6" : "min-h-10"}
        />
      </span>
    </span>
  );
}
