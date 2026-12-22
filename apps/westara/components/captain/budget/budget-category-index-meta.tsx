"use client";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { Progress } from "@/components/ui/progress";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryOffPlanPct } from "@/lib/captain/budget/budget-category-summary-shared";
import { cn } from "@/lib/utils";

type BudgetCategoryIndexCaptionProps = {
  classification: string;
  spentPct: number | null | undefined;
  flow: BudgetFlow;
  /** Table-header phrase — EN “of plan”, DE “vom Plan”. */
  planOffSuffix: string;
  title?: string;
};

/** Kind · cadence, plus labeled of-plan only when it is not 100%. */
export function BudgetCategoryIndexCaption({
  classification,
  spentPct,
  flow,
  planOffSuffix,
  title,
}: BudgetCategoryIndexCaptionProps) {
  const off = budgetCategoryOffPlanPct(spentPct);
  const over = off != null && off > 100;
  const offTone = over
    ? flow === "income"
      ? "text-[var(--captain-gold)]"
      : "text-[var(--captain-crimson)]"
    : "text-muted-foreground/80";

  return (
    <p
      className="captain-type-meta leading-snug text-muted-foreground/65"
      title={title}
    >
      {classification}
      {off != null ? (
        <>
          {" · "}
          <span className={offTone}>
            <FormattedAmount text={`${off}\u00a0%`} />
            {` ${planOffSuffix}`}
          </span>
        </>
      ) : null}
    </p>
  );
}

type BudgetCategoryShareTrackProps = {
  sharePct: number;
  label: string;
  className?: string;
};

/**
 * Share of this flow’s Ist (not of-plan). Muted hairline — no second % figure.
 */
export function BudgetCategoryShareTrack({
  sharePct,
  label,
  className,
}: BudgetCategoryShareTrackProps) {
  const share = Math.min(100, Math.max(0, sharePct));
  if (share <= 0) return null;

  return (
    <Progress
      value={share}
      className={cn("budget-category-progress mt-2 w-full", className)}
      indicatorClassName="budget-category-progress-fill bg-muted-foreground/40"
      aria-label={label}
      title={label}
    />
  );
}
