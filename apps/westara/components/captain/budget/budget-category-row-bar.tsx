import type { CategoryBarGeometry } from "@/lib/captain/budget/budget-spend-hero-shared";
import { cn } from "@/lib/utils";

/**
 * Thin actual-vs-plan (or share) bar under a category name. Same marks as
 * the month meter: charcoal fill, plan line, hatched cap past the plan.
 * Decorative: the numbers sit in the row beside it.
 */
export function BudgetCategoryRowBar({
  bar,
  quiet = false,
  className,
}: {
  bar: CategoryBarGeometry | null;
  /** Income and no-booking rows: lighter ink, no alarm hatch. */
  quiet?: boolean;
  className?: string;
}) {
  if (bar == null) return null;
  const over = bar.overPct > 0;
  return (
    <span
      className={cn(
        "budget-category-row-bar captain-answer-hero__bar",
        quiet && "budget-category-row-bar--quiet",
        className,
      )}
      data-over={over || undefined}
      aria-hidden
    >
      <span
        className={cn(
          "captain-answer-hero__bar-fill captain-answer-hero__bar-fill--ink",
          over && "captain-answer-hero__bar-fill--over",
        )}
        style={{
          width: `${Math.min(100, Math.max(0, bar.fillPct))}%`,
          minWidth: bar.fillPct > 0 ? "0.25rem" : 0,
        }}
      >
        {over ? (
          <>
            <span
              className="captain-answer-hero__bar-plan"
              style={{ flexGrow: bar.planPct }}
            />
            <span
              className="captain-answer-hero__bar-over"
              style={{ flexGrow: bar.overPct }}
            />
          </>
        ) : null}
      </span>
      {bar.planMarkPct != null && !over ? (
        <span
          className="captain-answer-hero__plan-mark"
          style={{ left: `${bar.planMarkPct}%` }}
        />
      ) : null}
    </span>
  );
}
