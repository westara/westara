"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { KpiCard } from "@/components/captain/kpi-card";
import { pnlClass } from "@/components/captain/reports/closed-positions-table-cells";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type BenchmarkReportCopy,
  useBenchmarkReportCopy,
} from "@/hooks/use-benchmark-report-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { formatDate } from "@/lib/captain/core/formatters";
import {
  BENCHMARK_INDEXES,
  BENCHMARK_SCOPES,
  BENCHMARK_WINDOWS,
  type BenchmarkIndex,
  type BenchmarkIndexId,
  type BenchmarkReportData,
  type BenchmarkScope,
  type BenchmarkSummary,
  type BenchmarkWindow,
  benchmarkIndexBehindSince,
  compareWithIndex,
} from "@/lib/captain/reports/benchmark-shared";
import {
  REPORTS_CHART_SHELL_CLASS,
  REPORTS_EMPTY_CALM_CLASS,
  REPORTS_KPI_CARD_CLASS,
} from "@/lib/captain/reports/reports-ui-shared";
import { cn } from "@/lib/utils";

/** Below half a cent the two sides are level. */
const LEVEL_EPSILON = 0.005;

const META_CLASS = "captain-type-meta text-muted-foreground";

type ReadyData = Extract<BenchmarkReportData, { kind: "ready" }>;

/** Recharts loads with the chart, not with the page. Same height, no jump. */
const BenchmarkWealthChart = dynamic(
  () =>
    import("@/components/captain/reports/benchmark-wealth-chart").then(
      (m) => m.BenchmarkWealthChart,
    ),
  {
    ssr: false,
    loading: () => (
      <div className={REPORTS_CHART_SHELL_CLASS}>
        <Skeleton className="h-[16rem] w-full md:h-[20rem]" />
      </div>
    ),
  },
);

export function BenchmarkReportPanel({ data }: { data: BenchmarkReportData }) {
  const copy = useBenchmarkReportCopy();
  return (
    <div className="space-y-6" data-testid="benchmark-report">
      {data.kind === "currency" ? (
        <p
          role="status"
          className={REPORTS_EMPTY_CALM_CLASS}
          data-testid="benchmark-currency"
        >
          {copy.states.currency(data.baseCurrency)}
        </p>
      ) : (
        <BenchmarkComparisonView data={data} copy={copy} />
      )}
      <p className={META_CLASS} data-testid="benchmark-disclaimer">
        {copy.disclaimer}
      </p>
    </div>
  );
}

function BenchmarkComparisonView({
  data,
  copy,
}: {
  data: ReadyData;
  copy: BenchmarkReportCopy;
}) {
  const { money, formatLocale } = useFormatBaseMoney();
  const [indexId, setIndexId] = useState<BenchmarkIndexId>(
    BENCHMARK_INDEXES[0].id,
  );
  const [scope, setScope] = useState<BenchmarkScope>("wealth");
  const [period, setPeriod] = useState<BenchmarkWindow>("1y");
  const index =
    BENCHMARK_INDEXES.find((entry) => entry.id === indexId) ??
    BENCHMARK_INDEXES[0];

  const comparison = useMemo(
    () =>
      compareWithIndex({
        wealth: data.wealth,
        flows: data.flows,
        unvaluedDates: data.unvaluedDates,
        bars: data.bars[index.id],
        scope,
        window: period,
      }),
    [data, index.id, scope, period],
  );

  const indexName = copy.indexName(index.id);
  const yoursLabel = copy.chart.yours(scope);
  const indexLabel = copy.chart.index(indexName);
  const last = comparison.kind === "ok" ? comparison.points.at(-1) : undefined;
  const chartAria =
    comparison.kind === "ok"
      ? copy.chart.aria({
          yours: yoursLabel,
          yoursEnd: money(last?.yours ?? 0),
          index: indexLabel,
          indexEnd: money(last?.index ?? 0),
          from: formatDate(comparison.summary.from, formatLocale),
          to: formatDate(comparison.summary.to, formatLocale),
        })
      : "";

  return (
    <div className="space-y-4">
      <BenchmarkControls
        copy={copy}
        indexId={index.id}
        scope={scope}
        period={period}
        onIndex={setIndexId}
        onScope={setScope}
        onPeriod={setPeriod}
      />
      {comparison.kind === "noWealth" ? (
        <p
          role="status"
          className={REPORTS_EMPTY_CALM_CLASS}
          data-testid="benchmark-no-wealth"
        >
          {copy.states.noWealth}
        </p>
      ) : comparison.kind === "noIndex" ? (
        <p
          role="status"
          className={REPORTS_EMPTY_CALM_CLASS}
          data-testid="benchmark-no-index"
        >
          {copy.states.noIndex}
        </p>
      ) : (
        <div className="space-y-4">
          {/* One sentence on each switch, not every card and note again. */}
          <p className="sr-only" aria-live="polite">
            {chartAria}
          </p>
          <BenchmarkKpis
            summary={comparison.summary}
            indexName={indexName}
            copy={copy}
          />
          <BenchmarkWealthChart
            points={comparison.points}
            yoursLabel={yoursLabel}
            indexLabel={indexLabel}
            differenceLabel={copy.chart.difference}
            ariaLabel={chartAria}
          />
          <BenchmarkNotes
            summary={comparison.summary}
            index={index}
            behindSince={benchmarkIndexBehindSince({
              summary: comparison.summary,
              lastBarDate: data.bars[index.id].at(-1)?.date ?? null,
              today: data.today,
            })}
            copy={copy}
          />
        </div>
      )}
    </div>
  );
}

function BenchmarkControls({
  copy,
  indexId,
  scope,
  period,
  onIndex,
  onScope,
  onPeriod,
}: {
  copy: BenchmarkReportCopy;
  indexId: BenchmarkIndexId;
  scope: BenchmarkScope;
  period: BenchmarkWindow;
  onIndex: (id: BenchmarkIndexId) => void;
  onScope: (scope: BenchmarkScope) => void;
  onPeriod: (period: BenchmarkWindow) => void;
}) {
  const indexOptions: SegmentedOption<BenchmarkIndexId>[] =
    BENCHMARK_INDEXES.map((entry) => ({
      value: entry.id,
      label: copy.indexName(entry.id),
    }));
  const scopeOptions: SegmentedOption<BenchmarkScope>[] = BENCHMARK_SCOPES.map(
    (value) => ({ value, label: copy.scope(value) }),
  );
  const windowOptions: SegmentedOption<BenchmarkWindow>[] =
    BENCHMARK_WINDOWS.map((value) => ({ value, label: copy.window(value) }));

  return (
    <div
      className="grid gap-2 sm:grid-cols-[3fr_2fr]"
      data-testid="benchmark-controls"
    >
      <SegmentedControl
        options={indexOptions}
        value={indexId}
        onChange={onIndex}
        aria-label={copy.controls.indexAria}
      />
      <SegmentedControl
        options={windowOptions}
        value={period}
        onChange={onPeriod}
        aria-label={copy.controls.windowAria}
      />
      {/* A row of its own: "Wealth without physical assets" needs the width. */}
      <div className="flex items-center gap-1 sm:col-span-2">
        <SegmentedControl
          options={scopeOptions}
          value={scope}
          onChange={onScope}
          aria-label={copy.controls.scopeAria}
          className="min-w-0 flex-1"
        />
        <CaptainInfoTip
          text={copy.scopeWealthHint}
          ariaLabel={copy.scope("wealth")}
          // Explains the wealth choice only; keeps its place so nothing moves.
          className={cn("shrink-0", scope !== "wealth" && "invisible")}
        />
      </div>
    </div>
  );
}

function BenchmarkKpis({
  summary,
  indexName,
  copy,
}: {
  summary: BenchmarkSummary;
  indexName: string;
  copy: BenchmarkReportCopy;
}) {
  const { money, signed, formatLocale } = useFormatBaseMoney();
  const from = formatDate(summary.from, formatLocale);
  const difference =
    Math.abs(summary.difference) < LEVEL_EPSILON ? 0 : summary.difference;
  const differenceHint =
    difference > 0
      ? copy.kpis.ahead(indexName)
      : difference < 0
        ? copy.kpis.behind(indexName)
        : copy.kpis.level(indexName);

  return (
    <div className="grid gap-3 sm:grid-cols-3" data-testid="benchmark-kpis">
      <KpiCard
        label={copy.kpis.yours}
        value={signed(summary.yoursGain)}
        valueClassName={pnlClass(summary.yoursGain)}
        hint={copy.kpis.yoursHint(from)}
        className={REPORTS_KPI_CARD_CLASS}
      />
      <KpiCard
        label={copy.kpis.index(indexName)}
        value={signed(summary.indexGain)}
        valueClassName={pnlClass(summary.indexGain)}
        hint={copy.kpis.indexHint(money(summary.startValue, false), from)}
        className={REPORTS_KPI_CARD_CLASS}
      />
      <KpiCard
        label={copy.kpis.difference}
        value={signed(difference)}
        valueClassName={pnlClass(difference)}
        hint={differenceHint}
        className={REPORTS_KPI_CARD_CLASS}
      />
    </div>
  );
}

/** Where the index closes come from, the money moved, and what was not mirrored. */
function BenchmarkNotes({
  summary,
  index,
  behindSince,
  copy,
}: {
  summary: BenchmarkSummary;
  index: BenchmarkIndex;
  /** Date the ETF closes stop at when they are behind. */
  behindSince: string | null;
  copy: BenchmarkReportCopy;
}) {
  const { money, formatLocale } = useFormatBaseMoney();
  return (
    <div className="space-y-1" data-testid="benchmark-notes">
      <p className={META_CLASS}>
        {copy.source(
          index.ticker,
          formatDate(summary.from, formatLocale),
          formatDate(summary.indexTo, formatLocale),
        )}
      </p>
      {behindSince ? (
        <p className={META_CLASS} data-testid="benchmark-index-behind">
          {copy.notes.indexBehind(formatDate(behindSince, formatLocale))}
        </p>
      ) : null}
      <div className="flex items-center gap-1">
        <p className={META_CLASS}>
          {copy.flows(
            money(summary.moneyIn, false),
            money(summary.moneyOut, false),
          )}
        </p>
        <CaptainInfoTip
          text={copy.flowsHint}
          ariaLabel={copy.flowsHintAria}
          className="shrink-0"
        />
      </div>
      {summary.shortfall >= LEVEL_EPSILON ? (
        <p className={META_CLASS} data-testid="benchmark-shortfall">
          {copy.notes.shortfall(money(summary.shortfall, false))}
        </p>
      ) : null}
      {summary.unvalued > 0 ? (
        <p className={META_CLASS} data-testid="benchmark-unvalued">
          {copy.notes.unvalued(summary.unvalued)}
        </p>
      ) : null}
    </div>
  );
}
