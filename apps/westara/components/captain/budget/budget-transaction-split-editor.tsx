"use client";

import type { Dispatch, SetStateAction } from "react";

import {
  type BudgetSplitEditorPartView,
  BudgetTransactionSplitFields,
} from "@/components/captain/budget/budget-transaction-split-fields";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { Button } from "@/components/ui/button";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetCategoryOption } from "@/lib/captain/budget/budget-categories-shared";
import { cn } from "@/lib/utils";

const META_LINK_CLASS =
  "captain-touch captain-type-meta h-11 px-0 font-medium text-muted-foreground hover:bg-transparent hover:text-foreground sm:h-8";

export function BudgetTransactionSplitParkedWell({
  hint,
  unsplitLabel,
  disabled,
  onUnsplit,
}: {
  hint: string;
  unsplitLabel: string;
  disabled?: boolean;
  onUnsplit: () => void;
}) {
  return (
    <div className="budget-form-section budget-form-section--work">
      <p className="budget-form-field__meta">{hint}</p>
      <BudgetTransactionUnsplitAction
        label={unsplitLabel}
        disabled={disabled}
        onUnsplit={onUnsplit}
      />
    </div>
  );
}

export function BudgetTransactionUnsplitAction({
  label,
  disabled,
  onUnsplit,
}: {
  label: string;
  disabled?: boolean;
  onUnsplit: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={META_LINK_CLASS}
      data-testid="budget-tx-unsplit"
      disabled={disabled}
      onClick={() => {
        void onUnsplit();
      }}
    >
      {label}
    </Button>
  );
}

type BudgetTransactionSplitEditorProps = {
  formId: string;
  copy: BudgetCopy;
  title: string;
  helpHref: string;
  helpLabel: string;
  helpAria: string;
  leaveLabel: string;
  leaveTestId: string;
  onLeave: () => void;
  parts: readonly BudgetSplitEditorPartView[];
  setParts: Dispatch<SetStateAction<BudgetSplitEditorPartView[]>>;
  remainderCategory: string;
  remainderDisplay: string | null;
  remainderNegative: boolean;
  transferBlocked?: boolean;
  cashRemainder?: boolean;
  categories: readonly BudgetCategoryOption[];
  disabled?: boolean;
  onAddPart: () => void;
  onEqualSplit: () => void;
  onRemainderCategoryChange: (category: string) => void;
};

export function BudgetTransactionSplitEditor({
  formId,
  copy,
  title,
  helpHref,
  helpLabel,
  helpAria,
  leaveLabel,
  leaveTestId,
  onLeave,
  parts,
  setParts,
  remainderCategory,
  remainderDisplay,
  remainderNegative,
  transferBlocked = false,
  cashRemainder = false,
  categories,
  disabled,
  onAddPart,
  onEqualSplit,
  onRemainderCategoryChange,
}: BudgetTransactionSplitEditorProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1">
          <h3 className="captain-type-label m-0 font-medium text-muted-foreground">
            {title}
          </h3>
          <CaptainHelpTopicLink
            href={helpHref}
            label={helpLabel}
            ariaLabel={helpAria}
            variant="icon"
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(META_LINK_CLASS, "justify-end")}
          data-testid={leaveTestId}
          disabled={disabled}
          onClick={onLeave}
        >
          {leaveLabel}
        </Button>
      </div>
      <BudgetTransactionSplitFields
        formId={formId}
        copy={copy}
        parts={parts}
        remainderCategory={remainderCategory}
        remainderDisplay={remainderDisplay}
        remainderNegative={remainderNegative}
        transferBlocked={transferBlocked}
        cashRemainder={cashRemainder}
        categories={categories}
        disabled={disabled}
        onPartAmountChange={(key, amount) => {
          setParts((current) =>
            current.map((part) =>
              part.key === key ? { ...part, amount } : part,
            ),
          );
        }}
        onPartCategoryChange={(key, category) => {
          setParts((current) =>
            current.map((part) =>
              part.key === key ? { ...part, category } : part,
            ),
          );
        }}
        onRemovePart={(key) => {
          setParts((current) => current.filter((part) => part.key !== key));
        }}
        onAddPart={onAddPart}
        onEqualSplit={onEqualSplit}
        onRemainderCategoryChange={onRemainderCategoryChange}
      />
    </div>
  );
}
