"use client";

import Link from "next/link";
import { useId } from "react";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { BudgetRulesAnalytics } from "@/lib/captain/budget/budget-rules-analytics-shared";
import { formatPctPoints } from "@/lib/captain/core/formatters";
import {
  CAPTAIN_EMPTY_ACTIONS_CLASS,
  CAPTAIN_EMPTY_DESCRIPTION_CLASS,
  CAPTAIN_EMPTY_LINK_CLASS,
  CAPTAIN_EMPTY_TITLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

type BudgetRulesAnalyticsPanelProps = {
  analytics: BudgetRulesAnalytics;
  className?: string;
};

/**
 * Rules page status: one line over a fixed rolling window (last 90 days).
 * No period switcher — the page has one time frame, and the rules list
 * below is timeless.
 */
export function BudgetRulesAnalyticsPanel({
  analytics,
  className,
}: BudgetRulesAnalyticsPanelProps) {
  const autopilotCopy = useBudgetAutopilotCopy();
  const formatLocale = useFormatLocale();
  const headingId = useId();
  const { hitRatePct, ruleAssistedCount, totalTransactions } = analytics;
  const hasActivity = totalTransactions > 0 && hitRatePct != null;

  return (
    <section
      className={cn(className)}
      aria-labelledby={headingId}
      data-testid="budget-rules-analytics-panel"
    >
      <h2 id={headingId} className="sr-only">
        {autopilotCopy.analytics.title}
      </h2>
      {hasActivity ? (
        // pt-2: 24px under the page subtitle; the sections below sit 32px apart.
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-2">
          {/* House % optics. At 24px the mono gap is ~10px and the "%" drifts
              off the figure, so this size gets a tighter gap (~5px). */}
          <span className="font-mono text-2xl font-medium leading-none tabular-nums text-foreground [&_.captain-amount-gap]:text-[0.36em]">
            <FormattedAmount
              text={`${formatPctPoints(Math.round(hitRatePct), formatLocale, 0)}\u00A0%`}
              zero="figure"
              signMark="ascii"
            />
          </span>
          <span className="text-base font-medium text-foreground md:text-sm">
            {autopilotCopy.analytics.storyLabel}
          </span>
          {/* Phones: the count gets its own line, so no dot starts it. */}
          <span className="basis-full captain-type-meta text-muted-foreground sm:basis-auto">
            <span className="hidden sm:inline" aria-hidden>
              ·{" "}
            </span>
            {autopilotCopy.analytics.windowCaption(
              ruleAssistedCount,
              totalTransactions,
            )}
          </span>
        </p>
      ) : (
        <div className="flex flex-col items-center px-1 py-8 text-center sm:py-10">
          <p className={CAPTAIN_EMPTY_TITLE_CLASS}>
            {autopilotCopy.analytics.windowEmpty}
          </p>
          <p className={CAPTAIN_EMPTY_DESCRIPTION_CLASS}>
            {autopilotCopy.analytics.windowEmptyHint}
          </p>
          <div className={CAPTAIN_EMPTY_ACTIONS_CLASS}>
            <Link href="/budget/spend" className={CAPTAIN_EMPTY_LINK_CLASS}>
              {autopilotCopy.analytics.stripEmptyAction}
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
