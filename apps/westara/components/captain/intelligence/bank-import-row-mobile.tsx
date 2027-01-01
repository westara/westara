"use client";

import { Check, Minus, Plus } from "lucide-react";
import { useState } from "react";
import {
  BookingBankDetails,
  BookingBankDetailsToggle,
} from "@/components/captain/budget/booking-bank-details";
import { BudgetSaveAsRuleButton } from "@/components/captain/budget/budget-save-as-rule-button";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { Badge } from "@/components/ui/badge";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import { formatBankCsvFlagLabels } from "@/lib/captain/ai/bank-csv-import-ui-shared";
import type { BankCsvTransactionRow } from "@/lib/captain/ai/bank-csv-shared";
import { bankCsvReviewDisplay } from "@/lib/captain/ai/bank-csv-stored-text-shared";
import type { BudgetCategoryOption } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import { formatDate, formatEur } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type BankImportRowMobileCopy = {
  flowIn: string;
  flowOut: string;
  categoryAria: string;
  suggestCategory: (category: string) => string;
  flagLabel: (flag: string) => string;
};

type BankImportRowMobileProps = {
  row: BankCsvTransactionRow;
  options: readonly BudgetCategoryOption[];
  budgetCopy: BudgetCopy;
  categoryLabel: (category: string) => string;
  formatLocale: string;
  copy: BankImportRowMobileCopy;
  remembered: boolean;
  ruleApplied?: boolean;
  /** Set when this line will not be written. Null when it will. */
  skipLabel?: string | null;
  onCategoryChange: (category: string) => void;
  onApplySuggestion: () => void;
  onRuleSaved: (rule: BudgetRuleRow) => void;
};

/**
 * Mobile bank-import review card — payee + amount primary, full-width category,
 * tap-friendly suggest / Merken. No horizontal scroll.
 */
export function BankImportRowMobile({
  row,
  options,
  budgetCopy,
  categoryLabel,
  formatLocale,
  copy,
  remembered,
  ruleApplied = false,
  skipLabel = null,
  onCategoryChange,
  onApplySuggestion,
  onRuleSaved,
}: BankImportRowMobileProps) {
  const isIncome = row.flow === "income";
  const { fullText, details, ...payeeDisplay } = bankCsvReviewDisplay(row);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = `bank-import-details-${row.id}`;
  const payee = payeeDisplay.title || row.description?.trim() || "—";
  const hasSuggestion = Boolean(row.suggestedCategory && !row.applied);
  const flagsText = formatBankCsvFlagLabels(row.flags, copy.flagLabel);

  return (
    <article
      className={cn(
        "relative rounded-xl border border-border/50 bg-card/30 px-3 py-3",
        "shadow-[0_1px_0_0_hsl(var(--border)/0.35)]",
      )}
      data-testid="bank-import-row-mobile"
      data-import-mark={skipLabel ? "skip" : "save"}
    >
      <div
        className={cn(
          "pointer-events-none absolute bottom-2.5 left-0 top-2.5 w-[2px] rounded-full",
          skipLabel
            ? "bg-border"
            : isIncome
              ? "bg-[var(--captain-gold)]/40"
              : "bg-[var(--captain-crimson)]/30",
        )}
        aria-hidden
      />

      <div className="flex items-start justify-between gap-3 pl-2">
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "truncate text-base font-medium",
              skipLabel ? "text-muted-foreground" : "text-foreground",
            )}
            title={fullText || undefined}
          >
            {payee}
          </p>
          {payeeDisplay.memo ? (
            <p
              className="mt-0.5 min-w-0 truncate captain-type-meta text-muted-foreground"
              translate="no"
            >
              {payeeDisplay.memo}
            </p>
          ) : null}
          <div className="captain-type-meta mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-muted-foreground">
            <span
              className={cn(
                "font-mono tabular-nums",
                skipLabel && "text-muted-foreground",
              )}
            >
              {formatDate(row.date, formatLocale)}
            </span>
            {skipLabel ? (
              <>
                <span aria-hidden>·</span>
                <span>{skipLabel}</span>
              </>
            ) : null}
            <span aria-hidden>·</span>
            <Badge
              variant="outline"
              className={cn(
                "h-6 px-1.5 font-mono text-xs",
                !skipLabel &&
                  isIncome &&
                  "border-[var(--captain-gold)]/35 text-[var(--captain-gold)]",
                skipLabel && "text-muted-foreground",
              )}
            >
              {isIncome ? copy.flowIn : copy.flowOut}
            </Badge>
            {ruleApplied ? (
              <>
                <span aria-hidden>·</span>
                <Check
                  className="size-3 text-emerald-500"
                  aria-label="rule applied"
                />
              </>
            ) : null}
            {flagsText ? (
              <>
                <span aria-hidden>·</span>
                <span className="text-amber-700/90 dark:text-amber-400/90">
                  {flagsText}
                </span>
              </>
            ) : null}
          </div>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-0.5 font-mono text-base tabular-nums sm:text-sm",
            skipLabel
              ? "text-muted-foreground"
              : isIncome
                ? "text-[var(--captain-gold)]"
                : "text-[var(--captain-crimson)]",
          )}
        >
          {isIncome ? (
            <Plus className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <Minus className="size-3.5 shrink-0" aria-hidden />
          )}
          {formatEur(row.amount, true, formatLocale)}
        </span>
        {details ? (
          <BookingBankDetailsToggle
            open={detailsOpen}
            controls={detailsId}
            label={budgetCopy.inbox.bankDetailsAria(payee)}
            onToggle={() => setDetailsOpen((open) => !open)}
            className="captain-touch -mr-2 -mt-2 size-11 shrink-0"
          />
        ) : null}
      </div>
      {details && detailsOpen ? (
        <BookingBankDetails
          id={detailsId}
          details={details}
          labels={budgetCopy.miniSheet}
          className="mt-2 pl-2"
        />
      ) : null}

      <div className="mt-2.5 space-y-2 pl-2">
        <BudgetWritableCategoryField
          id={`bank-import-cat-${row.id}`}
          ariaLabel={`${copy.categoryAria}: ${payee}`}
          category={row.category}
          onCategoryChange={onCategoryChange}
          options={options}
          copy={budgetCopy}
          flow={row.flow === "income" ? "income" : "expense"}
          suggestionValue={
            row.suggestedCategory && !row.applied ? row.suggestedCategory : null
          }
          className="budget-form-select budget-form-select--compact captain-touch h-11 w-full text-sm"
        />

        <div className="flex flex-wrap items-center gap-2">
          {hasSuggestion ? (
            <button
              type="button"
              onClick={onApplySuggestion}
              className={cn(
                "captain-touch inline-flex h-10 min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5",
                "rounded-md border border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/8",
                "px-3 text-xs font-medium text-[var(--captain-gold)]",
                "transition-colors hover:bg-[var(--captain-gold)]/12",
              )}
              aria-label={copy.suggestCategory(
                categoryLabel(row.suggestedCategory ?? ""),
              )}
            >
              <Plus className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {categoryLabel(row.suggestedCategory ?? "")}
              </span>
            </button>
          ) : row.applied ? (
            <span className="inline-flex h-10 items-center gap-1.5 px-1 text-xs text-emerald-600 dark:text-emerald-400">
              <Check className="size-3.5" aria-hidden />
              {categoryLabel(row.category)}
            </span>
          ) : null}

          <BudgetSaveAsRuleButton
            payee={row.description}
            category={row.category}
            flow={row.flow}
            amount={row.amount}
            constrainAmount={false}
            remembered={remembered}
            size="sm"
            variant="ghost"
            className="captain-touch h-10 min-h-10 shrink-0 px-1"
            quietFeedback
            allowAdjust={false}
            onSaved={onRuleSaved}
          />
        </div>
      </div>
    </article>
  );
}
