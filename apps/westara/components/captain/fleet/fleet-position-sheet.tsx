"use client";

import { ArrowRight, NotebookText, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";

import { AccountsHubActionButton } from "@/components/captain/accounts/accounts-hub-action-button";
import { SheetDetailSkeleton } from "@/components/captain/captain-loading-skeletons";
import { FleetCashPositionScrollContent } from "@/components/captain/fleet/fleet-cash-position-detail";
import { FleetCfdMark } from "@/components/captain/fleet/fleet-cfd-mark";
import {
  FleetPositionDetailsSection,
  FleetPositionListingCard,
} from "@/components/captain/fleet/fleet-position-details-section";
import { fleetPositionSnapshotCard } from "@/components/captain/fleet/fleet-position-preview-card";
import {
  FleetPositionMobileSummaryStrip,
  FleetPositionPreviewRail,
} from "@/components/captain/fleet/fleet-position-preview-rail";
import { positionIdentitySegments } from "@/components/captain/fleet/fleet-position-sheet-header";
import { FleetPositionSheetSections } from "@/components/captain/fleet/fleet-position-sheet-sections";
import {
  type FleetPositionSheetProps,
  HEADER_ICON_BTN,
  latestIndicatorPoint,
  resolvePositionMomentum,
} from "@/components/captain/fleet/fleet-position-sheet-shared";
import { FleetPositionTradingViewSignals } from "@/components/captain/fleet/fleet-position-tradingview-signals";
import { HoldingLogoCredit } from "@/components/captain/holdings/holding-logo";
import type { ChartConfig } from "@/components/ui/chart";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { useIsMobile } from "@/hooks/use-mobile";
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
  currentHoldingOpen,
  firstChartEventDate,
  overlayEventIdsOnDate,
  POSITION_CHART_RANGE_90D,
  POSITION_CHART_RANGE_HOLDING,
  POSITION_CHART_SMA_PERIOD,
  type PositionChartOverlayEvent,
  type PositionChartRange,
  shouldExtendPositionHistory,
  slicePriceHistoryForRange,
  tapeStartsAfterFirstEvent,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import type { PositionSheetData } from "@/lib/captain/fleet/fleet-position-shared";
import { buildFleetTableMetricFallbackChips } from "@/lib/captain/fleet/fleet-position-sheet-fields-shared";
import {
  fleetCashPositionTitle,
  fleetInstrumentIdentifierLine,
  fleetPositionHeaderMeta,
  fleetPositionTitle,
  isFleetCashRow,
} from "@/lib/captain/fleet/fleet-shared";
import {
  holdingLogoIsRemote,
  resolveHoldingLogo,
} from "@/lib/captain/holdings/holding-logo-shared";
import { periodReturnFromPriceHistory } from "@/lib/captain/pricing/price-lookup-shared";

export type { PositionSheetData };

export function FleetPositionSheet({
  row,
  data,
  open,
  loading = false,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  onOpenChange,
  onConfigureFeed,
  onHoldingUpdated,
  focusName = false,
  focusNameNonce = 0,
  onRebuildFromLogbook,
  onExtendHistory,
  extendingHistory = false,
  rebuilding = false,
}: FleetPositionSheetProps) {
  const fleetCopy = useFleetCopy();
  const logbookCopy = useLogbookCopy();
  const { money, signed, formatLocale } = useFormatBaseMoney();
  const isMobile = useIsMobile();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const openDeleteRef = useRef<(() => void) | null>(null);
  const registerDelete = useCallback((open: () => void) => {
    openDeleteRef.current = open;
  }, []);

  const priceChartConfig = {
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
    ? `/log?${new URLSearchParams({
        accounts: row.accountId,
        query: row.symbol,
      }).toString()}`
    : "/log";

  const reconcileHint =
    row && data?.logbookNetQuantity != null
      ? fleetCopy.reconcileQuantityHint({
          fleetQuantity: row.quantity,
          logbookNetQuantity: data.logbookNetQuantity,
          hasLogbookEvents: (data.logbookEventCount ?? 0) > 0,
        })
      : null;

  const fullHistory = data?.priceHistory;
  const chartEvents = data?.chartEvents ?? data?.transactions;
  const holdingOpen = currentHoldingOpen(chartEvents ?? []);
  const firstEventDate =
    holdingOpen?.date ?? firstChartEventDate(chartEvents ?? []);
  const holdingRangeLabel =
    holdingOpen != null && holdingOpen.startType !== "buy"
      ? fleetCopy.sheet.chartRangeOpened
      : fleetCopy.sheet.chartRangeHolding;
  const hasChart = (fullHistory?.length ?? 0) > 0;
  const latestIndicator = latestIndicatorPoint(data?.indicatorSeries);
  const momentum = row
    ? resolvePositionMomentum(row.momentum, latestIndicator)
    : null;
  const positionHighlightKey = `${row?.accountId ?? ""}:${row?.symbol ?? ""}`;
  const [hoveredChartDate, setHoveredChartDate] = useState<string | null>(null);
  const [pinnedChartDate, setPinnedChartDate] = useState<string | null>(null);
  const [chartRange, setChartRange] = useState<PositionChartRange>(
    POSITION_CHART_RANGE_90D,
  );
  const [highlightPositionKey, setHighlightPositionKey] =
    useState(positionHighlightKey);
  if (highlightPositionKey !== positionHighlightKey) {
    setHighlightPositionKey(positionHighlightKey);
    setHoveredChartDate(null);
    setPinnedChartDate(null);
    setChartRange(POSITION_CHART_RANGE_90D);
  }

  const visibleHistory = useMemo(
    () =>
      slicePriceHistoryForRange(fullHistory ?? [], chartRange, firstEventDate),
    [fullHistory, chartRange, firstEventDate],
  );
  const priceChange = periodReturnFromPriceHistory(visibleHistory);
  const showHoldingSma =
    chartRange === POSITION_CHART_RANGE_HOLDING &&
    (fullHistory?.length ?? 0) >= POSITION_CHART_SMA_PERIOD;

  const overlay = useMemo(
    () =>
      buildPositionChartOverlay({
        priceHistory: visibleHistory,
        transactions: chartEvents ?? [],
        avgCost: row?.avgCost ?? null,
        smaLookbackHistory: showHoldingSma ? fullHistory : undefined,
        smaPeriod: showHoldingSma ? POSITION_CHART_SMA_PERIOD : null,
      }),
    [visibleHistory, chartEvents, row?.avgCost, showHoldingSma, fullHistory],
  );
  const tapeFromDate =
    chartRange === POSITION_CHART_RANGE_HOLDING &&
    tapeStartsAfterFirstEvent(visibleHistory, firstEventDate)
      ? visibleHistory[0]?.date
      : null;
  const needsHistoryExtend = shouldExtendPositionHistory({
    storedDays: fullHistory?.length ?? 0,
    tapeStartsAfterFirstEvent: tapeStartsAfterFirstEvent(
      fullHistory ?? [],
      firstEventDate,
    ),
  });
  const activeChartDate = hoveredChartDate ?? pinnedChartDate;
  const activeOverlayIds = useMemo(() => {
    if (!activeChartDate) return new Set<string>();
    const point = overlay.points.find((item) => item.date === activeChartDate);
    return new Set(overlayEventIdsOnDate(point));
  }, [activeChartDate, overlay.points]);

  const formatOverlayEventLine = useCallback(
    (event: PositionChartOverlayEvent) => {
      const typeLabel = logbookCopy.typeFilterLabel(event.transactionType);
      const quantity = formatQty(event.quantity, formatLocale);
      if (event.price != null) {
        return fleetCopy.sheet.chartEventLine(
          typeLabel,
          quantity,
          formatPrice(event.price, formatLocale, row?.currency),
        );
      }
      return fleetCopy.sheet.chartEventLineNoPrice(typeLabel, quantity);
    },
    [fleetCopy.sheet, formatLocale, logbookCopy, row],
  );

  const formatOverlayMarkAria = useCallback(
    (event: PositionChartOverlayEvent, date: string) =>
      fleetCopy.sheet.chartMarkAria(
        logbookCopy.typeFilterLabel(event.transactionType),
        formatDate(date, formatLocale),
      ),
    [fleetCopy.sheet, formatLocale, logbookCopy],
  );

  const handlePinChartDate = useCallback(
    (date: string) => {
      setPinnedChartDate((current) => (current === date ? null : date));
      const point = overlay.points.find((item) => item.date === date);
      const firstId = overlayEventIdsOnDate(point)[0];
      if (!firstId || typeof document === "undefined") return;
      const node = document.getElementById(`position-event-${firstId}`);
      if (!node) return;
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      node.scrollIntoView({
        block: "nearest",
        behavior: reduceMotion ? "auto" : "smooth",
      });
    },
    [overlay.points],
  );

  const snapshotCard = useMemo(() => {
    if (!row) return null;
    return fleetPositionSnapshotCard({
      row,
      baseCurrency,
      fxAsOf,
      fxStale,
      fleetCopy,
      formatLocale,
      signed,
    });
  }, [row, baseCurrency, fxAsOf, fxStale, fleetCopy, formatLocale, signed]);

  const tableMetricChips = useMemo(() => {
    if (!row || isFleetCashRow(row)) return [];
    return buildFleetTableMetricFallbackChips({
      ev: row.ev,
      ebitda: row.ebitda,
      evLabel: fleetCopy.sheet.labels.ev,
      ebitdaLabel: fleetCopy.sheet.labels.ebitda,
      formatLocale,
    });
  }, [
    row,
    fleetCopy.sheet.labels.ev,
    fleetCopy.sheet.labels.ebitda,
    formatLocale,
  ]);

  if (!row) return null;

  const isCash = isFleetCashRow(row);
  const sheetEyebrow = isCash
    ? fleetCopy.sheet.cash.eyebrow
    : fleetCopy.sheet.eyebrow;
  const sheetTitle = isCash
    ? fleetCashPositionTitle(row)
    : fleetPositionTitle(row);
  const sheetMeta = isCash
    ? `${row.accountName}${row.ownerLabel ? ` · ${row.ownerLabel}` : ""}`
    : fleetPositionHeaderMeta(row);
  const instrumentIds = !isCash ? fleetInstrumentIdentifierLine(row) : null;

  const logbookLabel = isCash
    ? fleetCopy.sheet.cash.recordMovement
    : fleetCopy.sheet.openLogbook;

  const positionActions = (
    <section className="space-y-2.5" aria-label={fleetCopy.sheet.actionsAria}>
      <p className="bridge-section-label">{fleetCopy.sheet.actionsAria}</p>
      <div className="grid gap-2">
        <AccountsHubActionButton
          actionVariant="secondary"
          leading={<NotebookText />}
          trailing={<ArrowRight />}
          render={
            <Link href={logbookHref} onClick={() => onOpenChange(false)} />
          }
        >
          {logbookLabel}
        </AccountsHubActionButton>
      </div>
    </section>
  );
  const listingCard = isCash ? null : (
    <FleetPositionListingCard holding={row} onConfigureFeed={onConfigureFeed} />
  );
  const logoCredit = (
    <HoldingLogoCredit show={holdingLogoIsRemote(resolveHoldingLogo(row))} />
  );
  const railFollow = (
    <div className="mt-12 flex flex-col gap-8">
      {positionActions}
      <div className="flex flex-col gap-3">
        {listingCard}
        {logoCredit}
      </div>
    </div>
  );
  const deleteAction = (
    <AccountsHubActionButton
      type="button"
      actionVariant="destructive"
      leading={<Trash2 />}
      onClick={() => openDeleteRef.current?.()}
    >
      {fleetCopy.formSheet.deletePosition}
    </AccountsHubActionButton>
  );

  const cashDetailProps = {
    row,
    data,
    loading,
    baseCurrency,
    fxAsOf,
    fxStale,
    fleetCopy,
    onClose: () => onOpenChange(false),
    reconcileHint,
    onRebuildFromLogbook,
    rebuilding,
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      disablePointerDismissal={deleteDialogOpen}
    >
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        dismiss="drag"
        showCloseButton={false}
        className="captain-sheet captain-trade-sheet captain-position-sheet captain-fleet-position-sheet flex w-full flex-col overflow-hidden border-l border-[var(--captain-gold)]/15 bg-card p-0"
        overlayClassName="captain-fleet-position-sheet-overlay"
        aria-busy={loading}
      >
        <header className="captain-fleet-position-sheet-header sticky top-0 z-10 shrink-0 border-b border-border/30 bg-card/90 py-3 md:py-4 md:backdrop-blur-md">
          <div className="captain-trade-chrome captain-trade-chrome--single">
            <div className="captain-trade-chrome-main flex items-start justify-between gap-3 sm:gap-4">
              <div className="captain-fleet-position-sheet-heading min-w-0 flex-1 space-y-0.5">
                <p className="font-[family-name:var(--font-captain-display)] text-xs font-semibold uppercase tracking-[0.18em] text-[var(--captain-gold-dim)] sm:tracking-[0.22em]">
                  {sheetEyebrow}
                </p>
                <SheetTitle className="flex min-w-0 items-center gap-1.5 font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
                  <span className="truncate">
                    {sheetTitle}
                    {!isCash && row.ownerLabel ? ` · ${row.ownerLabel}` : ""}
                  </span>
                  <FleetCfdMark
                    symbol={row.symbol}
                    label={fleetCopy.btcTable.cfdMark}
                  />
                </SheetTitle>
                <SheetDescription className="captain-position-identity captain-type-meta min-w-0">
                  {positionIdentitySegments(
                    [sheetMeta, instrumentIds].filter(Boolean).join(" · "),
                  )}
                </SheetDescription>
              </div>
              <nav
                className="captain-fleet-position-sheet-actions flex shrink-0 items-center gap-3 md:gap-1.5"
                aria-label={fleetCopy.sheet.closeAria}
              >
                <SheetClose
                  render={<button type="button" className={HEADER_ICON_BTN} />}
                >
                  <X className="size-5 md:size-4" aria-hidden />
                  <span className="sr-only">{fleetCopy.sheet.closeAria}</span>
                </SheetClose>
              </nav>
            </div>
          </div>
        </header>

        <div className="captain-trade-body">
          <div className="captain-trade-form-scroll min-h-0 overflow-y-auto px-6 pt-5 pb-6 md:px-7 md:py-8">
            {isCash ? (
              <FleetCashPositionScrollContent {...cashDetailProps} />
            ) : loading && !data ? (
              <SheetDetailSkeleton />
            ) : (
              <FleetPositionSheetSections
                row={row}
                data={data}
                loading={loading}
                rebuilding={rebuilding}
                onRebuildFromLogbook={onRebuildFromLogbook}
                reconcileHint={reconcileHint}
                isMobile={isMobile}
                snapshotCard={snapshotCard}
                railFollow={railFollow}
                fleetCopy={fleetCopy}
                logbookCopy={logbookCopy}
                money={money}
                signed={signed}
                formatLocale={formatLocale}
                baseCurrency={baseCurrency}
                tableMetricChips={tableMetricChips}
                priceChange={priceChange}
                hasChart={hasChart}
                chartRange={chartRange}
                setChartRange={setChartRange}
                holdingRangeLabel={holdingRangeLabel}
                firstEventDate={firstEventDate}
                needsHistoryExtend={needsHistoryExtend}
                onExtendHistory={onExtendHistory}
                overlay={overlay}
                visibleHistory={visibleHistory}
                activeChartDate={activeChartDate}
                formatOverlayEventLine={formatOverlayEventLine}
                formatOverlayMarkAria={formatOverlayMarkAria}
                setHoveredChartDate={setHoveredChartDate}
                handlePinChartDate={handlePinChartDate}
                priceChartConfig={priceChartConfig}
                extendingHistory={extendingHistory}
                tapeFromDate={tapeFromDate}
                momentum={momentum}
                activeOverlayIds={activeOverlayIds}
                onOpenChange={onOpenChange}
              />
            )}
            {isCash ? null : (
              <FleetPositionTradingViewSignals
                holdingId={row.id}
                active={open}
              />
            )}
            <FleetPositionDetailsSection
              key={row.id}
              holding={row}
              focusName={focusName}
              focusNameNonce={focusNameNonce}
              onUpdated={onHoldingUpdated}
              onDeleted={() => onOpenChange(false)}
              onDeleteDialogOpenChange={setDeleteDialogOpen}
              onDeleteReady={registerDelete}
            />
            {isCash || !snapshotCard ? (
              <div className="md:hidden">{railFollow}</div>
            ) : null}
            <div className="mt-10">{deleteAction}</div>
          </div>

          {!isMobile ? (
            <FleetPositionPreviewRail
              isCash={isCash}
              row={row}
              baseCurrency={baseCurrency}
              fxAsOf={fxAsOf}
              fxStale={fxStale}
              fleetCopy={fleetCopy}
              snapshotCard={snapshotCard}
              railFollow={railFollow}
            />
          ) : null}
        </div>

        {isMobile ? (
          <FleetPositionMobileSummaryStrip
            isCash={isCash}
            row={row}
            baseCurrency={baseCurrency}
            fxAsOf={fxAsOf}
            fxStale={fxStale}
            fleetCopy={fleetCopy}
            formatLocale={formatLocale}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
