"use client";

import { type ReactNode, useState } from "react";
import {
  type BudgetCategoryEmptyOption,
  BudgetCategorySelect,
} from "@/components/captain/budget/budget-category-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import type {
  BudgetCategoryOption,
  BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCategoryIconStyle } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  BUDGET_CUSTOM_CATEGORY_CREATE_VALUE,
  normalizeBudgetCustomCategoryLabel,
} from "@/lib/captain/budget/budget-custom-categories-shared";
import { cn } from "@/lib/utils";

const FORM_LABEL_CLASS =
  "budget-form-label text-xs font-medium tracking-normal normal-case";

type BudgetWritableCategoryFieldProps = {
  id: string;
  category: string;
  onCategoryChange: (category: string) => void;
  options: readonly BudgetCategoryOption[];
  copy: BudgetCopy;
  ariaLabel: string;
  flow?: BudgetFlow;
  /** Omit when the parent row already names the category. */
  label?: string;
  labelClassName?: string;
  fieldClassName?: string;
  className?: string;
  hint?: string | null;
  note?: ReactNode;
  suggestionValue?: string | null;
  emptyOption?: BudgetCategoryEmptyOption;
  iconStyle?: BudgetCategoryIconStyle;
  /** Name field only. The picker has no disabled state. */
  disabled?: boolean;
};

export function BudgetWritableCategoryField({
  id,
  category,
  onCategoryChange,
  options,
  copy,
  ariaLabel,
  flow = "expense",
  label,
  labelClassName,
  fieldClassName,
  className,
  hint,
  note,
  suggestionValue,
  emptyOption,
  iconStyle,
  disabled = false,
}: BudgetWritableCategoryFieldProps) {
  const [drafting, setDrafting] = useState(false);
  const [draft, setDraft] = useState("");
  const [trackedCategory, setTrackedCategory] = useState(category);
  const [emitted, setEmitted] = useState<string | null>(null);
  const labelClass = labelClassName ?? FORM_LABEL_CLASS;

  if (category !== trackedCategory) {
    setTrackedCategory(category);
    if (
      drafting &&
      category &&
      category !== emitted &&
      category !== normalizeBudgetCustomCategoryLabel(draft)
    ) {
      setDrafting(false);
      setDraft("");
      setEmitted(null);
    }
  }

  function handleSelect(next: string) {
    if (next === BUDGET_CUSTOM_CATEGORY_CREATE_VALUE) {
      setEmitted("");
      setDrafting(true);
      setDraft("");
      onCategoryChange("");
      return;
    }
    setDrafting(false);
    setDraft("");
    setEmitted(null);
    onCategoryChange(next);
  }

  function handleDraft(raw: string) {
    const next = raw.slice(0, 48);
    const normalized = normalizeBudgetCustomCategoryLabel(next);
    setEmitted(normalized);
    setDraft(next);
    onCategoryChange(normalized);
  }

  return (
    <div className={cn(fieldClassName)}>
      {label ? (
        <Label htmlFor={id} className={labelClass}>
          {label}
        </Label>
      ) : null}
      <BudgetCategorySelect
        id={id}
        ariaLabel={ariaLabel}
        className={className}
        flow={flow}
        iconStyle={iconStyle}
        value={drafting ? BUDGET_CUSTOM_CATEGORY_CREATE_VALUE : category}
        triggerLabel={drafting ? copy.form.createCustomCategory : undefined}
        options={options}
        emptyOption={emptyOption}
        suggestionValue={suggestionValue}
        trailingOptions={[
          {
            value: BUDGET_CUSTOM_CATEGORY_CREATE_VALUE,
            label: copy.form.createCustomCategory,
          },
        ]}
        copy={copy}
        onValueChange={handleSelect}
      />
      {!drafting && hint ? (
        <p className="budget-form-field__meta">{hint}</p>
      ) : null}
      {drafting ? (
        <div className="budget-form-field">
          <Label htmlFor={`${id}-name`} className={labelClass}>
            {copy.form.customCategoryName}
          </Label>
          <Input
            id={`${id}-name`}
            className="budget-form-input h-11 w-full py-0"
            value={draft}
            onChange={(event) => handleDraft(event.target.value)}
            placeholder={copy.form.customCategoryPlaceholder}
            disabled={disabled}
            autoFocus
            maxLength={48}
          />
          <p className="budget-form-field__meta">
            {copy.form.customCategoryHint}
          </p>
        </div>
      ) : null}
      {note}
    </div>
  );
}
