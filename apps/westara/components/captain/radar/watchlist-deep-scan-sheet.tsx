"use client";

/**
 * Inline watchlist deep scan — 1–3 symbols (shortlist).
 * Reuses War Room result cards + session cache to limit credit spend.
 * Mobile: bottom sheet; desktop: right rail (Budget/Logbook pattern).
 */

import { Loader2, Radio, Swords, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { GrokErrorCard } from "@/components/captain/grok-error-card";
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
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRadarCopy } from "@/hooks/use-radar-copy";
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
  warRoomHrefForSymbols,
} from "@/lib/captain/ai/stock-intelligence-client-shared";
import {
  type RadarXaiConnectionStatus,
  radarXaiErrorContext,
} from "@/lib/captain/ai/stock-intelligence-status-shared";
import {
  isGrokTradingHeavyEnabled,
  type XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";
import { WATCHLIST_SHORTLIST_MAX } from "@/lib/captain/radar/watchlist-shortlist-shared";
import {
  readWatchlistStockScanCache,
  writeWatchlistStockScanCache,
} from "@/lib/captain/radar/watchlist-stock-scan-cache-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type WatchlistDeepScanSheetProps = {
  /** One or more symbols (max 3). */
  symbols: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  captainName: string;
  xaiStatus: RadarXaiConnectionStatus;
  /** full = War Room depth; pulse = cheap stance. */
  mode?: "full" | "pulse";
  /** Prefetched from open click (auto-run without setState-in-effect). */
  initialResults?: StockIntelligenceResult[] | null;
  initialLoading?: boolean;
  onScanCached?: (symbol: string, scannedAt: string) => void;
  /** Fired after a live run so the list can merge verdict/age optimistically. */
  onScansApplied?: (
    results: StockIntelligenceResult[],
    scannedAt: string,
  ) => void;
};

function formatScannedAt(iso: string, locale: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ts));
}

function normalizeSymbols(symbols: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of symbols) {
    const s = raw.trim().toUpperCase();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= WATCHLIST_SHORTLIST_MAX) break;
  }
  return out;
}

function loadCachedResults(symbols: string[]): {
  results: StockIntelligenceResult[];
  scannedAt: string | null;
  allCached: boolean;
} {
  const results: StockIntelligenceResult[] = [];
  let newest: string | null = null;
  let allCached = symbols.length > 0;
  for (const sym of symbols) {
    const entry = readWatchlistStockScanCache(sym);
    if (!entry) {
      allCached = false;
      continue;
    }
    results.push(entry.result);
    if (!newest || Date.parse(entry.scannedAt) > Date.parse(newest)) {
      newest = entry.scannedAt;
    }
  }
  return {
    results: allCached ? results : [],
    scannedAt: allCached ? newest : null,
    allCached,
  };
}

function WatchlistDeepScanBody({
  symbols,
  captainName,
  xaiStatus,
  mode,
  initialResults,
  initialLoading,
  onScanCached,
  onScansApplied,
  onClose,
}: {
  symbols: string[];
  captainName: string;
  xaiStatus: RadarXaiConnectionStatus;
  mode: "full" | "pulse";
  initialResults?: StockIntelligenceResult[] | null;
  initialLoading?: boolean;
  onScanCached?: (symbol: string, scannedAt: string) => void;
  onScansApplied?: (
    results: StockIntelligenceResult[],
    scannedAt: string,
  ) => void;
  onClose: () => void;
}) {
  const copy = useRadarCopy();
  const warCopy = useWarRoomCopy();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const useHeavyForTrading = isGrokTradingHeavyEnabled();
  const errorContext = radarXaiErrorContext(xaiStatus);
  const list = useMemo(() => normalizeSymbols(symbols), [symbols]);
  const multi = list.length > 1;
  const isPulse = mode === "pulse";

  const boot = useMemo(() => loadCachedResults(list), [list]);
  const [results, setResults] = useState<StockIntelligenceResult[]>(() =>
    initialResults && initialResults.length > 0 ? initialResults : boot.results,
  );
  const [scannedAt, setScannedAt] = useState<string | null>(
    () => boot.scannedAt,
  );
  const [fromCache, setFromCache] = useState(
    () => !(initialResults && initialResults.length > 0) && boot.allCached,
  );
  const [loading, setLoading] = useState(() => Boolean(initialLoading));
  const [includePortfolio, setIncludePortfolio] = useState(true);
  const [budgetRescue, setBudgetRescue] =
    useState<PlanUpgradeRescuePanel | null>(null);
  const [errorKind, setErrorKind] = useState<XaiErrorKind | null>(null);

  const titleLabel = multi
    ? copy.watchlist.scanSheet.titleShortlist(list.length)
    : isPulse
      ? `${copy.watchlist.pulse} · ${list[0] ?? "—"}`
      : copy.watchlist.scanSheet.title(list[0] ?? "—");

  const description = isPulse
    ? multi
      ? copy.watchlist.scanSheet.descriptionPulseShortlist
      : copy.watchlist.scanSheet.descriptionPulse
    : multi
      ? copy.watchlist.scanSheet.descriptionShortlist
      : copy.watchlist.scanSheet.description;

  const runScan = useCallback(
    async (portfolioContext: boolean) => {
      if (list.length === 0) return;
      setErrorKind(null);
      await withBusy(setLoading, async () => {
        try {
          const response = await fetchStockIntelligence({
            symbols: list,
            includePortfolioContext: portfolioContext,
            useHeavyForTrading: isPulse ? false : useHeavyForTrading,
            mode: isPulse ? "pulse" : "full",
          });
          if (!response.ok) {
            const kind = classifyStockIntelligenceApiError(response.body);
            setErrorKind(kind);
            const rescue = planUpgradeRescueFromApiError(response.body);
            if (rescue) {
              setBudgetRescue(
                buildPlanUpgradeRescuePanel({ kind: rescue.kind }),
              );
            }
            toast.error(
              response.body.error ??
                (isPulse
                  ? copy.watchlist.toasts.pulseFailed
                  : copy.watchlist.toasts.scanFailed),
            );
            return;
          }
          setBudgetRescue(null);
          setErrorKind(null);
          if (response.results.length === 0) {
            setErrorKind("unknown");
            toast.error(
              isPulse
                ? copy.watchlist.toasts.pulseFailed
                : copy.watchlist.toasts.scanFailed,
            );
            return;
          }
          const now = new Date().toISOString();
          for (const result of response.results) {
            const entry = writeWatchlistStockScanCache(result, now);
            onScanCached?.(entry.result.symbol, entry.scannedAt);
          }
          onScansApplied?.(response.results, now);
          setResults(response.results);
          setScannedAt(now);
          setFromCache(false);
          toast.success(
            isPulse
              ? copy.watchlist.toasts.pulseReady
              : copy.watchlist.toasts.scanReady,
            {
              description: multi
                ? copy.watchlist.toasts.shortlistReady(response.results.length)
                : response.results[0]?.symbol,
            },
          );
        } catch (err) {
          setErrorKind("unknown");
          toast.error(
            err instanceof Error
              ? err.message
              : isPulse
                ? copy.watchlist.toasts.pulseFailed
                : copy.watchlist.toasts.scanFailed,
          );
        }
      });
    },
    [
      list,
      multi,
      isPulse,
      useHeavyForTrading,
      onScanCached,
      onScansApplied,
      copy.watchlist.toasts,
    ],
  );

  function simulateTrade(r: StockIntelligenceResult) {
    const type = r.simulateTradeType === "sell" ? "sell" : "buy";
    if (r.simulateTradeType === "hold") {
      toast.message(warCopy.toasts.holdTitle, {
        description: warCopy.toasts.holdDescription,
      });
      return;
    }
    router.push(`/log?create=${type}&query=${encodeURIComponent(r.symbol)}`);
  }

  const ModeIcon = isPulse ? Radio : TrendingUp;

  return (
    <>
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/30 px-6 py-5 md:px-7">
        <div className="min-w-0 space-y-1">
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {titleLabel}
          </SheetTitle>
          <SheetDescription className="captain-type-meta leading-relaxed text-muted-foreground">
            {description}
          </SheetDescription>
          <Badge
            variant="outline"
            className="w-fit font-mono text-xs text-muted-foreground"
          >
            {isPulse
              ? copy.watchlist.scanSheet.kindPulse
              : copy.watchlist.scanSheet.kindDeep}
          </Badge>
          {multi ? (
            <p className="font-mono captain-type-meta text-muted-foreground">
              {list.join(" · ")}
            </p>
          ) : null}
        </div>
        <SheetClose
          className="captain-touch captain-focus-ring inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/40 hover:text-foreground"
          aria-label={copy.watchlist.scanSheet.closeAria}
          onClick={onClose}
        >
          <X className="size-4" aria-hidden />
        </SheetClose>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
        <div className="flex flex-wrap items-center gap-2">
          <RadarXaiConnectionBadge xaiStatus={xaiStatus} />
          <Badge
            variant="outline"
            className="captain-type-meta border-border/60 font-mono text-muted-foreground"
          >
            {isPulse
              ? warCopy.modelReasoning
              : useHeavyForTrading
                ? warCopy.modelHeavy
                : warCopy.modelReasoning}
          </Badge>
        </div>
        <RadarXaiConnectionHint xaiStatus={xaiStatus} />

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

        <label className="flex cursor-pointer items-center gap-3 text-sm text-muted-foreground">
          <span className="captain-touch inline-flex size-11 shrink-0 items-center justify-center">
            <input
              type="checkbox"
              checked={includePortfolio}
              onChange={(e) => setIncludePortfolio(e.target.checked)}
              className="size-4 rounded border-border accent-[var(--captain-gold)]"
            />
          </span>
          {copy.watchlist.scanSheet.includeFleet}
        </label>

        <CaptainDecisionRow>
          {list.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="captain-touch gap-2"
              render={
                <Link href={warRoomHrefForSymbols(list)} scroll={false} />
              }
            >
              <Swords className="size-3.5" aria-hidden />
              {warCopy.openWarRoom}
            </Button>
          ) : null}
          <Button
            type="button"
            className={cn(
              "captain-touch gap-2",
              isPulse
                ? "border-border/60 bg-muted/20"
                : "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
            )}
            variant={isPulse ? "outline" : "gold"}
            disabled={loading || list.length === 0}
            onClick={() => void runScan(includePortfolio)}
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <ModeIcon className="size-4" aria-hidden />
            )}
            {loading
              ? copy.watchlist.scanSheet.running
              : results.length > 0
                ? copy.watchlist.scanSheet.runAgain
                : isPulse
                  ? multi
                    ? copy.watchlist.pulseShortlist
                    : copy.watchlist.pulse
                  : multi
                    ? copy.watchlist.scanShortlist
                    : copy.watchlist.deepScan}
          </Button>
        </CaptainDecisionRow>

        {fromCache && scannedAt ? (
          <p className="font-mono captain-type-meta text-muted-foreground">
            {copy.watchlist.scanSheet.cachedHint(
              formatScannedAt(scannedAt, formatLocale),
            )}
          </p>
        ) : null}

        {loading && results.length === 0 ? (
          <div
            className="flex min-h-[12rem] flex-col items-center justify-center gap-2 text-sm text-muted-foreground"
            role="status"
          >
            <Loader2 className="size-5 animate-spin" aria-hidden />
            {copy.watchlist.scanSheet.running}
          </div>
        ) : null}

        {!loading && results.length === 0 ? (
          <p className="rounded-lg border border-border/50 bg-muted/10 px-3 py-4 text-center text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}

        {results.map((result) => (
          <StockIntelligenceResultCard
            key={result.symbol}
            result={result}
            captainName={captainName}
            onSimulateTrade={simulateTrade}
            showOpenWarRoom={!multi}
          />
        ))}
        <StockIntelligenceSourceNote results={results} />
      </div>
    </>
  );
}

export function WatchlistDeepScanSheet({
  symbols,
  open,
  onOpenChange,
  captainName,
  xaiStatus,
  mode = "full",
  initialResults = null,
  initialLoading = false,
  onScanCached,
  onScansApplied,
}: WatchlistDeepScanSheetProps) {
  const isMobile = useIsMobile();
  const side = isMobile ? "bottom" : "right";
  const list = normalizeSymbols(symbols);
  const resultKey =
    initialResults?.map((r) => r.symbol).join(",") ||
    (initialLoading ? "loading" : "idle");
  const sheetKey = `${mode}:${list.join("|")}:${resultKey}`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        dismiss="drag"
        showCloseButton={false}
        className={cn(
          "captain-sheet captain-trade-sheet flex w-full flex-col gap-0 overflow-hidden overscroll-y-contain p-0",
          isMobile
            ? "max-h-[92dvh] rounded-t-2xl border-t border-border/80"
            : "h-full border-l border-[var(--captain-gold)]/15 sm:max-w-lg",
        )}
      >
        {open && list.length > 0 ? (
          <WatchlistDeepScanBody
            key={sheetKey}
            symbols={list}
            captainName={captainName}
            xaiStatus={xaiStatus}
            mode={mode}
            initialResults={initialResults}
            initialLoading={initialLoading}
            onScanCached={onScanCached}
            onScansApplied={onScansApplied}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
