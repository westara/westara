"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
} from "@tanstack/react-table";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccountConnectedIconMark } from "@/components/captain/account-connection-badge";
import { FleetBtcMobileCards } from "@/components/captain/fleet/fleet-btc-mobile-cards";
import { FleetCfdMark } from "@/components/captain/fleet/fleet-cfd-mark";
import { FleetDayChangeCell } from "@/components/captain/fleet/fleet-day-change-cell";
import { FleetAccountConsolidationHint } from "@/components/captain/fleet-account-consolidation-hint";
import { FleetPositionSheet } from "@/components/captain/fleet-position-sheet";
import { FleetRowStatusDots } from "@/components/captain/fleet-row-status-dots";
import { HoldingLogo } from "@/components/captain/holdings/holding-logo";
import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import { SortableTableHead } from "@/components/captain/sortable-table-head";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCaptainReactTable } from "@/hooks/use-captain-react-table";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFleetPositionSheet } from "@/hooks/use-fleet-position-sheet";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  formatMoney,
  formatQty,
  formatSignedMoney,
} from "@/lib/captain/core/formatters";
import { fleetMobileDayChangeUnavailable } from "@/lib/captain/fleet/fleet-focus-shared";
import {
  FLEET_ROW_DATA_ATTR,
  fleetPositionKey,
  scrollFleetRowIntoView,
} from "@/lib/captain/fleet/fleet-reconcile-shared";
import {
  computeFleetTotals,
  type FleetRow,
  fleetBitcoinCoinTitle,
  fleetPnlClass,
} from "@/lib/captain/fleet/fleet-shared";
import {
  FLEET_EMPTY_CALM_CLASS,
  FLEET_ROW_BASE_CLASS,
  FLEET_ROW_HIGHLIGHTED_CLASS,
  FLEET_TABLE_SHELL_CLASS,
} from "@/lib/captain/fleet/fleet-ui-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";

import { cn } from "@/lib/utils";

type FleetBtcTableProps = {
  rows: FleetRow[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  /** From `/fleet?highlight=BTC` — scroll and open the position sheet. */
  highlightSymbol?: string;
  onConfigureFeed?: (row: FleetRow) => void;
  onFleetRebuilt?: () => void | Promise<void>;
  footerLabel?: string;
};

export function FleetBtcTable({
  rows,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  highlightSymbol,
  onConfigureFeed,
  onFleetRebuilt,
  footerLabel,
}: FleetBtcTableProps) {
  const fleetCopy = useFleetCopy();
  const { signed, formatLocale } = useFormatBaseMoney();
  const watchConnectedAria = fleetCopy.btcTable.chainWatch;
  const portfolioBase = normalizeFleetCurrency(baseCurrency);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "marketValue", desc: true },
  ]);
  const {
    selected,
    sheetOpen,
    sheetData,
    loadingSheet,
    rebuildingFleet,
    extendingHistory,
    setSheetOpen,
    setSelected,
    openPosition,
    rebuildFromLogbook,
    extendPositionHistory,
  } = useFleetPositionSheet({ onRebuilt: onFleetRebuilt });
  const activeHighlight = highlightSymbol?.trim().toUpperCase() || null;
  const highlightHandled = useRef(false);

  useEffect(() => {
    if (!activeHighlight) {
      highlightHandled.current = false;
      return;
    }
    if (highlightHandled.current || rows.length === 0) return;

    const match = rows.find(
      (row) => row.symbol.toUpperCase() === activeHighlight,
    );
    if (!match) return;

    highlightHandled.current = true;
    scrollFleetRowIntoView(match.accountId, match.symbol);
    const timer = window.setTimeout(() => {
      void openPosition(match);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeHighlight, rows, openPosition]);

  const columns = useMemo<ColumnDef<FleetRow>[]>(
    () => [
      {
        id: "accountName",
        accessorKey: "accountName",
        header: fleetCopy.btcTable.wallet,
        cell: ({ row }) => (
          <span className="inline-flex max-w-[220px] items-center gap-1.5">
            <HoldingLogo holding={row.original} />
            <span className="min-w-0 truncate text-sm font-medium">
              {row.original.accountName}
            </span>
            <FleetCfdMark
              symbol={row.original.symbol}
              label={fleetCopy.btcTable.cfdMark}
            />
            {row.original.hasBtcWatchConnection ? (
              <AccountConnectedIconMark ariaLabel={watchConnectedAria} />
            ) : null}
            {row.original.consolidation ? (
              <FleetAccountConsolidationHint
                consolidation={row.original.consolidation}
              />
            ) : null}
            <FleetRowStatusDots
              row={row.original}
              onConfigureFeed={onConfigureFeed}
            />
          </span>
        ),
      },
      {
        id: "quantity",
        accessorKey: "quantity",
        header: fleetCopy.btcTable.qty,
        cell: ({ row }) => (
          <span className="font-mono text-sm font-semibold tabular-nums">
            <FormattedAmount
              text={formatQty(row.original.quantity ?? 0, formatLocale)}
            />{" "}
            {fleetBitcoinCoinTitle(row.original.symbol) ?? "Bitcoin BTC"}
          </span>
        ),
      },
      {
        id: "marketValue",
        accessorKey: "marketValue",
        header: fleetCopy.btcTable.baseCurrencyValue(portfolioBase),
        cell: ({ row }) => (
          <MarketValueFxCell
            marketValue={row.original.marketValue}
            marketValueNative={row.original.marketValueNative}
            currency={row.original.currency}
            fxRate={row.original.fxRate}
            baseCurrency={portfolioBase}
            fxAsOf={fxAsOf}
            fxStale={fxStale}
          />
        ),
      },
      {
        id: "dayChangePct",
        accessorKey: "dayChangePct",
        header: fleetCopy.btcTable.dayChange,
        cell: ({ row }) => (
          <FleetDayChangeCell
            changePct={row.original.dayChangePct}
            marketValue={row.original.marketValue}
            baseCurrency={portfolioBase}
          />
        ),
      },
      {
        id: "unrealizedPnl",
        accessorKey: "unrealizedPnl",
        header: fleetCopy.btcTable.pnl,
        cell: ({ getValue }) => {
          const value = getValue() as number | null;
          return (
            <span
              className={cn(
                "font-mono text-sm font-medium tabular-nums",
                fleetPnlClass(value),
              )}
            >
              {value != null ? <FormattedAmount text={signed(value)} /> : "—"}
            </span>
          );
        },
      },
    ],
    [
      fleetCopy,
      formatLocale,
      fxAsOf,
      fxStale,
      onConfigureFeed,
      portfolioBase,
      watchConnectedAria,
      signed,
    ],
  );

  const hideDayColumn = fleetMobileDayChangeUnavailable(rows);
  const sleeveTotals = useMemo(() => computeFleetTotals(rows), [rows]);
  const visibleColumns = useMemo(
    () =>
      hideDayColumn
        ? columns.filter((column) => column.id !== "dayChangePct")
        : columns,
    [columns, hideDayColumn],
  );

  const table = useCaptainReactTable({
    data: rows,
    columns: visibleColumns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (rows.length === 0) {
    return (
      <p className={cn(FLEET_EMPTY_CALM_CLASS, "py-10")}>
        {fleetCopy.btcTable.empty}
      </p>
    );
  }

  return (
    <>
      <FleetBtcMobileCards
        rows={rows}
        baseCurrency={portfolioBase}
        fxAsOf={fxAsOf}
        fxStale={fxStale}
        highlightSymbol={highlightSymbol}
        hideDayChange={hideDayColumn}
        onSelect={(row) => void openPosition(row)}
      />

      {hideDayColumn ? (
        <p className="captain-type-meta mb-2 hidden text-muted-foreground md:block">
          {fleetCopy.mobileCards.dayUnavailableNote}
        </p>
      ) : null}
      <div className={FLEET_TABLE_SHELL_CLASS}>
        <Table className="min-w-[720px]">
          <TableHeader className="sticky top-0 z-10 bg-[var(--fleet-surface)]/95 backdrop-blur-sm">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="border-border/80 hover:bg-transparent"
              >
                {headerGroup.headers.map((header) => (
                  <SortableTableHead key={header.id} header={header} />
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => {
              const isHighlighted =
                activeHighlight != null &&
                row.original.symbol.toUpperCase() === activeHighlight;
              return (
                <TableRow
                  key={row.id}
                  {...{
                    [FLEET_ROW_DATA_ATTR]: fleetPositionKey(
                      row.original.accountId,
                      row.original.symbol,
                    ),
                  }}
                  tabIndex={0}
                  className={cn(
                    FLEET_ROW_BASE_CLASS,
                    isHighlighted && FLEET_ROW_HIGHLIGHTED_CLASS,
                  )}
                  onClick={() => void openPosition(row.original)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      void openPosition(row.original);
                    }
                  }}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="px-3 py-2.5 text-sm">
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow className="border-t border-border/50 bg-[var(--fleet-surface)]/80 font-medium hover:bg-[var(--fleet-surface)]/80">
              {visibleColumns.map((column, index) => {
                const id = column.id;
                return (
                  <TableCell
                    key={id}
                    className="whitespace-nowrap py-1.5 font-mono text-sm tabular-nums text-muted-foreground"
                  >
                    {index === 0 ? (
                      <span className="font-sans text-xs font-medium text-foreground/80">
                        {footerLabel ?? fleetCopy.table.totals(rows.length)}
                      </span>
                    ) : id === "marketValue" ? (
                      <span className="font-medium text-foreground">
                        <FormattedAmount
                          text={formatMoney(
                            sleeveTotals.marketValue,
                            portfolioBase,
                            true,
                            formatLocale,
                          )}
                        />
                      </span>
                    ) : id === "unrealizedPnl" ? (
                      <span
                        className={cn(
                          "font-medium",
                          sleeveTotals.unrealizedPnl < 0 &&
                            "text-[var(--captain-crimson)]",
                        )}
                      >
                        <FormattedAmount
                          text={formatSignedMoney(
                            sleeveTotals.unrealizedPnl,
                            portfolioBase,
                            formatLocale,
                          )}
                          zero="figure"
                        />
                      </span>
                    ) : null}
                  </TableCell>
                );
              })}
            </TableRow>
          </TableFooter>
        </Table>
      </div>

      <FleetPositionSheet
        row={
          selected
            ? (rows.find((row) => row.id === selected.id) ?? selected)
            : null
        }
        data={sheetData}
        open={sheetOpen}
        loading={loadingSheet}
        baseCurrency={portfolioBase}
        fxAsOf={fxAsOf}
        fxStale={fxStale}
        onOpenChange={setSheetOpen}
        onConfigureFeed={onConfigureFeed}
        onHoldingUpdated={setSelected}
        onRebuildFromLogbook={() => void rebuildFromLogbook()}
        onExtendHistory={() => void extendPositionHistory()}
        extendingHistory={extendingHistory}
        rebuilding={rebuildingFleet}
      />
    </>
  );
}
