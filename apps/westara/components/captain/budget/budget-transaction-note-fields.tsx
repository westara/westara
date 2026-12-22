"use client";

import type { FocusEvent } from "react";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  BUDGET_BOOKING_NOTE_MAX_LEN,
  budgetBookingNoteIsSealed,
} from "@/lib/captain/budget/budget-booking-note-shared";

type BudgetTransactionNoteFieldsProps = {
  formId: string;
  labelClassName: string;
  importLabel: string | null | undefined;
  storedNotes: string | null | undefined;
  draft: string;
  onDraftChange: (value: string) => void;
  onFocus: (event: FocusEvent<HTMLTextAreaElement>) => void;
  onBlur: (event: FocusEvent<HTMLTextAreaElement>) => void;
  copy: {
    importNoteLabel: string;
    bookingNoteLabel: string;
    bookingNotePlaceholder: string;
  };
};

export function BudgetTransactionNoteFields({
  formId,
  labelClassName,
  importLabel,
  storedNotes,
  draft,
  onDraftChange,
  onFocus,
  onBlur,
  copy,
}: BudgetTransactionNoteFieldsProps) {
  const importLine = importLabel?.trim() ?? "";
  const sealed = budgetBookingNoteIsSealed(storedNotes);

  return (
    <>
      {importLine ? (
        <p
          className="m-0 captain-type-meta leading-relaxed break-words text-muted-foreground"
          translate="no"
          data-testid="budget-tx-import-label"
        >
          <span className="text-muted-foreground/70">
            {copy.importNoteLabel}
            {": "}
          </span>
          {importLine}
        </p>
      ) : null}
      {sealed ? null : (
        <div className="budget-form-field">
          <Label htmlFor={`${formId}-booking-note`} className={labelClassName}>
            {copy.bookingNoteLabel}
          </Label>
          <Textarea
            id={`${formId}-booking-note`}
            data-testid="budget-tx-note"
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onFocus={onFocus}
            onBlur={onBlur}
            className="budget-form-textarea min-h-[3rem] w-full scroll-mb-3"
            placeholder={copy.bookingNotePlaceholder}
            rows={2}
            maxLength={BUDGET_BOOKING_NOTE_MAX_LEN}
          />
        </div>
      )}
    </>
  );
}
