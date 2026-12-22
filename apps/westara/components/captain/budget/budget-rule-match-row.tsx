"use client";

import { ArrowRight, Check } from "lucide-react";

import { BudgetCategoryIcon } from "@/components/captain/budget/budget-category-icon";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  BUDGET_RULE_MATCH_LIST_SNIPPET_MAX,
  BUDGET_RULE_MATCH_LIST_TITLE_MAX,
  budgetRuleMatchPreviewDetail,
  budgetRuleMatchPreviewDisplay,
} from "@/lib/captain/budget/budget-rules-preview-shared";
import type {
  BudgetRuleRow,
  BudgetRuleTestTransaction,
} from "@/lib/captain/budget/budget-rules-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

const CHECKBOX_CLASS =
  "size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]";

const OPEN_BTN_CLASS = cn(
  "captain-focus-ring captain-touch min-w-0 flex-1 rounded-md py-0.5 text-left",
  "transition-colors hover:bg-muted/20",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
);

type BudgetRuleMatchRowProps = {
  match: BudgetRuleTestTransaction;
  rule: BudgetRuleRow;
  already: boolean;
  /** Another rule wins it: no tick, the status shows where it sits now. */
  taken?: boolean;
  checked: boolean;
  opening?: boolean;
  onToggleChecked: (id: string, next: boolean) => void;
  onOpen: (match: BudgetRuleTestTransaction) => void;
};

export function BudgetRuleMatchRow({
  match,
  rule,
  already: alreadyProp,
  taken = false,
  checked,
  opening = false,
  onToggleChecked,
  onOpen,
}: BudgetRuleMatchRowProps) {
  const autopilotCopy = useBudgetAutopilotCopy();
  const budgetCopy = useBudgetCopy();
  const { money, formatLocale } = useFormatBaseMoney();
  // A taken booking reads quiet like a sorted one and opens the same way.
  const already = alreadyProp || taken;
  const preview = budgetRuleMatchPreviewDisplay(
    match.payee,
    rule.payeeContains,
    {
      titleMaxLen: BUDGET_RULE_MATCH_LIST_TITLE_MAX,
      snippetMaxLen: BUDGET_RULE_MATCH_LIST_SNIPPET_MAX,
    },
  );
  const detail = budgetRuleMatchPreviewDetail(preview);
  const dateLabel = formatDate(match.date, formatLocale);
  const titleId = `rule-match-title-${match.id}`;
  const openAria = autopilotCopy.previewOpenBookingAria(
    preview.title || match.payee,
  );

  const facts = (
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 items-baseline justify-between gap-3">
        <span
          id={titleId}
          className={cn(
            "min-w-0 truncate text-sm sm:text-[15px]",
            already ? "text-muted-foreground" : "font-medium text-foreground",
          )}
          title={match.payee}
          translate="no"
        >
          {preview.title}
        </span>
        <span
          className={cn(
            "shrink-0 font-mono text-sm tabular-nums",
            already ? "text-muted-foreground/80" : "text-foreground",
          )}
        >
          <FormattedAmount text={money(match.amount)} />
        </span>
      </span>
      {detail ? (
        <span
          className="mt-0.5 block min-w-0 line-clamp-2 captain-type-meta text-muted-foreground/80 [overflow-wrap:anywhere]"
          title={match.payee}
          translate="no"
        >
          {detail}
        </span>
      ) : null}
      <span
        className={cn(
          "mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 captain-type-meta",
          already ? "text-muted-foreground/70" : "text-muted-foreground",
        )}
      >
        <time
          className="shrink-0 tabular-nums text-muted-foreground/80"
          dateTime={match.date}
        >
          <FormattedDate text={dateLabel} />
        </time>
        <span aria-hidden className="text-border">
          ·
        </span>
        {already ? (
          // Applied or taken: where the booking sits now.
          <span className="inline-flex min-w-0 items-center gap-1">
            <BudgetCategoryIcon
              category={match.category}
              style={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
              className="size-3.5 text-muted-foreground/70"
            />
            <span className="min-w-0 truncate">
              {budgetCopy.categoryLabel(match.category)}
            </span>
          </span>
        ) : (
          // Not applied: where it sits now (set apart), then where the rule
          // would put it. Each category carries its own icon.
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className="sr-only">
              {autopilotCopy.previewCategoryChange(
                budgetCopy.categoryLabel(match.category),
                budgetCopy.categoryLabel(rule.category),
              )}
            </span>
            <span
              className="inline-flex min-w-0 items-center gap-1 rounded-md bg-muted/70 px-1.5 py-px text-foreground/90"
              aria-hidden
            >
              <BudgetCategoryIcon
                category={match.category}
                style={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
                className="size-3.5 shrink-0"
              />
              <span className="min-w-0 truncate">
                {budgetCopy.categoryLabel(match.category)}
              </span>
            </span>
            <ArrowRight
              className="size-3 shrink-0 text-muted-foreground/60"
              aria-hidden
            />
            <span
              className="inline-flex min-w-0 items-center gap-1"
              aria-hidden
            >
              <BudgetCategoryIcon
                category={rule.category}
                style={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
                className="size-3.5 shrink-0 text-muted-foreground/70"
              />
              <span className="min-w-0 truncate">
                {budgetCopy.categoryLabel(rule.category)}
              </span>
            </span>
          </span>
        )}
      </span>
    </span>
  );

  if (already) {
    return (
      <li>
        <button
          type="button"
          className={cn(
            OPEN_BTN_CLASS,
            "flex w-full items-start gap-2.5 px-3 py-2.5 sm:px-3.5",
          )}
          aria-label={openAria}
          aria-busy={opening || undefined}
          data-testid="budget-rule-match-open"
          onClick={() => onOpen(match)}
        >
          <span
            className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-[var(--captain-gold)]/70"
            aria-hidden
          >
            {taken ? null : <Check className="size-3.5" strokeWidth={2.25} />}
          </span>
          {facts}
        </button>
      </li>
    );
  }

  return (
    <li>
      <div className="flex items-start gap-2.5 px-3 py-2.5 sm:px-3.5 md:min-h-0">
        <input
          type="checkbox"
          className={cn(CHECKBOX_CLASS, "mt-1")}
          checked={checked}
          aria-labelledby={titleId}
          onChange={(event) => onToggleChecked(match.id, event.target.checked)}
        />
        <button
          type="button"
          className={cn(OPEN_BTN_CLASS, "min-h-11 md:min-h-0")}
          aria-label={openAria}
          aria-busy={opening || undefined}
          data-testid="budget-rule-match-open"
          onClick={() => onOpen(match)}
        >
          {facts}
        </button>
      </div>
    </li>
  );
}
