"use client";

import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { Button } from "@/components/ui/button";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import { CASH_WITHDRAWAL_SPENDING_CATEGORY } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  type BudgetCategoryOption,
} from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import { cn } from "@/lib/utils";

export type SuggestCashChoiceCopy = {
  cashChoiceLabel: string;
  cashSpending: string;
  cashSpendingHint: string;
  cashTransfer: string;
  cashTransferHint: string;
  categoryLabel: string;
};

export function BudgetRulesSuggestCashFields({
  formId,
  clientKey,
  cashMode,
  hasPortemonnaie,
  category,
  categories,
  suggestionValue,
  budgetCopy,
  copy,
  onPatch,
}: {
  formId: string;
  clientKey: string;
  cashMode: "spending" | "transfer";
  /** When a Portemonnaie exists, the transfer is the default and spending is the opt-out. */
  hasPortemonnaie: boolean;
  category: string;
  categories: readonly BudgetCategoryOption[];
  suggestionValue?: string | null;
  budgetCopy: BudgetCopy;
  copy: SuggestCashChoiceCopy;
  onPatch: (patch: {
    cashMode?: "spending" | "transfer";
    category?: string;
    flow?: "expense";
    destinationAccountId?: string | null;
  }) => void;
}) {
  const transferButton = (
    <Button
      type="button"
      variant="outline"
      className={cn(
        "captain-touch h-11 w-full px-2",
        cashMode === "transfer" &&
          "border-[var(--captain-gold)]/40 bg-[color-mix(in_srgb,var(--captain-gold)_8%,transparent)]",
      )}
      onClick={() =>
        onPatch({
          cashMode: "transfer",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          flow: "expense",
        })
      }
    >
      {copy.cashTransfer}
    </Button>
  );
  const spendingButton = (
    <Button
      type="button"
      variant="outline"
      className={cn(
        "captain-touch h-11 w-full px-2",
        cashMode === "spending" &&
          "border-[var(--captain-gold)]/40 bg-[color-mix(in_srgb,var(--captain-gold)_8%,transparent)]",
      )}
      onClick={() =>
        onPatch({
          cashMode: "spending",
          category:
            category === BUDGET_ACCOUNT_TRANSFER_CATEGORY
              ? CASH_WITHDRAWAL_SPENDING_CATEGORY
              : category,
          flow: "expense",
          destinationAccountId: null,
        })
      }
    >
      {copy.cashSpending}
    </Button>
  );

  return (
    <>
      {hasPortemonnaie ? (
        <div className="space-y-1">
          <span className="captain-type-meta text-muted-foreground">
            {copy.cashChoiceLabel}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {transferButton}
            {spendingButton}
          </div>
          <p className="captain-type-meta leading-relaxed text-muted-foreground">
            {cashMode === "spending"
              ? copy.cashSpendingHint
              : copy.cashTransferHint}
          </p>
        </div>
      ) : (
        <p className="captain-type-meta leading-relaxed text-muted-foreground">
          {copy.cashSpendingHint}
        </p>
      )}
      {cashMode === "spending" ? (
        <BudgetWritableCategoryField
          id={`${formId}-${clientKey}-cat`}
          fieldClassName="space-y-1"
          label={copy.categoryLabel}
          labelClassName="captain-type-meta text-muted-foreground"
          ariaLabel={copy.categoryLabel}
          className="budget-form-select captain-touch h-11 w-full min-h-11 sm:h-10 sm:min-h-10"
          category={category}
          onCategoryChange={(next) =>
            onPatch({ category: next, flow: "expense" })
          }
          options={categories}
          copy={budgetCopy}
          flow="expense"
          suggestionValue={suggestionValue}
          iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
        />
      ) : null}
    </>
  );
}
