"use client";

import type { ReactNode } from "react";

import {
  FleetCashPositionMobileStrip,
  FleetCashPositionSnapshotCard,
} from "@/components/captain/fleet/fleet-cash-position-detail";
import { FleetCfdMark } from "@/components/captain/fleet/fleet-cfd-mark";
import type {
  FleetPositionSheetBaseMoney,
  FleetPositionSheetFleetCopy,
} from "@/components/captain/fleet/fleet-position-sheet-shared";
import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  formatPctValue,
  formatPrice,
  formatQty,
} from "@/lib/captain/core/formatters";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import {
  fleetPositionHeaderMeta,
  fleetPositionTitle,
} from "@/lib/captain/fleet/fleet-shared";

export function FleetPositionPreviewRail({
  isCash,
  row,
  baseCurrency,
  fxAsOf,
  fxStale,
  fleetCopy,
  snapshotCard,
  railFollow,
}: {
  isCash: boolean;
  row: FleetRow;
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale: boolean;
  fleetCopy: FleetPositionSheetFleetCopy;
  snapshotCard: ReactNode;
  railFollow: ReactNode;
}) {
  return (
    <aside className="captain-preview-rail captain-preview-rail--calm hidden min-w-0 overflow-y-auto px-4 pt-4 pb-8 md:block md:px-5">
      <div className="captain-preview-rail-inner static top-0 min-w-0">
        {isCash ? (
          <FleetCashPositionSnapshotCard
            row={row}
            baseCurrency={baseCurrency}
            fxAsOf={fxAsOf}
            fxStale={fxStale}
            fleetCopy={fleetCopy}
          />
        ) : (
          snapshotCard
        )}
        <div className="hidden md:block">{railFollow}</div>
      </div>
    </aside>
  );
}

export function FleetPositionMobileSummaryStrip({
  isCash,
  row,
  baseCurrency,
  fxAsOf,
  fxStale,
  fleetCopy,
  formatLocale,
}: {
  isCash: boolean;
  row: FleetRow;
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale: boolean;
  fleetCopy: FleetPositionSheetFleetCopy;
  formatLocale: FleetPositionSheetBaseMoney["formatLocale"];
}) {
  return (
    <aside
      className="captain-trade-impact-strip shrink-0 border-t border-border/30 px-6 py-3.5 md:hidden"
      aria-label={fleetCopy.sheet.summaryAria}
    >
      {isCash ? (
        <FleetCashPositionMobileStrip
          row={row}
          baseCurrency={baseCurrency}
          fxAsOf={fxAsOf}
          fxStale={fxStale}
          fleetCopy={fleetCopy}
        />
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold">
              <span className="truncate">{fleetPositionTitle(row)}</span>
              <FleetCfdMark
                symbol={row.symbol}
                label={fleetCopy.btcTable.cfdMark}
              />
            </p>
            <p className="captain-type-meta truncate">
              {fleetPositionHeaderMeta(row)}
            </p>
            <p className="mt-0.5 font-mono text-sm tabular-nums text-muted-foreground/75">
              <FormattedAmount text={formatQty(row.quantity, formatLocale)} />
              {" · "}
              <FormattedAmount
                text={formatPrice(row.lastPrice, formatLocale, row.currency)}
              />
            </p>
          </div>
          <div className="min-w-0 shrink-0 text-right">
            <p className="captain-type-label text-muted-foreground">
              {fleetCopy.sheet.marketValue}
            </p>
            <MarketValueFxCell
              marketValue={row.marketValue}
              marketValueNative={row.marketValueNative}
              currency={row.currency}
              fxRate={row.fxRate}
              baseCurrency={baseCurrency}
              fxAsOf={fxAsOf}
              fxStale={fxStale}
              className="text-sm font-semibold"
            />
            {row.weightPct != null ? (
              <p className="captain-type-meta mt-0.5 font-mono tabular-nums">
                {fleetCopy.sheet.labels.weight}{" "}
                <FormattedAmount
                  text={formatPctValue(row.weightPct, formatLocale)}
                />
              </p>
            ) : null}
          </div>
        </div>
      )}
    </aside>
  );
}
