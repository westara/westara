"use client";

import { Anchor, FileDown, Loader2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import {
  AiGeneratedTag,
  AiSourceNote,
} from "@/components/captain/intelligence/ai-generated-label";
import { IntelligenceMarkdown } from "@/components/captain/intelligence/intelligence-markdown";
import { ProfileSubsectionLabel } from "@/components/captain/profile-section-card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useBudgetAiCopy } from "@/hooks/use-budget-ai-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { isModelGeneratedSource } from "@/lib/captain/ai/ai-generated-marking-shared";
import { exportIntelligencePdf } from "@/lib/captain/ai/ai-intelligence-pdf-export";
import type { BudgetIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import { periodLabel } from "@/lib/captain/budget/budget-shared";
import {
  BUDGET_FILTER_CHIP_ACTIVE_CLASS,
  BUDGET_FILTER_CHIP_CLASS,
  BUDGET_FILTER_CHIP_IDLE_CLASS,
  BUDGET_FILTER_CHIPS_ROW_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";

import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const HouseholdScenarioCharts = dynamic(
  () =>
    import("@/components/captain/intelligence/household-scenarios-charts").then(
      (m) => m.HouseholdScenarioCharts,
    ),
  { ssr: false },
);

type HouseholdScenariosPanelProps = {
  captainName: string;
  years: number[];
  year: number;
  month: number;
  onYearChange: (year: number) => void;
  onMonthChange: (month: number) => void;
  result: BudgetIntelligenceResult | null;
  onResultChange: (result: BudgetIntelligenceResult | null) => void;
  /** Optional parent-owned loading (e.g. handoff from another surface). */
  externalLoading?: boolean;
};

/** Insight priority cards — text stays foreground/muted (mode-safe). */
const PRIORITY_CLASS = {
  high: "border-amber-600/25 bg-amber-500/[0.08] dark:border-amber-500/25 dark:bg-amber-500/6",
  medium: "border-border/60 bg-muted/25 dark:bg-muted/15",
  low: "border-border/50 bg-muted/15 dark:bg-card/20",
} as const;

export function HouseholdScenariosPanel({
  captainName,
  years,
  year,
  month,
  onYearChange,
  onMonthChange,
  result,
  onResultChange,
  externalLoading = false,
}: HouseholdScenariosPanelProps) {
  const copy = useBudgetAiCopy();
  const s = copy.scenarios;
  const { money, formatLocale } = useFormatBaseMoney();
  const { locale: uiLocale } = useCaptainLocale();
  const { toastCaptainError } = useCaptainErrorToast();
  const [context, setContext] = useState("");
  const [loading, setLoading] = useState(false);
  const isBusy = loading || externalLoading;

  const monthOptions = useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) => {
        const value = index + 1;
        const label = new Date(2024, index, 1).toLocaleString(formatLocale, {
          month: "short",
        });
        return { value, label };
      }),
    [formatLocale],
  );

  const yearOptions = years.length ? years : [year];
  const selectedPeriod = periodLabel(year, month, formatLocale);

  async function runAnalysis() {
    await withBusy(setLoading, async () => {
      try {
        const data = await captainFetchJson<{
          result?: BudgetIntelligenceResult;
        }>("/api/ai/intelligence/budget", {
          method: "POST",
          body: JSON.stringify({
            year,
            month,
            pastedCsv: context.trim() || undefined,
            includeScenarios: true,
          }),
        });
        if (data.result) {
          onResultChange(data.result);
          toast.success(copy.toasts.scenarioReady, {
            description:
              data.result.source === "grok"
                ? data.result.modelId
                : copy.demoLocal,
          });
        }
      } catch (err) {
        toastCaptainError(copy.toasts.scenarioFailed, err, {
          fallbackMessage: copy.toasts.analysisFailed,
        });
      }
    });
  }

  return (
    <section
      aria-labelledby="household-scenarios-heading"
      className="space-y-5 rounded-xl border border-border/70 bg-card p-4 shadow-sm sm:p-5 dark:bg-card/40 dark:shadow-none"
    >
      <header className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <h2
            id="household-scenarios-heading"
            className="font-[family-name:var(--font-captain-display)] text-base font-medium tracking-tight text-foreground"
          >
            {s.title}
          </h2>
          <CaptainInfoTip text={s.hint} ariaLabel={s.hintAria} />
        </div>
        <p className="captain-type-meta text-muted-foreground">
          {s.dataLead}{" "}
          <Link
            href={`/budget?year=${year}`}
            className="font-medium text-foreground/85 underline-offset-2 hover:text-foreground hover:underline"
          >
            {s.dataBudgetLink}
          </Link>{" "}
          {s.dataJoin}{" "}
          <Link
            href={`/budget/spend?year=${year}&month=${month}`}
            className="font-medium text-foreground/85 underline-offset-2 hover:text-foreground hover:underline"
          >
            {s.dataActualsLink}
          </Link>
          {s.dataSuffix}
          <span className="text-muted-foreground/80">
            {" "}
            · {s.periodSummary(selectedPeriod)}
          </span>
        </p>
      </header>

      {/* Period */}
      <div className="space-y-2.5">
        <ProfileSubsectionLabel>{s.periodLabel}</ProfileSubsectionLabel>
        <div className="flex flex-wrap items-center gap-1.5">
          {yearOptions.map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => onYearChange(y)}
              className={cn(
                BUDGET_FILTER_CHIP_CLASS,
                "captain-touch tabular-nums",
                year === y
                  ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                  : BUDGET_FILTER_CHIP_IDLE_CLASS,
              )}
              aria-pressed={year === y}
            >
              {y}
            </button>
          ))}
        </div>
        <fieldset
          className={cn(
            BUDGET_FILTER_CHIPS_ROW_CLASS,
            "m-0 gap-1 border-0 p-0 sm:gap-1.5",
          )}
          aria-label={copy.month}
        >
          {monthOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => onMonthChange(option.value)}
              className={cn(
                BUDGET_FILTER_CHIP_CLASS,
                "captain-touch min-w-9",
                month === option.value
                  ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                  : BUDGET_FILTER_CHIP_IDLE_CLASS,
              )}
              aria-pressed={month === option.value}
            >
              {option.label}
            </button>
          ))}
        </fieldset>
      </div>

      {/* Optional question + starters */}
      <div className="space-y-2.5 border-t border-border/40 pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <ProfileSubsectionLabel>{s.questionLabel}</ProfileSubsectionLabel>
          <span className="captain-type-meta text-muted-foreground">
            {s.questionOptional}
          </span>
        </div>
        <Label htmlFor="household-scenario-context" className="sr-only">
          {s.questionLabel}
        </Label>
        <Textarea
          id="household-scenario-context"
          value={context}
          onChange={(e) => setContext(e.target.value)}
          placeholder={s.questionPlaceholder}
          rows={2}
          spellCheck
          className="captain-input min-h-[4.25rem] resize-y text-sm leading-relaxed"
        />
        {context.trim() ? (
          <button
            type="button"
            onClick={() => setContext("")}
            className="captain-touch captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {s.clearQuestion}
          </button>
        ) : null}

        <div className="space-y-1.5 pt-0.5">
          <p className="captain-type-meta text-muted-foreground">
            {s.promptsLabel}
          </p>
          <ul className="flex list-none flex-col gap-1.5 p-0 sm:flex-row sm:flex-wrap">
            {copy.samplePrompts.map((prompt, index) => {
              const selected = context === prompt;
              return (
                <li key={prompt} className="min-w-0 sm:max-w-[min(100%,22rem)]">
                  <button
                    type="button"
                    onClick={() => setContext(prompt)}
                    className={cn(
                      "captain-touch captain-focus-ring w-full rounded-lg border px-3 py-2 text-left font-sans text-xs leading-snug transition-colors sm:text-[13px]",
                      selected
                        ? "border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/8 text-foreground"
                        : "border-border/55 bg-background/50 text-muted-foreground hover:border-border hover:bg-card/60 hover:text-foreground",
                    )}
                  >
                    <span className="line-clamp-2 font-sans text-pretty">
                      {`${index + 1}. ${prompt}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <Button
        variant="gold"
        className="captain-touch h-11 min-h-11 w-full gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:w-auto sm:min-w-[14rem] sm:px-6"
        disabled={isBusy}
        aria-busy={isBusy}
        onClick={() => void runAnalysis()}
      >
        {isBusy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Anchor className="size-4" aria-hidden />
        )}
        {isBusy ? s.running : copy.runScenarioAnalyst}
      </Button>

      {result ? (
        <div
          className="space-y-4 border-t border-border/50 pt-4"
          aria-live="polite"
          {...(isModelGeneratedSource(result.source)
            ? { "data-ai-generated": "true" }
            : {})}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <p className="captain-type-label text-muted-foreground">
                {s.resultsLabel}
              </p>
              {isModelGeneratedSource(result.source) ? (
                <AiGeneratedTag />
              ) : null}
            </div>
            <p className="text-base font-medium text-pretty text-foreground">
              {result.headline}
            </p>
          </div>

          {result.insights.length > 0 ? (
            <div className="space-y-2">
              <ProfileSubsectionLabel>{s.insightsTitle}</ProfileSubsectionLabel>
              <ul className="list-none space-y-2 p-0">
                {result.insights.map((insight) => (
                  <li
                    key={`${insight.title}-${insight.priority}`}
                    className={cn(
                      "rounded-lg border px-3 py-2.5",
                      PRIORITY_CLASS[insight.priority],
                    )}
                  >
                    <p className="text-sm font-medium text-foreground">
                      {insight.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {insight.detail}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {result.scenarios.length > 0 ? (
            <div className="space-y-2">
              <ProfileSubsectionLabel>
                {s.scenariosTitle}
              </ProfileSubsectionLabel>
              <ul className="list-none space-y-2 p-0">
                {result.scenarios.map((scenario) => (
                  <li
                    key={scenario.name}
                    className="rounded-lg border border-border/50 bg-card/25 px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-medium text-foreground">
                        {scenario.name}
                      </p>
                      <p className="shrink-0 font-mono text-sm tabular-nums text-[var(--captain-gold-dim)]">
                        {s.monthlyDelta(scenario.monthlyDeltaEur)}
                      </p>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {scenario.narrative}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <IntelligenceMarkdown content={result.summaryMarkdown} />

          {result.categoryChart.length > 0 || result.trendChart.length > 0 ? (
            <HouseholdScenarioCharts
              categoryChart={result.categoryChart}
              trendChart={result.trendChart}
              categoryChartTitle={s.categoryChartTitle}
              trendChartTitle={s.trendChartTitle}
              chartActual={copy.chartActual}
              chartPlanned={copy.chartPlanned}
              money={money}
            />
          ) : null}

          {result.recommendations.length > 0 ? (
            <div className="space-y-2">
              <ProfileSubsectionLabel>
                {s.recommendationsTitle}
              </ProfileSubsectionLabel>
              <ul className="list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                {result.recommendations.map((item) => (
                  <li key={item} className="text-pretty">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <Button
            size="sm"
            variant="outline"
            className="h-10 gap-2 border-border/70"
            onClick={() => {
              void (async () => {
                try {
                  const pdfResult = await exportIntelligencePdf({
                    kind: "budget",
                    captainName,
                    budget: result,
                    locale: uiLocale,
                  });
                  if (pdfResult.ok) {
                    toast.success(copy.toasts.scenarioReady);
                  } else {
                    toast.error(copy.toasts.scenarioFailed);
                  }
                } catch {
                  toast.error(copy.toasts.scenarioFailed);
                }
              })();
            }}
          >
            <FileDown className="size-4" aria-hidden />
            {copy.exportPdf}
          </Button>

          <AiSourceNote
            aiGenerated={isModelGeneratedSource(result.source)}
            className="border-t border-border/30 pt-3"
          />
        </div>
      ) : externalLoading ? (
        <div
          className="rounded-lg border border-dashed border-border/50 bg-card/20 px-4 py-6 text-center"
          role="status"
          aria-live="polite"
        >
          <Loader2
            className="mx-auto size-5 animate-spin text-muted-foreground/70"
            aria-hidden
          />
          <p className="mt-2 text-sm font-medium text-foreground">
            {s.running}
          </p>
        </div>
      ) : null}
    </section>
  );
}
