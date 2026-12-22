"use client";

/**
 * Parked under Radar as optional research (docs/ai-contract.md).
 * Not part of Ask Westara — must not share tools, prompts, or sheet.
 */

import { Loader2, Sparkles, Swords, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CaptainBetaBadge } from "@/components/captain/captain-beta-badge";
import { GrokErrorCard } from "@/components/captain/grok-error-card";
import { RadarGrokPathCallout } from "@/components/captain/intelligence/radar-grok-path-callout";
import {
  RadarXaiConnectionBadge,
  RadarXaiConnectionHint,
} from "@/components/captain/intelligence/radar-xai-connection-badge";
import {
  StockIntelligenceResultCard,
  StockIntelligenceSourceNote,
} from "@/components/captain/intelligence/stock-intelligence-result-card";
import { PlanUpgradeRescueCard } from "@/components/captain/plan-upgrade-rescue-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useWarRoomCopy } from "@/hooks/use-war-room-copy";
import {
  buildPlanUpgradeRescuePanel,
  type PlanUpgradeRescuePanel,
  planUpgradeRescueFromApiError,
} from "@/lib/billing/plan-upgrade-rescue-shared";
import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import {
  classifyStockIntelligenceApiError,
  fetchStockIntelligence,
} from "@/lib/captain/ai/stock-intelligence-client-shared";
import {
  type RadarXaiConnectionStatus,
  radarXaiErrorContext,
} from "@/lib/captain/ai/stock-intelligence-status-shared";
import { resolveGrokConnectionPath } from "@/lib/captain/integrations/grok-connection-path-shared";
import {
  isGrokTradingHeavyEnabled,
  type XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";
import { writeWatchlistStockScanCache } from "@/lib/captain/radar/watchlist-stock-scan-cache-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type StockWarRoomPanelProps = {
  captainName: string;
  xaiStatus: RadarXaiConnectionStatus;
  /** Pre-fill from watchlist deep-link (?symbol=) */
  initialSymbol?: string;
  /** Multi-ticker prefill (?symbols=AAPL,MSFT) */
  initialSymbols?: string[];
};

function initialTickersValue(
  initialSymbol?: string,
  initialSymbols?: string[],
): string {
  if (initialSymbols && initialSymbols.length > 0) {
    return initialSymbols
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 3)
      .join(", ");
  }
  return initialSymbol?.trim().toUpperCase() || "AAPL";
}

export function StockWarRoomPanel({
  captainName,
  xaiStatus,
  initialSymbol = "AAPL",
  initialSymbols,
}: StockWarRoomPanelProps) {
  const copy = useWarRoomCopy();
  const { localizeError } = useCaptainErrorToast();
  const tMeta = useTranslations("metadata");
  const useHeavyForTrading = isGrokTradingHeavyEnabled();
  const router = useRouter();
  const errorContext = radarXaiErrorContext(xaiStatus);
  const grokLive = resolveGrokConnectionPath(xaiStatus).live;

  const [tickers, setTickers] = useState(() =>
    initialTickersValue(initialSymbol, initialSymbols),
  );
  const [includePortfolio, setIncludePortfolio] = useState(true);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockResults, setStockResults] = useState<StockIntelligenceResult[]>(
    [],
  );
  const [budgetRescue, setBudgetRescue] =
    useState<PlanUpgradeRescuePanel | null>(null);
  const [errorKind, setErrorKind] = useState<XaiErrorKind | null>(null);

  async function runStockAnalysis() {
    const symbols = tickers
      .split(/[,\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 3);
    if (!symbols.length) return;

    setErrorKind(null);
    await withBusy(setStockLoading, async () => {
      try {
        const response = await fetchStockIntelligence({
          symbols,
          includePortfolioContext: includePortfolio,
          useHeavyForTrading,
        });
        if (!response.ok) {
          const kind = classifyStockIntelligenceApiError(response.body);
          setErrorKind(kind);
          const rescue = planUpgradeRescueFromApiError(response.body);
          if (rescue) {
            setBudgetRescue(buildPlanUpgradeRescuePanel({ kind: rescue.kind }));
          }
          toast.error(
            localizeError(response.body.error ?? copy.toasts.analysisFailed),
          );
          return;
        }
        setBudgetRescue(null);
        setErrorKind(null);
        setStockResults(response.results);
        for (const result of response.results) {
          writeWatchlistStockScanCache(result);
        }
        toast.success(copy.toasts.reportReady);
      } catch (err) {
        setErrorKind("unknown");
        toast.error(
          localizeError(
            err instanceof Error ? err.message : copy.toasts.analysisFailed,
          ),
        );
      }
    });
  }

  function simulateTrade(result: StockIntelligenceResult) {
    const type = result.simulateTradeType === "sell" ? "sell" : "buy";
    if (result.simulateTradeType === "hold") {
      toast.message(copy.toasts.holdTitle, {
        description: copy.toasts.holdDescription,
      });
      return;
    }
    router.push(
      `/log?create=${type}&query=${encodeURIComponent(result.symbol)}`,
    );
  }

  return (
    <div className="radar-war-room fleet-stagger space-y-6">
      <header className="captain-form-section space-y-3 rounded-xl border border-border/70 bg-card/25 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Swords
                className="size-4 text-[var(--captain-crimson)]/80"
                aria-hidden
              />
              <h2 className="font-[family-name:var(--font-captain-display)] text-base font-semibold text-foreground sm:text-lg">
                {copy.title}
              </h2>
              <CaptainBetaBadge label={tMeta("brandBeta")} />
            </div>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {copy.description(captainName)}
            </p>
            <RadarXaiConnectionHint xaiStatus={xaiStatus} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RadarXaiConnectionBadge xaiStatus={xaiStatus} />
            <Badge className="border-violet-500/25 bg-violet-500/8 font-mono text-xs text-violet-100/90">
              {useHeavyForTrading ? copy.modelHeavy : copy.modelReasoning}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              className="captain-touch h-10 gap-1.5 border-border/70"
              render={<Link href="/settings/integrations#intelligence" />}
            >
              <Sparkles className="size-3.5" aria-hidden />
              {copy.grokHub}
            </Button>
          </div>
        </div>
      </header>

      <RadarGrokPathCallout
        xaiStatus={xaiStatus}
        copy={{
          title: copy.radarTabs.grokPathTitle,
          planBody: copy.radarTabs.grokPathPlan,
          setupBody: copy.radarTabs.grokPathSetup,
          hubLabel: copy.radarTabs.grokPathHub,
          plansLabel: copy.radarTabs.grokPathPlans,
        }}
      />

      {errorKind ? (
        <GrokErrorCard
          kind={errorKind}
          captainName={captainName}
          compact
          errorContext={errorContext}
        />
      ) : null}

      {budgetRescue ? (
        <PlanUpgradeRescueCard
          panel={budgetRescue}
          variant="compact"
          onDismiss={() => setBudgetRescue(null)}
        />
      ) : null}

      <section className="space-y-4 rounded-xl border border-border/70 bg-card/25 p-4 sm:p-5">
        <div className="space-y-1.5">
          <Label htmlFor="war-room-tickers">{copy.tickersLabel}</Label>
          <Input
            id="war-room-tickers"
            value={tickers}
            onChange={(e) => setTickers(e.target.value)}
            placeholder={copy.tickersPlaceholder}
            className="captain-input h-10 min-h-10 font-mono uppercase"
            disabled={!grokLive && !stockLoading}
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={includePortfolio}
            onChange={(e) => setIncludePortfolio(e.target.checked)}
            disabled={!grokLive}
            className="size-4 rounded border-border accent-[var(--captain-gold)]"
          />
          {copy.includeFleetContext}
        </label>

        <fieldset disabled={!grokLive}>
          <legend className="sr-only">{copy.samplePromptsLegend}</legend>
          <div className="flex flex-wrap gap-2">
            {copy.samplePrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  const match = prompt.match(/[A-Z][A-Z0-9.-]{0,10}/);
                  if (match) setTickers(match[0]);
                }}
                className={cn(
                  "captain-touch captain-premium-chip rounded-full border border-border/50 px-3 py-2 captain-type-meta text-muted-foreground",
                  "hover:border-violet-500/35 hover:text-foreground",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
                  !grokLive && "pointer-events-none opacity-50",
                )}
              >
                {prompt.slice(0, 40)}…
              </button>
            ))}
          </div>
        </fieldset>

        <Button
          className="captain-touch h-10 w-full gap-2 border-violet-500/30 bg-violet-500/10 text-violet-50 hover:bg-violet-500/18"
          disabled={stockLoading || !grokLive}
          onClick={() => void runStockAnalysis()}
        >
          {stockLoading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <TrendingUp className="size-4" aria-hidden />
          )}
          {copy.runStockIntelligence}
        </Button>
      </section>

      {stockResults.map((result) => (
        <StockIntelligenceResultCard
          key={result.symbol}
          result={result}
          captainName={captainName}
          onSimulateTrade={simulateTrade}
        />
      ))}
      <StockIntelligenceSourceNote results={stockResults} />
    </div>
  );
}
