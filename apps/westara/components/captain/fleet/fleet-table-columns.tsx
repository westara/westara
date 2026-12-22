"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { FleetDayChangeCell } from "@/components/captain/fleet/fleet-day-change-cell";
import { FleetFeedTarget } from "@/components/captain/fleet/fleet-feed-target";
import { FleetIdentityCell } from "@/components/captain/fleet/fleet-identity-cell";
import { FleetMoveWhisper } from "@/components/captain/fleet/fleet-move-whisper";
import { FleetNameLink } from "@/components/captain/fleet/fleet-name-link";
import { FleetPreciousMetalMark } from "@/components/captain/fleet/fleet-precious-metal-mark";
import { FleetSymbolLink } from "@/components/captain/fleet/fleet-symbol-link";
import { FleetAccountConsolidationHint } from "@/components/captain/fleet-account-consolidation-hint";
import { FleetLastPriceCell } from "@/components/captain/fleet-last-price-cell";
import { FleetRowStatusDots } from "@/components/captain/fleet-row-status-dots";
import { HoldingLogo } from "@/components/captain/holdings/holding-logo";
import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import { MomentumBadge } from "@/components/captain/momentum-badge";
import { PnlBarCell } from "@/components/captain/pnl-bar-cell";
import { SparklineCell } from "@/components/captain/sparkline-cell";
import { Badge } from "@/components/ui/badge";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import type { FleetCopy } from "@/hooks/use-fleet-copy";
import { normalizeAssetClass } from "@/lib/captain/core/asset-class-shared";
import {
  formatDate,
  formatEur,
  formatMoney,
  formatPctValue,
  formatQty,
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { displayFleetHoldingNotes } from "@/lib/captain/fleet/fleet-consolidation-shared";
import {
  fleetRowDayMove,
  fleetRowSincePurchaseMove,
} from "@/lib/captain/fleet/fleet-focus-shared";
import {
  type FleetRow,
  fleetPnlClass,
  resolveFleetAvgCostDisplay,
} from "@/lib/captain/fleet/fleet-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { fleetFeedTargetLabel } from "@/lib/captain/pricing/instrument-shared";
import { cn } from "@/lib/utils";

export type FleetTableColumnParams = {
  fleetCopy: FleetCopy;
  formatLocale: string;
  fxAsOf?: string | null;
  fxStale: boolean;
  maxUnrealizedPnlAbs: number;
  isFocus: boolean;
  /** Standard and Focus fold name + account into the first column. */
  foldIdentity: boolean;
  onConfigureFeed?: (row: FleetRow) => void;
  onEditPosition?: (row: FleetRow) => void;
  pnlBarsEnabled: boolean;
  portfolioBase: string;
};

export function buildFleetTableColumns({
  fleetCopy,
  formatLocale,
  fxAsOf,
  fxStale,
  maxUnrealizedPnlAbs,
  isFocus,
  foldIdentity,
  onConfigureFeed,
  onEditPosition,
  pnlBarsEnabled,
  portfolioBase,
}: FleetTableColumnParams): ColumnDef<FleetRow>[] {
  return [
    {
      id: "symbol",
      accessorKey: "symbol",
      header: foldIdentity
        ? fleetCopy.columnLabel("name")
        : fleetCopy.columnLabel("symbol"),
      cell: ({ row }) =>
        foldIdentity ? (
          <FleetIdentityCell
            row={row.original}
            portfolioBase={portfolioBase}
            onConfigureFeed={onConfigureFeed}
            onEditPosition={onEditPosition}
          />
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <HoldingLogo holding={row.original} />
            <FleetSymbolLink
              row={row.original}
              onConfigureFeed={onConfigureFeed}
            />
            <FleetPreciousMetalMark row={row.original} />
            <FleetRowStatusDots
              row={row.original}
              onConfigureFeed={onConfigureFeed}
            />
            {normalizeFleetCurrency(row.original.currency, portfolioBase) !==
            portfolioBase ? (
              <span className="font-mono text-sm text-muted-foreground">
                {normalizeFleetCurrency(row.original.currency)}
              </span>
            ) : null}
          </span>
        ),
    },
    {
      id: "priceListing",
      header: fleetCopy.columnLabel("priceListing"),
      // Sort by live-quote target when present so empty listings group cleanly.
      accessorFn: (row) => fleetFeedTargetLabel(row) ?? "",
      cell: ({ row }) => (
        <FleetFeedTarget row={row.original} onConfigureFeed={onConfigureFeed} />
      ),
    },
    {
      id: "name",
      accessorKey: "name",
      header: fleetCopy.columnLabel("name"),
      cell: ({ row }) => (
        <FleetNameLink row={row.original} onEditPosition={onEditPosition} />
      ),
    },
    {
      id: "accountName",
      accessorKey: "accountName",
      header: fleetCopy.columnLabel("accountName"),
      cell: ({ row }) => (
        <span className="inline-flex max-w-[160px] min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-sm">
            {row.original.accountName}
          </span>
          {row.original.consolidation ? (
            <FleetAccountConsolidationHint
              consolidation={row.original.consolidation}
            />
          ) : null}
        </span>
      ),
    },
    {
      id: "quantity",
      accessorKey: "quantity",
      header: fleetCopy.columnLabel("quantity"),
      cell: ({ getValue }) => (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedAmount
            text={formatQty(getValue() as number, formatLocale)}
          />
        </span>
      ),
    },
    {
      id: "avgCost",
      accessorKey: "avgCost",
      header: fleetCopy.columnLabel("avgCost"),
      cell: ({ row }) => {
        const display = resolveFleetAvgCostDisplay({
          avgCost: row.original.avgCost,
          currency: row.original.currency,
          baseCurrency: portfolioBase,
          costBasis: row.original.costBasis,
          quantity: row.original.quantity,
        });
        if (!display) {
          return <span className="text-sm text-muted-foreground">—</span>;
        }
        return (
          <span className="inline-flex flex-col items-end gap-0.5 leading-tight">
            <span className="font-mono text-sm tabular-nums text-muted-foreground whitespace-nowrap">
              <FormattedAmount
                text={formatMoney(
                  display.primaryValue,
                  display.primaryCurrency,
                  true,
                  formatLocale,
                )}
              />
            </span>
            {display.secondaryBaseValue != null &&
            display.secondaryBaseCurrency ? (
              <span className="font-mono text-sm tabular-nums text-muted-foreground/75 whitespace-nowrap">
                <FormattedAmount
                  text={formatMoney(
                    display.secondaryBaseValue,
                    display.secondaryBaseCurrency,
                    true,
                    formatLocale,
                  )}
                />
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: "lastPurchaseDate",
      accessorKey: "lastPurchaseDate",
      header: fleetCopy.columnLabel("lastPurchaseDate"),
      cell: ({ getValue }) => (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedDate
            text={formatDate(getValue() as string | null, formatLocale)}
          />
        </span>
      ),
    },
    {
      id: "sharePnl",
      accessorKey: "sharePnl",
      header: fleetCopy.columnLabel("sharePnl"),
      cell: ({ row }) => {
        const v = row.original.sharePnl;
        if (v == null) {
          return <span className="text-sm text-muted-foreground">—</span>;
        }
        return (
          <span
            className={cn(
              "font-mono text-sm font-medium tabular-nums",
              fleetPnlClass(v),
            )}
          >
            <FormattedAmount
              text={formatSignedMoney(v, portfolioBase, formatLocale)}
            />
          </span>
        );
      },
    },
    {
      id: "costBasis",
      accessorKey: "costBasis",
      header: fleetCopy.columnLabel("costBasis"),
      cell: ({ getValue }) => (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedAmount
            text={formatMoney(
              (getValue() as number | null) ?? 0,
              portfolioBase,
              true,
              formatLocale,
            )}
          />
        </span>
      ),
    },
    {
      id: "lastPrice",
      accessorKey: "lastPrice",
      header: fleetCopy.columnLabel("lastPrice"),
      cell: ({ row }) => {
        const priceCell = (
          <FleetLastPriceCell
            lastPrice={row.original.lastPrice}
            priceUpdatedAt={row.original.priceUpdatedAt}
            priceFeedStatus={row.original.priceFeedStatus}
            priceUnavailable={row.original.priceUnavailable}
            assetClass={row.original.assetClass}
            pricingTicker={row.original.pricingTicker}
            currency={row.original.currency}
            className={isFocus ? "font-medium text-foreground" : undefined}
          />
        );
        if (!isFocus) return priceCell;
        const dayMove = fleetRowDayMove(row.original);
        return (
          <span className="inline-flex min-w-0 flex-col items-start gap-0.5">
            {priceCell}
            <FleetMoveWhisper
              amount={dayMove.amount}
              pct={dayMove.pct}
              currency={portfolioBase}
              showArrow
            />
          </span>
        );
      },
    },
    {
      id: "dayChangePct",
      accessorKey: "dayChangePct",
      header: fleetCopy.columnLabel("dayChangePct"),
      cell: ({ row }) => (
        <FleetDayChangeCell
          changePct={row.original.dayChangePct}
          marketValue={row.original.marketValue}
          baseCurrency={portfolioBase}
        />
      ),
    },
    {
      id: "marketValue",
      accessorKey: "marketValue",
      header: fleetCopy.columnLabel("marketValue"),
      cell: ({ row }) => {
        const valueCell = (
          <MarketValueFxCell
            marketValue={row.original.marketValue}
            marketValueNative={row.original.marketValueNative}
            currency={row.original.currency}
            fxRate={row.original.fxRate}
            baseCurrency={portfolioBase}
            fxAsOf={fxAsOf}
            fxStale={fxStale}
          />
        );
        if (!isFocus) return valueCell;
        const sincePurchase = fleetRowSincePurchaseMove(row.original);
        return (
          <span className="inline-flex min-w-0 flex-col items-start gap-0.5">
            {valueCell}
            <FleetMoveWhisper
              amount={sincePurchase.amount}
              pct={sincePurchase.pct}
              currency={portfolioBase}
            />
          </span>
        );
      },
    },
    {
      id: "unrealizedPnl",
      accessorKey: "unrealizedPnl",
      header: fleetCopy.columnLabel("unrealizedPnl"),
      minSize: 132,
      size: 148,
      cell: ({ getValue }) => (
        <PnlBarCell
          value={getValue() as number | null}
          maxAbs={maxUnrealizedPnlAbs}
          enabled={pnlBarsEnabled}
          label={fleetCopy.columnHints.unrealizedPnlAria}
        />
      ),
    },
    {
      id: "unrealizedPct",
      accessorKey: "unrealizedPct",
      header: fleetCopy.columnLabel("unrealizedPct"),
      cell: ({ getValue }) => {
        const v = getValue() as number | null;
        return (
          <span
            className={cn(
              "font-mono text-sm font-medium tabular-nums",
              fleetPnlClass(v),
            )}
          >
            <FormattedAmount text={formatSignedPct(v, formatLocale)} />
          </span>
        );
      },
    },
    {
      id: "weightPct",
      accessorKey: "weightPct",
      header: fleetCopy.columnLabel("weightPct"),
      cell: ({ getValue }) => {
        const v = getValue() as number | null;
        const pct = v ?? 0;
        return (
          <div className="flex min-w-[100px] items-center gap-2">
            <div className="fleet-weight-bar w-14 shrink-0">
              <div
                className="fleet-weight-fill"
                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
              />
            </div>
            {/* Meaningful column answer (allocation %). Legal floor 14px — the bar is the visual. */}
            <span className="shrink-0 text-right font-mono text-sm tabular-nums text-muted-foreground">
              <FormattedAmount text={formatPctValue(v, formatLocale)} />
            </span>
          </div>
        );
      },
    },
    {
      id: "sector",
      accessorKey: "sector",
      header: fleetCopy.columnLabel("sector"),
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground">
          {(getValue() as string | null) ?? "—"}
        </span>
      ),
    },
    {
      id: "assetClass",
      accessorKey: "assetClass",
      header: fleetCopy.columnLabel("assetClass"),
      cell: ({ getValue }) => (
        <Badge variant="secondary" className="text-xs font-normal">
          {fleetCopy.assetClassFilterLabel(
            String(normalizeAssetClass(String(getValue()))),
          )}
        </Badge>
      ),
    },
    {
      id: "roic",
      accessorKey: "roic",
      header: fleetCopy.columnLabel("roic"),
      cell: ({ getValue }) => (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedAmount
            text={formatSignedPct(getValue() as number | null, formatLocale)}
          />
        </span>
      ),
    },
    {
      id: "ev",
      accessorKey: "ev",
      header: fleetCopy.columnLabel("ev"),
      cell: ({ getValue }) => (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedAmount
            text={formatEur(
              (getValue() as number | null) ?? 0,
              false,
              formatLocale,
            )}
          />
        </span>
      ),
    },
    {
      id: "ebitda",
      accessorKey: "ebitda",
      header: fleetCopy.columnLabel("ebitda"),
      cell: ({ getValue }) => (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedAmount
            text={formatEur(
              (getValue() as number | null) ?? 0,
              false,
              formatLocale,
            )}
          />
        </span>
      ),
    },
    {
      id: "notes",
      accessorKey: "notes",
      header: fleetCopy.columnLabel("notes"),
      cell: ({ getValue }) => (
        <span className="block max-w-[120px] truncate text-xs text-muted-foreground">
          {displayFleetHoldingNotes(getValue() as string | null) ?? ""}
        </span>
      ),
    },
    {
      id: "momentum",
      accessorFn: (row) => row.momentum.score,
      header: fleetCopy.columnLabel("momentum"),
      cell: ({ row }) => (
        <MomentumBadge
          momentum={row.original.momentum}
          density={isFocus ? "compact" : "default"}
        />
      ),
      enableSorting: true,
    },
    {
      id: "sparkline",
      accessorKey: "sparklineCloses",
      header: fleetCopy.columnLabel("sparkline"),
      enableSorting: false,
      cell: ({ row }) => (
        <SparklineCell
          values={row.original.sparklineCloses}
          size={isFocus ? "focus" : "table"}
        />
      ),
    },
  ];
}
