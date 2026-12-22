"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { FleetFundamentalsStrip } from "@/components/captain/fleet/fleet-fundamentals-strip";
import { FleetPositionPriceChart } from "@/components/captain/fleet/fleet-position-price-chart";
import { FleetPositionChartHead } from "@/components/captain/fleet/fleet-position-sheet-header";
import {
  BTN_OUTLINE,
  type FleetPositionReconcileHint,
  type FleetPositionSheetBaseMoney,
  type FleetPositionSheetFleetCopy,
  type FleetPositionSheetLogbookCopy,
} from "@/components/captain/fleet/fleet-position-sheet-shared";
import { FleetAccountConsolidationHint } from "@/components/captain/fleet-account-consolidation-hint";
import { FleetLastPriceMarkDetail } from "@/components/captain/fleet-last-price-cell";
import { LogbookActivityTypeBadge } from "@/components/captain/logbook/logbook-table-ui";
import { PositionMomentumSection } from "@/components/captain/position-momentum-section";
import type { ChartConfig } from "@/components/ui/chart";
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatDate,
  formatMoney,
  formatPrice,
  formatQty,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import {
  chartDateForEventId,
  POSITION_CHART_RANGE_HOLDING,
  POSITION_SHEET_RECENT_EVENT_LIMIT,
  type PositionChartOverlay,
  type PositionChartOverlayEvent,
  type PositionChartRange,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import type { PositionSheetData } from "@/lib/captain/fleet/fleet-position-shared";
import type { FleetTableMetricChip } from "@/lib/captain/fleet/fleet-position-sheet-fields-shared";
import type { FleetMomentum, FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { logbookRowIsBtcWatchReconcile } from "@/lib/captain/reports/logbook-shared";
import { buildLogbookTransactionHref } from "@/lib/captain/reports/logbook-table-shared";
import { cn } from "@/lib/utils";

export function FleetPositionSheetSections({
  row,
  data,
  loading,
  rebuilding,
  onRebuildFromLogbook,
  reconcileHint,
  isMobile,
  snapshotCard,
  railFollow,
  fleetCopy,
  logbookCopy,
  money,
  signed,
  formatLocale,
  baseCurrency,
  tableMetricChips,
  priceChange,
  hasChart,
  chartRange,
  setChartRange,
  holdingRangeLabel,
  firstEventDate,
  needsHistoryExtend,
  onExtendHistory,
  overlay,
  visibleHistory,
  activeChartDate,
  formatOverlayEventLine,
  formatOverlayMarkAria,
  setHoveredChartDate,
  handlePinChartDate,
  priceChartConfig,
  extendingHistory,
  tapeFromDate,
  momentum,
  activeOverlayIds,
  onOpenChange,
}: {
  row: FleetRow;
  data: PositionSheetData | null;
  loading: boolean;
  rebuilding: boolean;
  onRebuildFromLogbook?: () => void | Promise<void>;
  reconcileHint: FleetPositionReconcileHint | null;
  isMobile: boolean;
  snapshotCard: ReactNode;
  railFollow: ReactNode;
  fleetCopy: FleetPositionSheetFleetCopy;
  logbookCopy: FleetPositionSheetLogbookCopy;
  money: FleetPositionSheetBaseMoney["money"];
  signed: FleetPositionSheetBaseMoney["signed"];
  formatLocale: FleetPositionSheetBaseMoney["formatLocale"];
  baseCurrency: string;
  tableMetricChips: FleetTableMetricChip[];
  priceChange: number | null;
  hasChart: boolean;
  chartRange: PositionChartRange;
  setChartRange: (range: PositionChartRange) => void;
  holdingRangeLabel: string;
  firstEventDate: string | null;
  needsHistoryExtend: boolean;
  onExtendHistory?: () => void | Promise<void>;
  overlay: PositionChartOverlay;
  visibleHistory: PositionSheetData["priceHistory"];
  activeChartDate: string | null;
  formatOverlayEventLine: (event: PositionChartOverlayEvent) => string;
  formatOverlayMarkAria: (
    event: PositionChartOverlayEvent,
    date: string,
  ) => string;
  setHoveredChartDate: (date: string | null) => void;
  handlePinChartDate: (date: string) => void;
  priceChartConfig: ChartConfig;
  extendingHistory: boolean;
  tapeFromDate: string | null | undefined;
  momentum: FleetMomentum | null;
  activeOverlayIds: Set<string>;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <div className="space-y-12">
      {row.consolidation || reconcileHint ? (
        <section className="space-y-3">
          {row.consolidation ? (
            <div className="px-1">
              <FleetAccountConsolidationHint
                consolidation={row.consolidation}
              />
            </div>
          ) : null}

          {reconcileHint ? (
            <div
              className={cn(
                "captain-type-meta rounded-[calc(var(--radius)*1.05)] px-4 py-3 leading-relaxed",
                reconcileHint.tone === "warn"
                  ? "border border-amber-500/25 bg-amber-500/6 text-amber-900 dark:text-amber-100"
                  : "border border-border/40 bg-[var(--foreground-3)] text-muted-foreground",
              )}
            >
              <p>{reconcileHint.message}</p>
              {reconcileHint.tone === "warn" ? (
                <button
                  type="button"
                  className={cn(
                    BTN_OUTLINE,
                    "captain-touch mt-3 inline-flex h-11 min-h-11 items-center gap-1.5 border-amber-500/35 px-3 sm:h-10 sm:min-h-10",
                  )}
                  disabled={loading || rebuilding || !onRebuildFromLogbook}
                  onClick={() => void onRebuildFromLogbook?.()}
                >
                  {rebuilding ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      {fleetCopy.sheet.rebuilding}
                    </>
                  ) : (
                    fleetCopy.sheet.rebuildFromLogbook
                  )}
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Mobile: full snapshot lives in scroll (desktop uses sticky rail). */}
      {isMobile && snapshotCard ? (
        <div className="md:hidden">
          {snapshotCard}
          {railFollow}
        </div>
      ) : null}

      <FleetFundamentalsStrip
        fundamentals={data?.fundamentals}
        labels={fleetCopy.sheet.fundamentals}
      />

      {/* Absolute EV / EBITDA from the row (Alle Spalten parity); no section chrome. */}
      {tableMetricChips.length > 0 ? (
        <section
          className="captain-preview-card captain-preview-card--calm flex flex-wrap gap-2 p-3.5 md:gap-2.5 md:p-4"
          aria-label={fleetCopy.sheet.tableMetricsTitle}
        >
          {tableMetricChips.map((chip) => (
            <div
              key={chip.id}
              className="flex min-w-[4.75rem] flex-col gap-0.5 rounded-[calc(var(--radius)*0.9)] border border-border/35 bg-background/50 dark:bg-[var(--surface-2)] px-2.5 py-2"
            >
              <span className="captain-type-label text-muted-foreground">
                {chip.label}
              </span>
              <span className="font-mono text-sm tabular-nums tracking-tight text-foreground">
                <FormattedAmount text={chip.value} />
              </span>
            </div>
          ))}
        </section>
      ) : null}

      <section className="space-y-4">
        <FleetPositionChartHead
          fleetCopy={fleetCopy}
          formatLocale={formatLocale}
          priceChange={priceChange}
          hasChart={hasChart}
          chartRange={chartRange}
          setChartRange={setChartRange}
          holdingRangeLabel={holdingRangeLabel}
          firstEventDate={firstEventDate}
          needsHistoryExtend={needsHistoryExtend}
          onExtendHistory={onExtendHistory}
        />
        <div className="captain-preview-card captain-preview-card--calm captain-position-chart overflow-hidden p-4 md:p-6">
          {loading ? (
            <Skeleton className="h-full min-h-[17.5rem] md:min-h-[20rem]" />
          ) : !hasChart ? (
            <div className="flex min-h-[17.5rem] flex-col items-center justify-center gap-2 text-center md:min-h-[20rem]">
              <p className="font-mono text-sm text-foreground/80">
                <FormattedAmount
                  text={formatPrice(row.lastPrice, formatLocale, row.currency)}
                />
              </p>
              <FleetLastPriceMarkDetail
                priceUpdatedAt={row.priceUpdatedAt}
                priceFeedStatus={row.priceFeedStatus}
                assetClass={row.assetClass}
                pricingTicker={row.pricingTicker}
                className="max-w-[16rem] text-center"
              />
              <p className="captain-type-meta max-w-[16rem] leading-relaxed text-muted-foreground">
                {fleetCopy.sheet.noPriceHistory}
              </p>
            </div>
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
              compactDateTicks={
                chartRange === POSITION_CHART_RANGE_HOLDING &&
                visibleHistory.length > 120
              }
              activeDate={activeChartDate}
              formatLocale={formatLocale}
              quoteCurrency={row.currency}
              closeLabel={fleetCopy.sheet.chartClose}
              eventLine={formatOverlayEventLine}
              markAria={formatOverlayMarkAria}
              onHoverDate={setHoveredChartDate}
              onPinDate={handlePinChartDate}
              chartConfig={priceChartConfig}
            />
          )}
          {extendingHistory && chartRange === POSITION_CHART_RANGE_HOLDING ? (
            <p
              className="captain-type-chrome mt-3 text-muted-foreground"
              aria-live="polite"
            >
              {fleetCopy.sheet.chartExtending}
            </p>
          ) : tapeFromDate ? (
            <p className="captain-type-chrome mt-3 text-muted-foreground">
              <FormattedNumericText
                text={fleetCopy.sheet.chartTapeFrom(
                  formatDate(tapeFromDate, formatLocale),
                )}
              />
            </p>
          ) : null}
        </div>
      </section>

      {momentum ? (
        <PositionMomentumSection
          momentum={momentum}
          indicatorSeries={data?.indicatorSeries ?? []}
          loading={loading}
        />
      ) : null}

      {data?.transactions.length ? (
        <section className="space-y-3">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {fleetCopy.sheet.recentLogbookEvents}
          </p>
          <ul className="captain-position-event-list">
            {data.transactions
              .slice(0, POSITION_SHEET_RECENT_EVENT_LIMIT)
              .map((tx) => {
                const unitPrice = Number(tx.price);
                const hasUnitPrice =
                  Number.isFinite(unitPrice) && unitPrice > 0;
                return (
                  <li
                    key={tx.id}
                    id={`position-event-${tx.id}`}
                    className="captain-position-event-row"
                    data-chart-active={
                      activeOverlayIds.has(tx.id) ? "true" : undefined
                    }
                    onMouseEnter={() => {
                      const date = chartDateForEventId(overlay, tx.id);
                      if (date) setHoveredChartDate(date);
                    }}
                    onMouseLeave={() => setHoveredChartDate(null)}
                  >
                    <Link
                      href={buildLogbookTransactionHref({
                        transactionId: tx.id,
                        accountId: row.accountId,
                        symbol: row.symbol,
                        transactionDate: tx.transactionDate,
                      })}
                      className="group block px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/35"
                      onClick={() => onOpenChange(false)}
                      aria-label={fleetCopy.sheet.openLogbookEventAria(
                        logbookRowIsBtcWatchReconcile(tx)
                          ? logbookCopy.balanceAdjustment
                          : tx.transactionType.replace(/_/g, " "),
                        formatDate(tx.transactionDate, formatLocale),
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="captain-type-meta shrink-0 font-mono tabular-nums text-muted-foreground">
                          <FormattedDate
                            text={formatDate(tx.transactionDate, formatLocale)}
                          />
                        </p>
                        <p className="captain-type-meta flex min-w-0 flex-wrap items-baseline justify-end gap-x-1.5 overflow-hidden text-right font-mono tabular-nums text-muted-foreground">
                          <span className="whitespace-nowrap">
                            <FormattedAmount
                              text={formatQty(
                                Number(tx.quantity),
                                formatLocale,
                              )}
                            />
                            {hasUnitPrice ? (
                              <span
                                aria-hidden
                                className="text-muted-foreground/40"
                              >
                                {" ·"}
                              </span>
                            ) : null}
                          </span>
                          {hasUnitPrice ? (
                            <span className="whitespace-nowrap">
                              <FormattedAmount
                                text={formatPrice(
                                  unitPrice,
                                  formatLocale,
                                  row.currency,
                                )}
                              />
                              <span className="text-muted-foreground/70">
                                {fleetCopy.columnHints.perShareSuffix}
                              </span>
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <LogbookActivityTypeBadge
                            row={tx}
                            snapshotLabel={logbookCopy.snapshotHolding}
                            adjustmentLabel={logbookCopy.balanceAdjustment}
                            typeLabel={logbookCopy.typeFilterLabel(
                              tx.transactionType,
                            )}
                            help={logbookCopy.balanceAdjustmentHint}
                            helpAria={logbookCopy.balanceAdjustmentHelpAria}
                            className="text-xs"
                          />
                        </div>
                        <div className="flex shrink-0 items-center gap-3 text-right">
                          <div className="space-y-0.5">
                            <p
                              className={cn(
                                "font-mono text-sm font-semibold tabular-nums tracking-tight",
                                logbookRowIsBtcWatchReconcile(tx)
                                  ? "text-muted-foreground"
                                  : "text-foreground/90",
                              )}
                            >
                              <FormattedAmount
                                text={money(Number(tx.amountEur))}
                              />
                            </p>
                            {tx.realizedPnl != null ? (
                              <p
                                className={cn(
                                  "font-mono text-sm font-semibold tabular-nums",
                                  fleetPnlClass(tx.realizedPnl.netEur),
                                )}
                              >
                                <FormattedAmount
                                  text={signed(tx.realizedPnl.netEur)}
                                />
                                {tx.realizedPnl.netPct != null ? (
                                  <span className="ml-1 font-medium opacity-80">
                                    <FormattedAmount
                                      text={formatSignedPct(
                                        tx.realizedPnl.netPct,
                                        formatLocale,
                                      )}
                                    />
                                  </span>
                                ) : null}
                              </p>
                            ) : null}
                          </div>
                          <span className="flex size-8 items-center justify-center rounded-full border border-border/50 bg-[var(--foreground-3)] transition-[border-color,transform,background-color] duration-200 group-hover:border-[var(--captain-gold)]/30 group-hover:bg-[var(--captain-gold)]/8 motion-reduce:transition-none">
                            <ArrowRight
                              className="size-3.5 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--captain-gold)] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                              aria-hidden
                            />
                          </span>
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
      ) : null}

      {data?.lastDividend ? (
        <section aria-label={fleetCopy.sheet.labels.lastDividend}>
          <Link
            href={buildLogbookTransactionHref({
              transactionId: data.lastDividend.id,
              accountId: row.accountId,
              symbol: row.symbol,
              transactionDate: data.lastDividend.transactionDate,
            })}
            className="captain-preview-card captain-preview-card--calm group flex items-center justify-between gap-4 px-4 py-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35"
            onClick={() => onOpenChange(false)}
          >
            <div className="min-w-0 space-y-0.5">
              <p className="captain-type-label text-muted-foreground">
                {fleetCopy.sheet.labels.lastDividend}
              </p>
              <p className="captain-type-meta text-muted-foreground">
                <FormattedDate
                  text={formatDate(
                    data.lastDividend.transactionDate,
                    formatLocale,
                  )}
                />
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-sm font-medium tabular-nums tracking-tight text-foreground">
              <FormattedAmount
                text={formatMoney(
                  data.lastDividend.amountEur,
                  baseCurrency,
                  true,
                  formatLocale,
                )}
              />
              <ArrowRight
                className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </span>
          </Link>
        </section>
      ) : null}
    </div>
  );
}
