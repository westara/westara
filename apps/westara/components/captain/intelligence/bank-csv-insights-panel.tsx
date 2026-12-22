"use client";

import {
  ChevronDown,
  Loader2,
  PieChart as PieChartIcon,
  Sparkles,
} from "lucide-react";
import dynamic from "next/dynamic";

import {
  AiGeneratedTag,
  AiSourceNote,
} from "@/components/captain/intelligence/ai-generated-label";
import { IntelligenceMarkdown } from "@/components/captain/intelligence/intelligence-markdown";
import { KpiCard } from "@/components/captain/kpi-card";
import type { ChartConfig } from "@/components/ui/chart";
import { isModelGeneratedSource } from "@/lib/captain/ai/ai-generated-marking-shared";
import type { BankCsvAnalyzeResult } from "@/lib/captain/ai/bank-csv-shared";
import { BUDGET_KPI_CARD_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import { formatEur, formatPct } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

const BankCsvInsightsCharts = dynamic(
  () =>
    import("@/components/captain/intelligence/bank-csv-insights-charts").then(
      (m) => m.BankCsvInsightsCharts,
    ),
  { ssr: false },
);

export type BankCsvInsightsCopy = {
  insightsToggleAria: string;
  insightsToggle: string;
  insightsSummary: string;
  totalSpent: string;
  totalIncome: string;
  savingsRate: string;
  topCategory: string;
  categoryBreakdownTitle: string;
  trendTitle: string;
  categoryWaterfall: string;
  captainsAdvice: string;
  saveSection: {
    perMonth: string;
    scenarioAnalyst: string;
  };
};

type PiePoint = { label: string; value: number };
type WaterfallPoint = { label: string; value: number; secondary?: number };

type BankCsvInsightsPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  result: BankCsvAnalyzeResult;
  copy: BankCsvInsightsCopy;
  formatLocale: string;
  categoryLabel: (category: string) => string;
  pieData: PiePoint[] | null;
  waterfallData: WaterfallPoint[];
  chartConfig: ChartConfig;
  inModal?: boolean;
  deeperLoading?: boolean;
  onAskDeeper?: () => void;
  showDeeper?: boolean;
};

export function BankCsvInsightsPanel({
  open,
  onOpenChange,
  result,
  copy,
  formatLocale,
  categoryLabel,
  pieData,
  waterfallData,
  chartConfig,
  inModal = false,
  deeperLoading = false,
  onAskDeeper,
  showDeeper = false,
}: BankCsvInsightsPanelProps) {
  const aiGenerated = isModelGeneratedSource(result.source);
  return (
    <div className="rounded-lg border border-border/40 bg-muted/5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="bank-import-insights"
        aria-label={copy.insightsToggleAria}
        onClick={() => onOpenChange(!open)}
        className="captain-touch flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/20"
        data-testid="bank-import-insights-toggle"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-foreground">
            {copy.insightsToggle}
          </span>
          <span className="mt-0.5 block captain-type-meta text-muted-foreground">
            {copy.insightsSummary}
          </span>
        </span>
        <span
          className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground"
          aria-hidden
        >
          <PieChartIcon className="size-3.5" />
          <Sparkles className="size-3.5 text-[var(--captain-gold-dim)]" />
        </span>
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ease-out motion-reduce:transition-none",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          id="bank-import-insights"
          className="space-y-4 border-t border-border/40 px-3 py-3"
          {...(aiGenerated ? { "data-ai-generated": "true" } : {})}
        >
          {result.headline ? (
            <div className="flex items-start gap-1.5">
              <p className="min-w-0 flex-1 text-sm font-medium text-pretty text-foreground">
                {result.headline}
              </p>
              {aiGenerated ? <AiGeneratedTag className="mt-0.5" /> : null}
            </div>
          ) : aiGenerated ? (
            <AiGeneratedTag />
          ) : null}
          {result.summaryMarkdown ? (
            <IntelligenceMarkdown content={result.summaryMarkdown} />
          ) : null}

          <div
            className={cn(
              "captain-kpi-scroll sm:grid sm:grid-cols-2",
              inModal ? "lg:grid-cols-2" : "lg:grid-cols-4",
            )}
          >
            <KpiCard
              label={copy.totalSpent}
              value={formatEur(result.totalSpentEur, false, formatLocale)}
              valueClassName="text-[var(--captain-crimson)]"
              className={BUDGET_KPI_CARD_CLASS}
            />
            <KpiCard
              label={copy.totalIncome}
              value={formatEur(result.totalIncomeEur, false, formatLocale)}
              accent
              className={BUDGET_KPI_CARD_CLASS}
            />
            <KpiCard
              label={copy.savingsRate}
              value={formatPct(result.savingsRatePct, formatLocale)}
              className={BUDGET_KPI_CARD_CLASS}
            />
            <KpiCard
              label={copy.topCategory}
              value={
                result.topCategories[0]
                  ? categoryLabel(result.topCategories[0].category)
                  : "—"
              }
              hint={
                result.topCategories[0]
                  ? formatEur(
                      result.topCategories[0].amount,
                      false,
                      formatLocale,
                    )
                  : undefined
              }
              className={BUDGET_KPI_CARD_CLASS}
            />
          </div>

          {((pieData && pieData.length > 0) ||
            result.trendChart.length > 0 ||
            waterfallData.length > 0) && (
            <BankCsvInsightsCharts
              pieData={pieData}
              trendChart={result.trendChart}
              waterfallData={waterfallData}
              chartConfig={chartConfig}
              formatLocale={formatLocale}
              inModal={inModal}
              categoryBreakdownTitle={copy.categoryBreakdownTitle}
              trendTitle={copy.trendTitle}
              categoryWaterfall={copy.categoryWaterfall}
            />
          )}

          {result.advice.length > 0 ? (
            <div className="space-y-2">
              <p className="captain-type-label text-muted-foreground">
                {copy.captainsAdvice}
              </p>
              <ul className="list-none space-y-2 p-0">
                {result.advice.map((item) => (
                  <li
                    key={item.title}
                    className="rounded-lg border border-border/50 bg-card/25 px-3 py-2.5"
                  >
                    <p className="text-sm font-medium text-foreground">
                      {item.title}
                    </p>
                    <p className="mt-0.5 captain-type-meta leading-relaxed text-muted-foreground">
                      {item.detail}
                      {item.monthlyImpactEur != null ? (
                        <span className="ml-1 font-mono tabular-nums text-[var(--captain-gold-dim)]">
                          (
                          {formatEur(
                            item.monthlyImpactEur,
                            false,
                            formatLocale,
                          )}
                          {copy.saveSection.perMonth})
                        </span>
                      ) : null}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {showDeeper && onAskDeeper ? (
            <button
              type="button"
              disabled={deeperLoading}
              onClick={() => void onAskDeeper()}
              className="captain-touch inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline disabled:opacity-60"
            >
              {deeperLoading ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Sparkles className="size-3.5" aria-hidden />
              )}
              {copy.saveSection.scenarioAnalyst}
            </button>
          ) : null}

          <AiSourceNote
            aiGenerated={aiGenerated}
            className="border-t border-border/30 pt-2.5"
          />
        </div>
      ) : null}
    </div>
  );
}
