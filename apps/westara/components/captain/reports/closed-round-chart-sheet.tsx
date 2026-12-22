"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NotebookText, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { FleetPositionPriceChart } from "@/components/captain/fleet/fleet-position-price-chart";
import { Button } from "@/components/ui/button";
import type { ChartConfig } from "@/components/ui/chart";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import {
  CHART_AVG_COST,
  CHART_CAPTAIN_GOLD,
  CHART_SMA_200,
} from "@/lib/captain/core/chart-colors-shared";
import {
  formatDate,
  formatPrice,
  formatQty,
} from "@/lib/captain/core/formatters";
import {
  buildPositionChartOverlay,
  POSITION_CHART_SMA_PERIOD,
  type PositionChartOverlayEvent,
  shouldExtendPositionHistory,
  tapeStartsAfterFirstEvent,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import { postPositionHistoryExtend } from "@/lib/captain/fleet/fleet-position-history-extend-client-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import { fetchClosedRoundChartClient } from "@/lib/captain/reports/closed-round-chart-client-shared";
import { resolveClosedRoundChartSeries } from "@/lib/captain/reports/closed-round-chart-shared";
import { buildLogbookFilterHref } from "@/lib/captain/reports/logbook-table-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type ClosedRoundChartSheetProps = {
  row: ClosedPositionRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ClosedRoundChartSheet({
  row,
  open,
  onOpenChange,
}: ClosedRoundChartSheetProps) {
  const copy = useReportsCopy();
  const fleetCopy = useFleetCopy();
  const logbookCopy = useLogbookCopy();
  const { signed, money, formatLocale, currency } = useFormatBaseMoney();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [extendingHistory, setExtendingHistory] = useState(false);
  const [extendAttempted, setExtendAttempted] = useState(false);
  const [extendRowId, setExtendRowId] = useState(row?.id ?? null);
  if (extendRowId !== (row?.id ?? null)) {
    setExtendRowId(row?.id ?? null);
    setExtendingHistory(false);
    setExtendAttempted(false);
  }
  const chartQuery = useQuery({
    queryKey: [
      "closed-round-chart",
      row?.accountId,
      row?.symbol,
      row?.openDate,
      row?.closeDate,
    ],
    queryFn: () =>
      fetchClosedRoundChartClient({
        symbol: row?.symbol ?? "",
        accountId: row?.accountId ?? "",
        openDate: row?.openDate ?? "",
        closeDate: row?.closeDate ?? "",
      }),
    enabled: Boolean(open && row?.openDate && row.accountId && row.symbol),
  });
  const payload = chartQuery.data ?? null;
  const loading = chartQuery.isPending;
  const error = chartQuery.isError;

  const series = useMemo(() => {
    if (!row?.openDate || !payload) return null;
    return resolveClosedRoundChartSeries({
      priceHistory: payload.priceHistory,
      events: payload.chartEvents.map((event) => ({
        id: event.id,
        transactionDate: event.transactionDate,
        transactionType: event.transactionType,
        quantity: event.quantity,
        price: event.price,
        amountEur: event.amountEur,
        notes: event.notes,
      })),
      openDate: row.openDate,
      closeDate: row.closeDate,
    });
  }, [payload, row]);

  const tapeFromDate =
    series &&
    !series.usedFillPath &&
    row?.openDate &&
    tapeStartsAfterFirstEvent(series.visibleHistory, row.openDate)
      ? series.visibleHistory[0]?.date
      : null;
  const canExtend =
    Boolean(row && payload && !series?.usedFillPath && !extendAttempted) &&
    shouldExtendPositionHistory({
      storedDays: payload?.priceHistory.length ?? 0,
      tapeStartsAfterFirstEvent: tapeStartsAfterFirstEvent(
        payload?.priceHistory ?? [],
        row?.openDate ?? null,
      ),
    });

  const handleExtendHistory = () => {
    if (!row || extendAttempted) return;
    void withBusy(setExtendingHistory, async () => {
      try {
        const result = await postPositionHistoryExtend({ symbol: row.symbol });
        setExtendAttempted(true);
        if (result.inserted > 0) {
          await queryClient.invalidateQueries({
            queryKey: ["closed-round-chart"],
          });
        }
      } catch {
        // Quiet — fill path or stored tape stays.
      }
    });
  };

  const showSma =
    Boolean(series) &&
    !series?.usedFillPath &&
    (payload?.priceHistory.length ?? 0) >= POSITION_CHART_SMA_PERIOD;

  const quoteCurrency = payload?.quoteCurrency?.trim() || currency;

  const overlay = useMemo(() => {
    if (!series) return null;
    return buildPositionChartOverlay({
      priceHistory: series.visibleHistory,
      transactions: series.roundEvents,
      avgCost: row?.avgCostPerShare ?? null,
      smaLookbackHistory: showSma ? payload?.priceHistory : undefined,
      smaPeriod: showSma ? POSITION_CHART_SMA_PERIOD : null,
    });
  }, [payload?.priceHistory, row?.avgCostPerShare, series, showSma]);

  const chartConfig = {
    close: {
      label: fleetCopy.sheet.chartClose,
      ...CHART_CAPTAIN_GOLD,
    },
    avgCost: {
      label: fleetCopy.sheet.labels.avgCost,
      ...CHART_AVG_COST,
    },
    sma200: {
      label: fleetCopy.sheet.chartSma200,
      ...CHART_SMA_200,
    },
  } satisfies ChartConfig;

  const logbookHref = row
    ? buildLogbookFilterHref({
        accountFilters: [row.accountId],
        query: row.symbol,
      })
    : "/log";

  if (!row) return null;

  const title = row.name?.trim() || row.symbol;
  const dateLine =
    row.openDate != null
      ? `${formatDate(row.openDate, formatLocale)} – ${formatDate(row.closeDate, formatLocale)}`
      : formatDate(row.closeDate, formatLocale);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        dismiss="drag"
        showCloseButton={!isMobile}
        className="captain-sheet captain-trade-sheet flex w-full flex-col overflow-hidden border-l border-[var(--captain-gold)]/15 bg-card p-0"
        aria-busy={loading}
      >
        <header className="sticky top-0 z-10 shrink-0 border-b border-border/30 bg-card/90 py-5 backdrop-blur-md md:py-6">
          <div className="flex items-start justify-between gap-3 px-6 pr-2 md:pr-12">
            <div className="min-w-0 space-y-1">
              <p className="captain-type-label text-[var(--captain-gold-dim)]">
                {copy.closed.chart.eyebrow}
              </p>
              <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
                {title}
                {row.name ? ` · ${row.symbol}` : ""}
              </SheetTitle>
              <SheetDescription className="captain-type-meta truncate text-muted-foreground">
                {row.accountName} · <FormattedNumericText text={dateLine} />
              </SheetDescription>
            </div>
            <nav className="flex shrink-0 items-center gap-0.5">
              <Link
                href={logbookHref}
                className="captain-focus-ring captain-touch inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground sm:size-10"
                aria-label={copy.closed.logbookAria(title, row.symbol)}
                title={copy.closed.logbookAria(title, row.symbol)}
                onClick={() => onOpenChange(false)}
              >
                <NotebookText className="size-4" aria-hidden />
              </Link>
              <SheetClose
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="captain-sheet-header-close captain-touch shrink-0 md:hidden"
                  />
                }
              >
                <X className="size-4" aria-hidden />
                <span className="sr-only">{copy.closed.chart.closeAria}</span>
              </SheetClose>
            </nav>
          </div>
        </header>

        <div className="overflow-y-auto px-6 py-8 md:px-7">
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <p className="captain-type-label text-muted-foreground">
                  {copy.closed.mobile.avgCostPerShare}
                </p>
                <p className="mt-1 font-mono text-sm tabular-nums">
                  {row.avgCostPerShare != null
                    ? money(row.avgCostPerShare)
                    : "—"}
                </p>
              </div>
              <div>
                <p className="captain-type-label text-muted-foreground">
                  {copy.closed.mobile.sellPerShare}
                </p>
                <p className="mt-1 font-mono text-sm tabular-nums">
                  {row.avgSellPricePerShare != null
                    ? money(row.avgSellPricePerShare)
                    : "—"}
                </p>
              </div>
              <div>
                <p className="captain-type-label text-muted-foreground">
                  {copy.closed.mobile.pnl}
                </p>
                <p
                  className={cn(
                    "mt-1 font-mono text-sm font-semibold tabular-nums",
                    fleetPnlClass(row.netPnlEur),
                  )}
                >
                  {signed(row.netPnlEur)}
                </p>
              </div>
            </div>

            <section className="space-y-3">
              <p className="captain-type-label text-[var(--captain-gold-dim)]">
                {copy.closed.chart.pathTitle}
              </p>
              <div className="captain-preview-card captain-preview-card--calm captain-position-chart overflow-hidden p-4 md:p-6">
                {loading ? (
                  <Skeleton className="h-full min-h-[17.5rem] md:min-h-[20rem]" />
                ) : error ? (
                  <p className="flex min-h-[17.5rem] items-center justify-center text-center captain-type-meta text-muted-foreground md:min-h-[20rem]">
                    {copy.closed.chart.loadError}
                  </p>
                ) : !overlay || overlay.points.length === 0 ? (
                  <p className="flex min-h-[17.5rem] items-center justify-center text-center captain-type-meta text-muted-foreground md:min-h-[20rem]">
                    {copy.closed.chart.noPath}
                  </p>
                ) : (
                  <FleetPositionPriceChart
                    points={overlay.points}
                    yDomain={overlay.yDomain}
                    avgCostLine={overlay.avgCostLine}
                    avgCostLabel={fleetCopy.sheet.labels.avgCost}
                    sma200Label={fleetCopy.sheet.chartSma200}
                    showWalkingAvgCost={overlay.hasWalkingAvgCost}
                    showSma200={overlay.hasSma200}
                    splitDates={overlay.splitDates}
                    compactDateTicks={overlay.points.length > 120}
                    activeDate={null}
                    formatLocale={formatLocale}
                    quoteCurrency={quoteCurrency}
                    closeLabel={
                      series?.usedFillPath
                        ? copy.closed.chart.fillClose
                        : fleetCopy.sheet.chartClose
                    }
                    eventLine={(event: PositionChartOverlayEvent) => {
                      const typeLabel = logbookCopy.typeFilterLabel(
                        event.transactionType,
                      );
                      const quantity = formatQty(event.quantity);
                      if (event.price != null) {
                        return fleetCopy.sheet.chartEventLine(
                          typeLabel,
                          quantity,
                          formatPrice(event.price, formatLocale, quoteCurrency),
                        );
                      }
                      return fleetCopy.sheet.chartEventLineNoPrice(
                        typeLabel,
                        quantity,
                      );
                    }}
                    markAria={(event, date) =>
                      fleetCopy.sheet.chartMarkAria(
                        logbookCopy.typeFilterLabel(event.transactionType),
                        formatDate(date, formatLocale),
                      )
                    }
                    onHoverDate={() => undefined}
                    onPinDate={() => undefined}
                    chartConfig={chartConfig}
                  />
                )}
              </div>
              {extendingHistory ? (
                <p
                  className="captain-type-chrome text-muted-foreground"
                  aria-live="polite"
                >
                  {fleetCopy.sheet.chartExtending}
                </p>
              ) : series?.usedFillPath ? (
                <p className="captain-type-chrome text-muted-foreground">
                  {copy.closed.chart.fillHint}
                </p>
              ) : (
                <>
                  {tapeFromDate ? (
                    <p className="captain-type-chrome text-muted-foreground">
                      <FormattedNumericText
                        text={fleetCopy.sheet.chartTapeFrom(
                          formatDate(tapeFromDate, formatLocale),
                        )}
                      />
                    </p>
                  ) : null}
                  {canExtend ? (
                    <button
                      type="button"
                      className="captain-type-chrome text-left text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                      onClick={handleExtendHistory}
                    >
                      {fleetCopy.sheet.chartExtendAction}
                    </button>
                  ) : null}
                </>
              )}
            </section>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
