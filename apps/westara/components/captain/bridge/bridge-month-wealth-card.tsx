"use client";

import { Calendar, History } from "lucide-react";
import { useState } from "react";

import { BridgeInstrumentModeToggle } from "@/components/captain/bridge/bridge-instrument-mode-toggle";
import { BridgeMonthWealthWaterfall } from "@/components/captain/bridge/bridge-month-wealth-waterfall";
import { ExplainNumberLink } from "@/components/captain/explain-number-link";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { monthWealthToExplainContext } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import {
  type MonthWealthChange,
  type MonthWealthFooterLine,
  monthWealthPeriodPair,
  monthWealthWaterfallLines,
  shouldShowMonthWealthCard,
} from "@/lib/captain/bridge/bridge-month-wealth-shared";
import { cn } from "@/lib/utils";

type BridgeMonthWealthPeriod = "current" | "previous";

type BridgeMonthWealthCardProps = {
  change: MonthWealthChange | null | undefined;
  previous?: MonthWealthChange | null;
  className?: string;
};

function monthWealthKpiLabel(
  line: MonthWealthFooterLine,
  copy: ReturnType<typeof useBridgeCopy>,
): string {
  if (line.id === "delta") return copy.kpi.monthDelta;
  if (line.id === "investment") return copy.kpi.monthInvestmentLabel;
  if (line.id === "cash") return copy.kpi.monthCashNetLabel;
  if (line.id === "valuta") return copy.kpi.monthValutaLabel;
  if (line.id === "coverage") return copy.kpi.monthCoverageLabel;
  if (line.residualKind === "cash_in") return copy.kpi.monthResidualCashLabel;
  if (line.residualKind === "new_lots") return copy.kpi.monthResidualLotsLabel;
  if (line.residualKind === "mixed") return copy.kpi.monthResidualMixedLabel;
  return copy.kpi.monthResidualLabel;
}

function monthWealthPeriodLabel(
  change: MonthWealthChange,
  formatLocale: string,
): string {
  return new Date(change.year, change.month - 1, 1).toLocaleString(
    formatLocale,
    { month: "long" },
  );
}

export function BridgeMonthWealthCard({
  change,
  previous = null,
  className,
}: BridgeMonthWealthCardProps) {
  const copy = useBridgeCopy();
  const { signedCompact, formatLocale } = useFormatBaseMoney();
  const { thisMonth: shownThis, lastMonth: shownLast } = monthWealthPeriodPair(
    change,
    previous,
  );
  const hasLive = shownThis != null;
  const hasPrevious = shouldShowMonthWealthCard(shownLast);
  const [period, setPeriod] = useState<BridgeMonthWealthPeriod>(
    hasLive ? "current" : "previous",
  );

  const active = period === "previous" && hasPrevious ? shownLast : shownThis;
  if (!active) return null;
  if (period === "previous" && !shouldShowMonthWealthCard(active)) return null;

  const waterfallLines = monthWealthWaterfallLines(active);
  const waterfallLabels = waterfallLines.map((line) =>
    monthWealthKpiLabel(line, copy),
  );
  const waterfallAmounts = waterfallLines.map((line) =>
    signedCompact(line.amount),
  );
  const deltaUp = active.monthDelta >= 0;
  const monthLabel = monthWealthPeriodLabel(active, formatLocale);

  return (
    <section
      className={cn("bridge-panel bridge-month-wealth-section", className)}
      aria-labelledby="bridge-month-wealth-heading"
      data-bridge-month-wealth-period={period}
    >
      <div className="bridge-instrument-header w-full">
        <div className="bridge-instrument-header__copy">
          <p
            className="bridge-section-label bridge-instrument-header__title"
            id="bridge-month-wealth-heading"
          >
            <span className="md:hidden">{copy.kpi.monthSectionTitle}</span>
            <span className="hidden md:inline">
              {copy.kpi.monthSectionTitleWithMonth(monthLabel)}
            </span>
          </p>
          <p className="bridge-month-wealth-lead bridge-instrument-header__subtitle">
            <span className="md:hidden">{monthLabel}</span>
            <span className="captain-type-label text-muted-foreground">
              {copy.kpi.monthDelta}
            </span>
            <span
              className={cn(
                "bridge-month-wealth-lead__value font-mono font-semibold tabular-nums",
                deltaUp ? "captain-text-gold" : "captain-text-crimson",
              )}
              translate="no"
            >
              <FormattedAmount
                text={signedCompact(active.monthDelta)}
                zero="figure"
              />
            </span>
          </p>
        </div>
        <div className="bridge-instrument-header__mode flex items-center gap-2">
          <ExplainNumberLink
            variant="icon"
            context={monthWealthToExplainContext(active)}
          />
          {hasLive && hasPrevious ? (
            <BridgeInstrumentModeToggle
              ariaLabel={copy.kpi.monthPeriodAria}
              value={period}
              onChange={setPeriod}
              options={[
                {
                  id: "previous" as const,
                  label: copy.kpi.monthPeriodLast,
                  icon: History,
                },
                {
                  id: "current" as const,
                  label: copy.kpi.monthPeriodThis,
                  icon: Calendar,
                },
              ]}
            />
          ) : null}
        </div>
      </div>
      {waterfallLines.length > 0 ? (
        <BridgeMonthWealthWaterfall
          lines={waterfallLines}
          labels={waterfallLabels}
          amounts={waterfallAmounts}
          ariaLabel={copy.kpi.monthWaterfallAria(waterfallLabels.join(" · "))}
        />
      ) : null}
    </section>
  );
}
