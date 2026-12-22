"use client";

import { KpiCard } from "@/components/captain/kpi-card";
import { ReportsKpiStrip } from "@/components/captain/reports-kpi-strip";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useReportsCopy } from "@/hooks/use-reports-copy";

import type { ClosedPositionTotals } from "@/lib/captain/reports/closed-positions";
import { REPORTS_KPI_CARD_CLASS } from "@/lib/captain/reports/reports-ui-shared";
import { cn } from "@/lib/utils";

type ClosedReportKpiStripProps = {
  totals: ClosedPositionTotals;
  ytdTotals: ClosedPositionTotals;
  ytdYear: number;
};

function pnlClass(value: number) {
  if (value === 0) return undefined;
  return value > 0
    ? "text-[var(--captain-gold)]"
    : "text-[var(--captain-crimson)]";
}

export function ClosedReportKpiStrip({
  totals,
  ytdTotals,
  ytdYear,
}: ClosedReportKpiStripProps) {
  const { money, signedCompact } = useFormatBaseMoney();
  const copy = useReportsCopy();

  return (
    <ReportsKpiStrip
      storageKey="closed-report-kpi-expanded"
      ariaLabel={copy.closed.kpiAria}
      summary={
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          <SummaryCell
            label={copy.closed.kpi.ytd(ytdYear)}
            value={signedCompact(ytdTotals.totalRealizedPnl)}
            detail={copy.closed.kpi.closesThisYear(ytdTotals.count)}
            valueClassName={pnlClass(ytdTotals.totalRealizedPnl)}
          />
          <SummaryCell
            label={copy.closed.kpi.netPnlAll}
            value={signedCompact(totals.totalNetPnl)}
            valueClassName={pnlClass(totals.totalNetPnl)}
          />
          <SummaryCell
            label={copy.closed.kpi.closes}
            value={String(totals.count)}
          />
        </div>
      }
    >
      <div className="captain-kpi-scroll sm:grid-cols-2 lg:grid-cols-4 sm:gap-3">
        <KpiCard
          label={copy.closed.kpi.dividendsNet}
          value={money(totals.totalDividendsNet)}
          hint={copy.closed.kpi.dividendsNetHint}
          density="bridge"
          className={REPORTS_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.closed.kpi.totalRealized}
          value={signedCompact(totals.totalRealizedPnl)}
          hint={copy.closed.kpi.totalRealizedHint}
          valueClassName={pnlClass(totals.totalRealizedPnl)}
          density="bridge"
          className={REPORTS_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.closed.kpi.winLoss}
          value={`${totals.winners} / ${totals.losers}`}
          hint={copy.closed.kpi.winLossHint}
          density="bridge"
          className={REPORTS_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.closed.kpi.avgHold}
          value={
            totals.avgHoldingDays != null
              ? copy.common.holdDays(Math.round(totals.avgHoldingDays))
              : "—"
          }
          hint={copy.closed.kpi.avgHoldHint}
          density="bridge"
          className={REPORTS_KPI_CARD_CLASS}
        />
      </div>
    </ReportsKpiStrip>
  );
}

function SummaryCell({
  label,
  value,
  detail,
  valueClassName,
}: {
  label: string;
  value: string;
  detail?: string;
  valueClassName?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="captain-type-label text-pretty text-muted-foreground sm:truncate">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 font-mono text-base font-semibold tabular-nums text-foreground",
          valueClassName,
        )}
        title={value}
      >
        <FormattedNumericText text={value} />
      </p>
      {detail ? (
        <p className="captain-type-meta mt-0.5 text-muted-foreground">
          {detail}
        </p>
      ) : null}
    </div>
  );
}
