"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { FleetCashMobileCards } from "@/components/captain/fleet/fleet-cash-mobile-cards";
import { FleetPositionSheet } from "@/components/captain/fleet-position-sheet";
import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import { SortableTableHead } from "@/components/captain/sortable-table-head";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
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
  formatDate,
  formatMoney,
  formatPctValue,
} from "@/lib/captain/core/formatters";
import { cashAccountLabel } from "@/lib/captain/fleet/fleet-cash-identity-shared";
import {
  type FleetRow,
  sumFleetMarketValue,
} from "@/lib/captain/fleet/fleet-shared";
import {
  FLEET_EMPTY_CALM_CLASS,
  FLEET_ROW_BASE_CLASS,
  FLEET_TABLE_SHELL_CLASS,
} from "@/lib/captain/fleet/fleet-ui-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { cn } from "@/lib/utils";

type FleetCashTableProps = {
  rows: FleetRow[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  onFleetRebuilt?: () => void | Promise<void>;
  footerLabel?: string;
};

export function FleetCashTable({
  rows,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  onFleetRebuilt,
  footerLabel,
}: FleetCashTableProps) {
  const fleetCopy = useFleetCopy();
  const { formatLocale } = useFormatBaseMoney();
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

  const columns = useMemo<ColumnDef<FleetRow>[]>(
    () => [
      {
        id: "accountName",
        accessorKey: "accountName",
        header: fleetCopy.cashTable.account,
        cell: ({ row }) => (
          <span className="block max-w-[220px] truncate text-sm font-medium">
            {cashAccountLabel(row.original)}
          </span>
        ),
      },
      {
        id: "marketValue",
        accessorKey: "marketValue",
        header: fleetCopy.cashTable.balance,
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
        id: "weightPct",
        accessorKey: "weightPct",
        header: fleetCopy.cashTable.weight,
        cell: ({ getValue }) => (
          <span className="font-mono text-sm tabular-nums text-muted-foreground">
            <FormattedAmount
              text={formatPctValue(getValue() as number | null, formatLocale)}
            />
          </span>
        ),
      },
      {
        id: "lastPurchaseDate",
        accessorKey: "lastPurchaseDate",
        header: fleetCopy.cashTable.date,
        cell: ({ getValue }) => (
          <span className="font-mono text-sm tabular-nums text-muted-foreground">
            <FormattedDate
              text={formatDate(getValue() as string | null, formatLocale)}
            />
          </span>
        ),
      },
    ],
    [fleetCopy, formatLocale, fxAsOf, fxStale, portfolioBase],
  );

  const table = useCaptainReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (rows.length === 0) {
    return (
      <p className={cn(FLEET_EMPTY_CALM_CLASS, "py-10")}>
        {fleetCopy.cashTable.empty}
      </p>
    );
  }

  return (
    <>
      <FleetCashMobileCards
        rows={rows}
        baseCurrency={portfolioBase}
        fxAsOf={fxAsOf}
        fxStale={fxStale}
        onSelect={(row) => void openPosition(row)}
      />

      <div className={FLEET_TABLE_SHELL_CLASS}>
        <Table className="min-w-[640px]">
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
            {table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                tabIndex={0}
                className={FLEET_ROW_BASE_CLASS}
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
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="border-t border-border/50 bg-[var(--fleet-surface)]/80 font-medium hover:bg-[var(--fleet-surface)]/80">
              <TableCell className="whitespace-nowrap py-1.5 font-sans text-xs font-medium text-foreground/80">
                {footerLabel ?? fleetCopy.table.totals(rows.length)}
              </TableCell>
              <TableCell className="whitespace-nowrap py-1.5 font-mono text-sm tabular-nums text-foreground">
                <FormattedAmount
                  text={formatMoney(
                    sumFleetMarketValue(rows),
                    portfolioBase,
                    true,
                    formatLocale,
                  )}
                />
              </TableCell>
              <TableCell className="whitespace-nowrap py-1.5 font-mono text-sm tabular-nums text-muted-foreground">
                <FormattedAmount
                  text={formatPctValue(
                    rows.reduce((sum, row) => sum + (row.weightPct ?? 0), 0),
                    formatLocale,
                  )}
                />
              </TableCell>
              <TableCell />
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
        onHoldingUpdated={setSelected}
        onRebuildFromLogbook={() => void rebuildFromLogbook()}
        onExtendHistory={() => void extendPositionHistory()}
        extendingHistory={extendingHistory}
        rebuilding={rebuildingFleet}
      />
    </>
  );
}
