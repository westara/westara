"use client";

import { ChevronRight } from "lucide-react";
import { FleetCfdMark } from "@/components/captain/fleet/fleet-cfd-mark";
import { FleetFeedTarget } from "@/components/captain/fleet/fleet-feed-target";
import { FleetMoveWhisper } from "@/components/captain/fleet/fleet-move-whisper";
import { FleetNameLink } from "@/components/captain/fleet/fleet-name-link";
import { FleetPreciousMetalMark } from "@/components/captain/fleet/fleet-precious-metal-mark";
import { FleetSymbolLink } from "@/components/captain/fleet/fleet-symbol-link";
import { FleetAccountConsolidationHint } from "@/components/captain/fleet-account-consolidation-hint";
import { HoldingLogo } from "@/components/captain/holdings/holding-logo";
import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import { MomentumBadge } from "@/components/captain/momentum-badge";
import { SparklineCell } from "@/components/captain/sparkline-cell";
import { Badge } from "@/components/ui/badge";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import {
  fleetMobileDayChangeUnavailable,
  fleetNicknameNameWhisper,
  fleetRowDayMove,
  fleetRowSincePurchaseMove,
} from "@/lib/captain/fleet/fleet-focus-shared";
import {
  FLEET_ROW_DATA_ATTR,
  fleetPositionKey,
} from "@/lib/captain/fleet/fleet-reconcile-shared";
import {
  type FleetRow,
  fleetPnlClass,
  fleetQuoteAttention,
} from "@/lib/captain/fleet/fleet-shared";
import {
  FLEET_EMPTY_CALM_CLASS,
  FLEET_ROW_HIGHLIGHTED_CLASS,
} from "@/lib/captain/fleet/fleet-ui-shared";
import {
  fleetFeedTargetLabel,
  type PriceFeedStatus,
} from "@/lib/captain/pricing/instrument-shared";
import { cn } from "@/lib/utils";

type FleetMobileCardsProps = {
  rows: FleetRow[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  activeHighlight?: string | null;
  onSelect: (row: FleetRow) => void;
  onEditPosition?: (row: FleetRow) => void;
  onConfigureFeed?: (row: FleetRow) => void;
};

function FeedFixButton({
  status,
  onFix,
  label,
}: {
  status: PriceFeedStatus;
  onFix: () => void;
  label: string;
}) {
  const className =
    status === "unresolved"
      ? "captain-touch inline-flex min-h-11 items-center rounded-md border border-amber-500/40 px-3 text-sm font-medium text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
      : "captain-touch inline-flex min-h-11 items-center rounded-md border border-border/80 px-3 text-sm font-medium text-muted-foreground hover:bg-muted/40";

  return (
    <button type="button" className={className} onClick={onFix}>
      {label}
    </button>
  );
}

export function FleetMobileCards({
  rows,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  activeHighlight,
  onSelect,
  onEditPosition,
  onConfigureFeed,
}: FleetMobileCardsProps) {
  const fleetCopy = useFleetCopy();
  const { formatLocale } = useFormatBaseMoney();

  if (rows.length === 0) {
    return (
      <p className={cn(FLEET_EMPTY_CALM_CLASS, "py-10 md:hidden")}>
        {fleetCopy.mobileCards.noMatchFilters}
      </p>
    );
  }

  const hideDayChange = fleetMobileDayChangeUnavailable(rows);

  return (
    <>
      {hideDayChange ? (
        <p className="captain-type-meta mb-2 text-muted-foreground md:hidden">
          {fleetCopy.mobileCards.dayUnavailableNote}
        </p>
      ) : null}
      <ul
        className="fleet-stagger fleet-mobile-tile-list md:hidden"
        aria-label={fleetCopy.mobileCards.ariaLabel}
      >
        {rows.map((row) => {
          const isHighlighted =
            activeHighlight != null &&
            row.symbol.toUpperCase() === activeHighlight;
          const needsFeedFix =
            row.priceFeedStatus === "unresolved" ||
            row.priceFeedStatus === "stale";
          const quoteAttention = fleetQuoteAttention(
            row.priceFeedStatus,
            row.priceUnavailable,
          );
          const feedTarget = fleetFeedTargetLabel(row);
          const hasListing = Boolean(feedTarget);
          const nameWhisper = fleetNicknameNameWhisper(row);
          const sincePurchase = fleetRowSincePurchaseMove(row);
          const dayMove = fleetRowDayMove(row);

          return (
            <li key={`${row.accountId}-${row.symbol}`}>
              <div
                className={cn(
                  "fleet-mobile-row relative",
                  isHighlighted && "fleet-mobile-card--highlighted",
                )}
              >
                {/* Stretched select — one tab stop; feed controls re-enable events */}
                <button
                  type="button"
                  {...{
                    [FLEET_ROW_DATA_ATTR]: fleetPositionKey(
                      row.accountId,
                      row.symbol,
                    ),
                  }}
                  onClick={() => onSelect(row)}
                  className={cn(
                    "captain-touch absolute inset-0 z-0",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/30",
                    isHighlighted && FLEET_ROW_HIGHLIGHTED_CLASS,
                  )}
                  aria-label={fleetCopy.table.viewPositionAria(row.symbol)}
                />

                <div className="relative z-10 min-w-0 px-3 py-3.5 pointer-events-none">
                  <div className="flex min-w-0 items-start gap-2">
                    <HoldingLogo
                      holding={row}
                      className="pointer-events-none"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex min-w-0 items-baseline gap-1.5">
                        <div className="pointer-events-auto shrink-0">
                          <FleetSymbolLink
                            row={row}
                            onConfigureFeed={onConfigureFeed}
                            className="text-base font-semibold leading-none"
                          />
                        </div>
                        {nameWhisper ? (
                          <span className="pointer-events-auto min-w-0">
                            <FleetNameLink
                              row={row}
                              onEditPosition={onEditPosition}
                              tone="beside"
                              label={nameWhisper}
                              className="text-base leading-none"
                            />
                          </span>
                        ) : null}
                        <FleetCfdMark
                          symbol={row.symbol}
                          label={fleetCopy.btcTable.cfdMark}
                          className="self-center"
                        />
                        {quoteAttention ? (
                          <span className="captain-type-meta shrink-0 font-medium text-amber-700 dark:text-amber-400">
                            {quoteAttention === "missing"
                              ? fleetCopy.priceMark.missingQuote
                              : fleetCopy.priceMark.staleQuote}
                          </span>
                        ) : null}
                      </div>
                      <FleetPreciousMetalMark row={row} />
                      {row.accountName?.trim() || hasListing ? (
                        <p className="captain-type-meta flex min-w-0 items-center gap-1.5 leading-none text-muted-foreground">
                          {row.accountName?.trim() ? (
                            <span className="min-w-0 truncate">
                              {row.accountName.trim()}
                            </span>
                          ) : null}
                          {row.consolidation ? (
                            <FleetAccountConsolidationHint
                              consolidation={row.consolidation}
                              className="pointer-events-auto shrink-0"
                            />
                          ) : null}
                          {hasListing ? (
                            <span className="pointer-events-auto min-w-0 max-w-[8rem]">
                              <FleetFeedTarget
                                row={row}
                                onConfigureFeed={onConfigureFeed}
                                className="max-w-full leading-none text-muted-foreground"
                              />
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                    </div>
                    {row.reconcile &&
                    fleetCopy.reconcileBadgeLabel(row.reconcile) ? (
                      <Badge
                        variant="outline"
                        className="h-6 shrink-0 border-[var(--captain-crimson)]/35 px-2 text-xs font-medium leading-none text-[var(--captain-crimson)]"
                      >
                        {fleetCopy.reconcileBadgeLabel(row.reconcile)}
                      </Badge>
                    ) : null}
                    <MomentumBadge
                      momentum={row.momentum}
                      density="compact"
                      className="mt-0.5 shrink-0 leading-none"
                    />
                    <ChevronRight
                      className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  </div>
                  {(row.sparklineCloses?.length ?? 0) > 1 ? (
                    <SparklineCell
                      values={row.sparklineCloses}
                      size="card"
                      className="mt-2.5"
                    />
                  ) : null}

                  <div
                    className={cn(
                      "mt-3 grid min-w-0 items-start gap-x-3",
                      hideDayChange ? "grid-cols-1" : "grid-cols-2",
                    )}
                  >
                    <div className="flex min-w-0 flex-col items-start space-y-1">
                      <p className="captain-type-label min-w-0 text-muted-foreground">
                        {fleetCopy.mobileCards.value}
                      </p>
                      <MarketValueFxCell
                        marketValue={row.marketValue}
                        marketValueNative={row.marketValueNative}
                        currency={row.currency}
                        fxRate={row.fxRate}
                        baseCurrency={baseCurrency}
                        fxAsOf={fxAsOf}
                        fxStale={fxStale}
                        className="text-base leading-none"
                      />
                      <FleetMoveWhisper
                        amount={sincePurchase.amount}
                        pct={sincePurchase.pct}
                        currency={baseCurrency}
                        className="max-w-full min-w-0 whitespace-normal"
                      />
                    </div>
                    {hideDayChange ? null : (
                      <div className="flex min-w-0 flex-col items-end space-y-1 text-right">
                        <p className="captain-type-label min-w-0 text-muted-foreground">
                          {fleetCopy.mobileCards.day}
                        </p>
                        <p
                          className={cn(
                            "min-w-0 font-mono text-base font-semibold leading-none tabular-nums",
                            dayMove.amount != null
                              ? fleetPnlClass(dayMove.amount)
                              : "text-foreground",
                          )}
                        >
                          {dayMove.amount != null ? (
                            <FormattedAmount
                              text={formatSignedMoney(
                                dayMove.amount,
                                baseCurrency,
                                formatLocale,
                              )}
                            />
                          ) : (
                            "—"
                          )}
                        </p>
                        {dayMove.pct != null ? (
                          <p
                            className={cn(
                              "min-w-0 truncate font-mono text-sm font-medium tabular-nums leading-none",
                              fleetPnlClass(dayMove.pct),
                            )}
                          >
                            <FormattedAmount
                              text={formatSignedPct(dayMove.pct, formatLocale)}
                            />
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>

                {needsFeedFix && onConfigureFeed ? (
                  <div className="relative z-10 flex justify-end px-3 pb-3 pointer-events-none">
                    <div className="pointer-events-auto">
                      <FeedFixButton
                        status={row.priceFeedStatus}
                        label={fleetCopy.mobileCards.feedFix(
                          fleetCopy.priceFeedStatusLabel(row.priceFeedStatus, {
                            priceUnavailable: row.priceUnavailable,
                          }),
                        )}
                        onFix={() => onConfigureFeed(row)}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
