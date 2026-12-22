"use client";

import { ArrowRight } from "lucide-react";

import { BudgetCategoryIcon } from "@/components/captain/budget/budget-category-icon";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import type { BudgetRuleTestTransaction } from "@/lib/captain/budget/budget-rules-shared";
import { formatDate } from "@/lib/captain/core/formatters";

/**
 * The newest bookings a rule draft matches, with where each sits now and,
 * when it differs, the category the rule would give it. Seeing the effect
 * before saving is what makes a rule feel safe to create.
 */
export function BudgetRuleFormPreview({
  title,
  samples,
  total,
  category,
  moreLabel,
}: {
  title: string;
  samples: BudgetRuleTestTransaction[];
  total: number;
  /** The draft's category. */
  category: string;
  moreLabel: (count: number) => string;
}) {
  const budgetCopy = useBudgetCopy();
  const { money, formatLocale } = useFormatBaseMoney();
  if (samples.length === 0) return null;
  const more = total - samples.length;
  return (
    <section
      className="space-y-1.5"
      aria-label={title}
      data-testid="budget-rule-form-preview"
    >
      <p className="budget-form-label text-xs font-medium">{title}</p>
      <ul className="list-none divide-y divide-border/30 rounded-lg border border-border/40 p-0">
        {samples.map((match) => {
          const changes = match.category !== category;
          return (
            <li key={match.id} className="px-3 py-2">
              <div className="flex min-w-0 items-baseline justify-between gap-3">
                <span
                  className="min-w-0 truncate text-sm text-foreground"
                  title={match.bankPayee?.trim() || match.payee}
                  translate="no"
                >
                  {match.payee}
                </span>
                <span className="shrink-0 font-mono text-sm tabular-nums text-foreground">
                  <FormattedAmount text={money(match.amount)} />
                </span>
              </div>
              <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 captain-type-meta text-muted-foreground">
                <time className="tabular-nums" dateTime={match.date}>
                  <FormattedDate text={formatDate(match.date, formatLocale)} />
                </time>
                <span aria-hidden className="text-border">
                  ·
                </span>
                <span className="inline-flex min-w-0 items-center gap-1">
                  <BudgetCategoryIcon
                    category={match.category}
                    style={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
                    className="size-3.5 shrink-0"
                  />
                  <span className="truncate">
                    {budgetCopy.categoryLabel(match.category)}
                  </span>
                </span>
                {changes ? (
                  <span className="inline-flex min-w-0 items-center gap-1 text-[var(--captain-gold)]">
                    <ArrowRight className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">
                      {budgetCopy.categoryLabel(category)}
                    </span>
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <p className="budget-form-field__meta">{moreLabel(more)}</p>
      ) : null}
    </section>
  );
}
