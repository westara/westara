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
  onFocus: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onBlur: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  copy: {
    importNoteLabel: string;
    bookingNoteLabel: string;
    bookingNotePlaceholder: string;
  };
  layout?: "stack" | "row";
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
  layout = "stack",
}: BudgetTransactionNoteFieldsProps) {
  const importLine = importLabel?.trim() ?? "";
  const sealed = budgetBookingNoteIsSealed(storedNotes);

  if (layout === "row") {
    if (!importLine && sealed) return null;
    return (
      <div className="px-4 py-1.5 md:px-0">
        {sealed ? null : (
          <label
            htmlFor={`${formId}-booking-note`}
            className="flex min-h-11 items-center justify-between gap-3"
          >
            <span className="shrink-0 text-xs font-medium text-muted-foreground">
              {copy.bookingNoteLabel}
            </span>
            <input
              id={`${formId}-booking-note`}
              type="text"
              data-testid="budget-tx-note"
              value={draft}
              onChange={(event) => onDraftChange(event.target.value)}
              onFocus={onFocus}
              onBlur={onBlur}
              placeholder={copy.bookingNotePlaceholder}
              enterKeyHint="done"
              maxLength={BUDGET_BOOKING_NOTE_MAX_LEN}
              className="h-9 min-w-0 flex-1 rounded-lg border border-border/50 bg-muted/25 px-2.5 text-left text-sm text-foreground placeholder:text-placeholder transition-colors hover:border-border focus-visible:border-[var(--captain-gold)]/60 focus-visible:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/20"
            />
          </label>
        )}
        {importLine ? (
          <p
            className="m-0 pb-1 captain-type-meta leading-relaxed break-words text-muted-foreground"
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
      </div>
    );
  }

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
