"use client";

import { FleetCfdMark } from "@/components/captain/fleet/fleet-cfd-mark";
import type {
  FleetPositionSheetBaseMoney,
  FleetPositionSheetFleetCopy,
} from "@/components/captain/fleet/fleet-position-sheet-shared";
import { FleetLastPriceMarkDetail } from "@/components/captain/fleet-last-price-cell";
import { HoldingLogo } from "@/components/captain/holdings/holding-logo";
import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { PreviewCard } from "@/components/ui/preview-card";
import { captainCoinTicker } from "@/lib/captain/bridge/treasury-shared";
import {
  formatDateMedium,
  formatMoney,
  formatPctValue,
  formatPrice,
  formatQty,
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { estimateSleeveRowDayChange } from "@/lib/captain/fleet/fleet-day-change-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import {
  fleetPnlClass,
  fleetPositionSnapshotSubtitle,
  resolveFleetAvgCostDisplay,
} from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

export function fleetPositionSnapshotCard({
  row,
  baseCurrency,
  fxAsOf,
  fxStale,
  fleetCopy,
  formatLocale,
  signed,
}: {
  row: FleetRow;
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale: boolean;
  fleetCopy: FleetPositionSheetFleetCopy;
  formatLocale: FleetPositionSheetBaseMoney["formatLocale"];
  signed: FleetPositionSheetBaseMoney["signed"];
}) {
  const avgCostDisplay = resolveFleetAvgCostDisplay({
    avgCost: row.avgCost,
    currency: row.currency,
    baseCurrency,
    costBasis: row.costBasis,
    quantity: row.quantity,
  });
  const dayAmount = estimateSleeveRowDayChange({
    marketValue: row.marketValue,
    dayChangePct: row.dayChangePct,
  });
  return (
    <PreviewCard
      variant="impact"
      title={fleetCopy.sheet.snapshotTitle}
      floating={false}
      className="captain-preview-card--calm min-w-0 p-5"
      hero={
        <div className="flex items-center gap-2.5">
          <HoldingLogo holding={row} />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-mono text-lg font-semibold leading-none tracking-tight">
              {captainCoinTicker(row.symbol)}
              <FleetCfdMark
                symbol={row.symbol}
                label={fleetCopy.btcTable.cfdMark}
              />
            </p>
            <p className="mt-0.5 truncate text-sm leading-tight text-muted-foreground">
              {fleetPositionSnapshotSubtitle(row)}
            </p>
          </div>
        </div>
      }
      rows={[
        {
          label: fleetCopy.sheet.labels.quantity,
          value: (
            <FormattedAmount text={formatQty(row.quantity, formatLocale)} />
          ),
        },
        {
          label: fleetCopy.sheet.labels.avgCost,
          value:
            avgCostDisplay != null ? (
              <span className="inline-flex flex-col items-end gap-0.5 leading-tight">
                <span className="whitespace-nowrap">
                  <FormattedAmount
                    text={formatMoney(
                      avgCostDisplay.primaryValue,
                      avgCostDisplay.primaryCurrency,
                      true,
                      formatLocale,
                    )}
                  />
                </span>
                {avgCostDisplay.secondaryBaseValue != null &&
                avgCostDisplay.secondaryBaseCurrency ? (
                  <span className="captain-type-meta font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                    <FormattedAmount
                      text={formatMoney(
                        avgCostDisplay.secondaryBaseValue,
                        avgCostDisplay.secondaryBaseCurrency,
                        true,
                        formatLocale,
                      )}
                    />
                  </span>
                ) : null}
              </span>
            ) : (
              "—"
            ),
        },
        {
          label: fleetCopy.sheet.labels.lastPrice,
          value: (
            <span className="inline-flex items-baseline justify-end gap-1.5">
              <FleetLastPriceMarkDetail
                priceUpdatedAt={row.priceUpdatedAt}
                priceFeedStatus={row.priceFeedStatus}
                assetClass={row.assetClass}
                pricingTicker={row.pricingTicker}
                layout="hint"
                className="self-center"
              />
              <span className="whitespace-nowrap">
                <FormattedAmount
                  text={formatPrice(row.lastPrice, formatLocale, row.currency)}
                />
              </span>
            </span>
          ),
        },
        {
          label: fleetCopy.sheet.labels.dayChangePct,
          value:
            row.dayChangePct != null ? (
              <span
                className={cn(
                  "inline-flex flex-wrap items-baseline gap-x-1.5 font-mono tabular-nums",
                  fleetPnlClass(row.dayChangePct),
                )}
              >
                <FormattedAmount
                  text={formatSignedPct(row.dayChangePct, formatLocale)}
                />
                {dayAmount != null ? (
                  <span className="captain-type-meta">
                    <FormattedAmount
                      text={formatSignedMoney(
                        dayAmount,
                        baseCurrency,
                        formatLocale,
                      )}
                    />
                  </span>
                ) : null}
              </span>
            ) : (
              "—"
            ),
        },
        {
          label: fleetCopy.sheet.labels.sharePnl,
          value:
            row.sharePnl != null ? (
              <span
                className={cn(
                  "font-mono tabular-nums whitespace-nowrap",
                  fleetPnlClass(row.sharePnl),
                )}
              >
                <FormattedAmount text={signed(row.sharePnl)} />
              </span>
            ) : (
              "—"
            ),
        },
        {
          label: fleetCopy.sheet.labels.lastActivity,
          value: (
            <span className="captain-type-meta tabular-nums text-muted-foreground">
              {row.lastPurchaseDate
                ? formatDateMedium(row.lastPurchaseDate, formatLocale)
                : "—"}
            </span>
          ),
        },
      ]}
      totalRows={[
        {
          label: fleetCopy.sheet.labels.marketValue,
          emphasize: true,
          value: (
            <MarketValueFxCell
              marketValue={row.marketValue}
              marketValueNative={row.marketValueNative}
              currency={row.currency}
              fxRate={row.fxRate}
              baseCurrency={baseCurrency}
              fxAsOf={fxAsOf}
              fxStale={fxStale}
            />
          ),
        },
        {
          label: fleetCopy.sheet.labels.costBasis,
          emphasize: true,
          value:
            row.costBasis != null ? (
              <span className="whitespace-nowrap">
                <FormattedAmount
                  text={formatMoney(
                    row.costBasis,
                    baseCurrency,
                    true,
                    formatLocale,
                  )}
                />
              </span>
            ) : (
              "—"
            ),
        },
        {
          label: fleetCopy.sheet.labels.unrealizedPnl,
          emphasize: true,
          value: (
            <span
              className={cn(
                "inline-flex flex-col items-end gap-0.5 leading-tight",
                fleetPnlClass(row.unrealizedPnl),
              )}
            >
              <span className="whitespace-nowrap">
                <FormattedAmount text={signed(row.unrealizedPnl)} />
              </span>
              {row.unrealizedPct != null ? (
                <span className="captain-type-meta font-medium opacity-80 whitespace-nowrap">
                  <FormattedAmount
                    text={formatSignedPct(row.unrealizedPct, formatLocale)}
                  />
                </span>
              ) : null}
            </span>
          ),
        },
        {
          label: fleetCopy.sheet.labels.weight,
          emphasize: true,
          value: (
            <span className="text-foreground/90">
              <FormattedAmount
                text={formatPctValue(row.weightPct, formatLocale)}
              />
            </span>
          ),
        },
      ]}
    />
  );
}
