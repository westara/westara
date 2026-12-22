"use client";

/**
 * Shared stock intelligence briefing card — War Room + watchlist deep scan.
 */

import { FileDown } from "lucide-react";
import Link from "next/link";
import {
  AiGeneratedTag,
  AiSourceNote,
} from "@/components/captain/intelligence/ai-generated-label";
import { IntelligenceMarkdown } from "@/components/captain/intelligence/intelligence-markdown";
import { Button } from "@/components/ui/button";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useWarRoomCopy } from "@/hooks/use-war-room-copy";
import { isModelGeneratedSource } from "@/lib/captain/ai/ai-generated-marking-shared";
import { exportIntelligencePdf } from "@/lib/captain/ai/ai-intelligence-pdf-export";
import {
  type StockIntelligenceResult,
  verdictTone,
} from "@/lib/captain/ai/ai-intelligence-shared";
import { warRoomHrefForSymbol } from "@/lib/captain/ai/stock-intelligence-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type StockIntelligenceResultCardProps = {
  result: StockIntelligenceResult;
  captainName: string;
  onSimulateTrade: (result: StockIntelligenceResult) => void;
  /** When set, show open-in-War-Room deep link (watchlist sheet). */
  showOpenWarRoom?: boolean;
  className?: string;
};

/**
 * The short line once under a list of result cards (Legal §2: once per page),
 * not on every card. The KI chip stays on each model-written card.
 */
export function StockIntelligenceSourceNote({
  results,
  className,
}: {
  results: readonly StockIntelligenceResult[];
  className?: string;
}) {
  if (results.length === 0) return null;
  return (
    <AiSourceNote
      aiGenerated={results.some((result) =>
        isModelGeneratedSource(result.source),
      )}
      className={cn("px-1", className)}
    />
  );
}

export function StockIntelligenceVerdictBadge({
  result,
}: {
  result: StockIntelligenceResult;
}) {
  const copy = useWarRoomCopy();
  const tone = verdictTone(result.verdict);
  return (
    <div
      className={cn(
        "rounded-xl border px-4 py-3 text-center",
        tone === "positive" && "border-emerald-500/30 bg-emerald-500/8",
        tone === "negative" &&
          "border-[var(--captain-crimson)]/30 bg-[var(--captain-crimson)]/6",
        tone === "neutral" && "border-border/60 bg-muted/15",
      )}
    >
      <p className="captain-type-label text-muted-foreground">
        {copy.captainsVerdict}
      </p>
      <p className="mt-1 font-[family-name:var(--font-captain-display)] text-2xl font-semibold text-foreground">
        {copy.verdictLabels[result.verdict]}
      </p>
      <p className="mt-1 font-mono text-sm tabular-nums text-[var(--captain-gold)]">
        {copy.confidencePct(result.confidencePct)}
      </p>
    </div>
  );
}

export function StockIntelligenceResultCard({
  result,
  captainName,
  onSimulateTrade,
  showOpenWarRoom = false,
  className,
}: StockIntelligenceResultCardProps) {
  const copy = useWarRoomCopy();
  const { locale } = useCaptainLocale();
  const aiGenerated = isModelGeneratedSource(result.source);

  return (
    <article
      className={cn(
        "space-y-4 rounded-xl border border-border/70 bg-card/25 p-4 sm:p-5",
        className,
      )}
      {...(aiGenerated ? { "data-ai-generated": "true" } : {})}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <p className="font-mono text-sm font-semibold text-[var(--captain-gold)]">
            {result.symbol}
          </p>
          {aiGenerated ? <AiGeneratedTag /> : null}
        </div>
        <p className="captain-type-meta font-mono text-muted-foreground">
          {result.source === "local" ? copy.demoLocal : result.modelId}
        </p>
      </div>

      <StockIntelligenceVerdictBadge result={result} />
      <p className="text-sm font-medium text-foreground">{result.headline}</p>
      <IntelligenceMarkdown content={result.summaryMarkdown} />

      <div className="grid gap-2 text-xs sm:grid-cols-2">
        <div className="rounded-lg border border-border/50 bg-muted/15 px-3 py-2">
          <p className="text-muted-foreground">{copy.sentiment}</p>
          <p className="font-mono tabular-nums text-foreground">
            {result.sentimentScore > 0 ? "+" : ""}
            {result.sentimentScore}
          </p>
        </div>
        <div className="rounded-lg border border-border/50 bg-muted/15 px-3 py-2">
          <p className="text-muted-foreground">{copy.riskReward}</p>
          <p className="font-mono tabular-nums text-foreground">
            {result.riskRewardRatio}
          </p>
        </div>
        <div className="rounded-lg border border-border/50 bg-muted/15 px-3 py-2 sm:col-span-2">
          <p className="text-muted-foreground">{copy.suggestedPosition}</p>
          <p className="font-mono tabular-nums text-[var(--captain-gold)]">
            {result.suggestedPositionPct}
            {"\u00a0"}% {copy.equitiesBookPct}
          </p>
        </div>
      </div>

      {result.momentumSummary ? (
        <div className="rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5">
          <p className="captain-type-label text-muted-foreground">
            {copy.momentum}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-foreground/90 sm:text-xs">
            {result.momentumSummary}
          </p>
        </div>
      ) : null}

      {result.crowdPsychology ? (
        <div className="rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5">
          <p className="captain-type-label text-muted-foreground">
            {copy.crowdPsychology}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-foreground/90 sm:text-xs">
            {result.crowdPsychology}
          </p>
        </div>
      ) : null}

      {result.macroOverlay ? (
        <div className="rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5">
          <p className="captain-type-label text-muted-foreground">
            {copy.macroOverlay}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-foreground/90 sm:text-xs">
            {result.macroOverlay}
          </p>
        </div>
      ) : null}

      {result.keyReasons.length > 0 ? (
        <ul className="list-disc space-y-1 pl-4 text-sm text-muted-foreground sm:text-xs">
          {result.keyReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}

      {result.risks.length > 0 ? (
        <div>
          <p className="captain-type-label text-muted-foreground">
            {copy.risks}
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-muted-foreground sm:text-xs">
            {result.risks.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="gold"
          size="sm"
          className="captain-touch h-10 gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
          onClick={() => onSimulateTrade(result)}
        >
          {copy.simulateTrade}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="captain-touch h-10 gap-2"
          onClick={() => {
            void (async () => {
              try {
                const pdfResult = await exportIntelligencePdf({
                  kind: "stock",
                  captainName,
                  stocks: [result],
                  locale,
                });
                if (pdfResult.ok) {
                  toast.success(copy.toasts.reportReady);
                } else {
                  toast.error(copy.toasts.analysisFailed);
                }
              } catch {
                toast.error(copy.toasts.analysisFailed);
              }
            })();
          }}
        >
          <FileDown className="size-4" aria-hidden />
          {copy.exportPdf}
        </Button>
        {showOpenWarRoom ? (
          <Button
            size="sm"
            variant="outline"
            className="captain-touch h-10 gap-2"
            render={
              <Link href={warRoomHrefForSymbol(result.symbol)} scroll={false} />
            }
          >
            {copy.openWarRoom}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
