"use client";

import { Plus } from "lucide-react";
import { BudgetMoneyAmountField } from "@/components/captain/budget/budget-money-amount-field";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { Label } from "@/components/ui/label";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetCategoryOption } from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import { cn } from "@/lib/utils";

export type BudgetSplitEditorPartView = {
  key: string;
  amount: string;
  category: string;
  notes?: string | null;
};

type BudgetTransactionSplitFieldsProps = {
  formId: string;
  copy: BudgetCopy;
  parts: readonly BudgetSplitEditorPartView[];
  remainderCategory: string;
  remainderDisplay: string | null;
  remainderNegative: boolean;
  transferBlocked?: boolean;
  cashRemainder?: boolean;
  categories: readonly BudgetCategoryOption[];
  disabled?: boolean;
  onPartAmountChange: (key: string, amount: string) => void;
  onPartCategoryChange: (key: string, category: string) => void;
  onRemovePart: (key: string) => void;
  onAddPart: () => void;
  onEqualSplit: () => void;
  onRemainderCategoryChange: (category: string) => void;
};

export function BudgetTransactionSplitFields({
  formId,
  copy,
  parts,
  remainderCategory,
  remainderDisplay,
  remainderNegative,
  transferBlocked = false,
  cashRemainder = false,
  categories,
  disabled = false,
  onPartAmountChange,
  onPartCategoryChange,
  onRemovePart,
  onAddPart,
  onEqualSplit,
  onRemainderCategoryChange,
}: BudgetTransactionSplitFieldsProps) {
  const mini = copy.miniSheet;
  const formLabelClass =
    "budget-form-label text-xs font-medium tracking-normal normal-case";

  return (
    <div className="budget-form-stack">
      <div className="space-y-3 border-b border-border/30 pb-3">
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
          <div className="budget-form-field min-w-0">
            <Label className={formLabelClass}>{mini.splitRemainder}</Label>
            <p
              className={cn(
                "flex h-11 items-center font-mono text-base font-semibold tabular-nums sm:text-sm",
                remainderNegative
                  ? "text-[var(--captain-crimson)]"
                  : "text-foreground",
              )}
            >
              {remainderDisplay ? (
                <FormattedAmount text={remainderDisplay} />
              ) : (
                "—"
              )}
            </p>
            {remainderNegative ? (
              <p className="budget-form-field__meta text-[var(--captain-crimson)]">
                {mini.splitRemainderNegative}
              </p>
            ) : transferBlocked ? (
              <p className="budget-form-field__meta text-[var(--captain-crimson)]">
                {mini.splitNoTransfer}
              </p>
            ) : cashRemainder ? (
              <p className="budget-form-field__meta">{mini.splitCashHint}</p>
            ) : null}
          </div>
          <BudgetWritableCategoryField
            id={`${formId}-split-remainder-category`}
            fieldClassName="budget-form-field min-w-0"
            label={mini.categoryLabel}
            ariaLabel={mini.splitRemainder}
            className="budget-form-select captain-touch h-11 w-full"
            category={remainderCategory}
            onCategoryChange={onRemainderCategoryChange}
            options={categories}
            copy={copy}
            flow="expense"
            iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
            disabled={disabled}
          />
        </div>
      </div>

      {parts.map((part, index) => (
        <div
          key={part.key}
          className={cn(
            "space-y-3",
            index < parts.length - 1 && "border-b border-border/30 pb-3",
          )}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <BudgetMoneyAmountField
              id={`${formId}-split-amount-${part.key}`}
              label={`${mini.amountLabel} ${index + 1}`}
              currencyCode={copy.form.amountCurrency}
              currencySymbol={copy.form.amountCurrencySymbol || "€"}
              value={part.amount}
              onChange={(value) => onPartAmountChange(part.key, value)}
              format="money"
              placeholder=""
              disabled={disabled}
              className="min-w-0"
            />
            <BudgetWritableCategoryField
              id={`${formId}-split-category-${part.key}`}
              fieldClassName="budget-form-field min-w-0"
              label={mini.categoryLabel}
              ariaLabel={mini.categoryLabel}
              className="budget-form-select captain-touch h-11 w-full"
              category={part.category}
              onCategoryChange={(value) =>
                onPartCategoryChange(part.key, value)
              }
              options={categories}
              copy={copy}
              flow="expense"
              iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
              disabled={disabled}
            />
          </div>
          {parts.length > 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="captain-touch h-11 justify-start px-0 text-muted-foreground hover:bg-transparent hover:text-foreground sm:h-9"
              disabled={disabled}
              onClick={() => onRemovePart(part.key)}
            >
              {mini.splitRemovePart}
            </Button>
          ) : null}
        </div>
      ))}

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="captain-touch captain-type-meta h-11 px-0 font-medium text-muted-foreground hover:bg-transparent hover:text-foreground sm:h-8"
          disabled={disabled}
          onClick={onEqualSplit}
        >
          {mini.splitEqual}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="captain-touch captain-type-meta h-11 gap-1.5 px-0 font-medium text-muted-foreground hover:bg-transparent hover:text-foreground sm:h-8"
          disabled={disabled}
          onClick={onAddPart}
        >
          <Plus className="size-3.5" aria-hidden />
          {mini.splitAddPart}
        </Button>
      </div>
    </div>
  );
}
