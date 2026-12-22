"use client";

/** Dense holdings table — TanStack Table with momentum and filters. */

import { useQueryClient } from "@tanstack/react-query";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type SortingState,
} from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FleetMoveWhisper } from "@/components/captain/fleet/fleet-move-whisper";
import { buildFleetTableColumns } from "@/components/captain/fleet/fleet-table-columns";
import { FleetFilteredEmpty } from "@/components/captain/fleet-filtered-empty";
import { FleetMobileCards } from "@/components/captain/fleet-mobile-cards";
import { FleetPositionSheet } from "@/components/captain/fleet-position-sheet";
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
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  useFleetColumnPreset,
  usePnlVisualBarsEnabled,
} from "@/hooks/use-session-preferences";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import {
  formatMoney,
  formatPctValue,
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { computeMaxAbsPnl } from "@/lib/captain/core/pnl-bar-shared";
import { postFleetRebuild } from "@/lib/captain/fleet/fleet-api-client";
import { computeSleeveDayChange } from "@/lib/captain/fleet/fleet-day-change-shared";
import {
  fleetMobileDayChangeUnavailable,
  fleetUnrealizedPctFromCost,
} from "@/lib/captain/fleet/fleet-focus-shared";
import { fetchFleetPositionClient } from "@/lib/captain/fleet/fleet-position-client-shared";
import { postPositionHistoryExtend } from "@/lib/captain/fleet/fleet-position-history-extend-client-shared";
import type { PositionSheetData } from "@/lib/captain/fleet/fleet-position-shared";
import {
  FLEET_ROW_DATA_ATTR,
  fleetPositionKey,
  scrollFleetRowIntoView,
} from "@/lib/captain/fleet/fleet-reconcile-shared";
import {
  type FleetAccount,
  type FleetRow,
  fleetPnlClass,
} from "@/lib/captain/fleet/fleet-shared";
import {
  type FleetColumnPreset,
  fleetColumnsForPreset,
  fleetFocusColumnClass,
  fleetPerShareColumnClass,
  isFleetPerShareColumn,
  isFleetRowInteriorControlClick,
} from "@/lib/captain/fleet/fleet-table-shared";
import {
  FLEET_ROW_BASE_CLASS,
  FLEET_ROW_HIGHLIGHTED_CLASS,
  FLEET_TABLE_SHELL_CLASS,
} from "@/lib/captain/fleet/fleet-ui-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const TABLE_MIN_WIDTH: Record<FleetColumnPreset, string> = {
  focus: "880px",
  standard: "1080px",
  full: "1576px",
};

function positionRowKeyboard(e: React.KeyboardEvent, open: () => void) {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    open();
  }
}

type FleetTableProps = {
  rows: FleetRow[];
  accounts: FleetAccount[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  /** From `/fleet?highlight=SYMBOL` — scroll, highlight, open position sheet */
  highlightSymbol?: string;
  accountFilters?: string[];
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  onAddPosition?: () => void;
  onConfigureFeed?: (row: FleetRow) => void;
  onFleetRebuilt?: () => void | Promise<void>;
  /** Sleeve name in the footer, so the sum matches the filter. */
  footerLabel?: string;
};

export function FleetTable({
  // formatLocale injected below
  rows,
  accounts,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  highlightSymbol,
  accountFilters = [],
  hasActiveFilters = false,
  onClearFilters,
  onAddPosition,
  onConfigureFeed,
  onFleetRebuilt,
  footerLabel,
}: FleetTableProps) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();
  const queryClient = useQueryClient();
  const portfolioBase = normalizeFleetCurrency(baseCurrency);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "marketValue", desc: true },
  ]);
  const [selected, setSelected] = useState<FleetRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetData, setSheetData] = useState<PositionSheetData | null>(null);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [extendingHistory, setExtendingHistory] = useState(false);
  const activeHighlight = highlightSymbol?.trim().toUpperCase() || null;
  const [rebuildingFleet, setRebuildingFleet] = useState(false);
  const [columnPreset] = useFleetColumnPreset();
  const isFocus = columnPreset === "focus";

  const focusColumnClass = (columnId: string | undefined) =>
    isFocus ? fleetFocusColumnClass(columnId) : undefined;
  const [pnlBarsEnabled] = usePnlVisualBarsEnabled();
  const highlightHandled = useRef(false);
  const extendingHistoryRef = useRef(false);
  const extendAttemptedRef = useRef(false);
  const openGenerationRef = useRef(0);
  const [focusName, setFocusName] = useState(false);
  const [nameFocusNonce, setNameFocusNonce] = useState(0);
  const [nameOpenRequest, setNameOpenRequest] = useState<{
    row: FleetRow;
    id: number;
  } | null>(null);
  const openPosition = useCallback(
    async (row: FleetRow, options?: { focusName?: boolean }) => {
      const focus = options?.focusName === true;
      setFocusName(focus);
      if (focus) setNameFocusNonce((nonce) => nonce + 1);
      const generation = ++openGenerationRef.current;
      extendingHistoryRef.current = false;
      extendAttemptedRef.current = false;
      setExtendingHistory(false);
      setSelected(row);
      setSheetOpen(true);
      setSheetData(null);
      await withBusy(
        setLoadingSheet,
        async () => {
          const data = await fetchFleetPositionClient({
            symbol: row.symbol,
            assetClass: row.assetClass,
            accountId: row.accountId,
            pricingTicker: row.pricingTicker,
          });
          if (openGenerationRef.current !== generation) return;
          setSheetData(data);
        },
        { shouldClear: () => openGenerationRef.current === generation },
      );
    },
    [],
  );
  const openPositionName = useCallback((row: FleetRow) => {
    setNameOpenRequest((current) => ({
      row,
      id: (current?.id ?? 0) + 1,
    }));
  }, []);
  // Name clicks must not read refs in the column factory. Defer the open
  // like the highlight path so setState stays out of the effect body.
  useEffect(() => {
    if (!nameOpenRequest) return;
    const row = nameOpenRequest.row;
    const timer = window.setTimeout(() => {
      void openPosition(row, { focusName: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [nameOpenRequest, openPosition]);
  const router = useRouter();

  const filteredRows = rows;

  const maxUnrealizedPnlAbs = useMemo(
    () => computeMaxAbsPnl(filteredRows.map((row) => row.unrealizedPnl)),
    [filteredRows],
  );

  const columns = useMemo(
    () =>
      buildFleetTableColumns({
        fleetCopy,
        formatLocale,
        fxAsOf,
        fxStale,
        maxUnrealizedPnlAbs,
        isFocus,
        foldIdentity: columnPreset !== "full",
        onConfigureFeed,
        onEditPosition: openPositionName,
        pnlBarsEnabled,
        portfolioBase,
      }),
    [
      fleetCopy,
      formatLocale,
      fxAsOf,
      fxStale,
      maxUnrealizedPnlAbs,
      isFocus,
      columnPreset,
      onConfigureFeed,
      openPositionName,
      pnlBarsEnabled,
      portfolioBase,
    ],
  );

  const hideDayColumn = useMemo(
    () => fleetMobileDayChangeUnavailable(filteredRows),
    [filteredRows],
  );

  const visibleColumnIds = useMemo(() => {
    const ids = fleetColumnsForPreset(columnPreset);
    if (!hideDayColumn) return ids;
    return ids.filter((id) => id !== "dayChangePct");
  }, [columnPreset, hideDayColumn]);

  const perShareHeaderSuffix = (
    <span className="captain-type-meta font-normal normal-case tracking-normal">
      {fleetCopy.columnHints.perShareSuffix}
    </span>
  );

  const orderedColumns = useMemo(() => {
    const map = new Map(
      columns.flatMap((c) => (c.id != null ? [[c.id, c] as const] : [])),
    );
    return visibleColumnIds
      .map((id) => map.get(id))
      .filter((c): c is ColumnDef<FleetRow> => Boolean(c));
  }, [columns, visibleColumnIds]);

  const table = useCaptainReactTable({
    data: filteredRows,
    columns: orderedColumns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const extendPositionHistory = useCallback(async () => {
    if (
      !selected ||
      extendingHistoryRef.current ||
      extendAttemptedRef.current
    ) {
      return;
    }
    const generation = openGenerationRef.current;
    const row = selected;
    extendingHistoryRef.current = true;
    await withBusy(
      setExtendingHistory,
      async () => {
        try {
          const result = await postPositionHistoryExtend({
            symbol: row.symbol,
            assetClass: row.assetClass,
            pricingTicker: row.pricingTicker,
          });
          if (openGenerationRef.current !== generation) return;
          extendAttemptedRef.current = true;
          if (result.inserted <= 0) return;
          const data = await fetchFleetPositionClient({
            symbol: row.symbol,
            assetClass: row.assetClass,
            accountId: row.accountId,
            pricingTicker: row.pricingTicker,
          });
          if (openGenerationRef.current !== generation) return;
          setSheetData((prev) =>
            prev
              ? {
                  ...prev,
                  priceHistory: data.priceHistory,
                  chartEvents: data.chartEvents,
                  transactions: data.transactions,
                }
              : data,
          );
        } catch {
          // Quiet — stored tape stays visible.
        }
      },
      { shouldClear: () => openGenerationRef.current === generation },
    );
    if (openGenerationRef.current === generation) {
      extendingHistoryRef.current = false;
    }
  }, [selected]);

  const rebuildFromLogbook = useCallback(async () => {
    await withBusy(setRebuildingFleet, async () => {
      try {
        await postFleetRebuild({ backfill: true });
        toast.success(fleetCopy.table.rebuiltFromLogbook);
        invalidateCaptainBarStats(queryClient);
        router.refresh();
        await onFleetRebuilt?.();
        if (selected) await openPosition(selected);
      } catch {
        toast.error(fleetCopy.table.couldNotRebuild);
      }
    });
  }, [fleetCopy, onFleetRebuilt, openPosition, queryClient, router, selected]);

  // Highlight is derived from the prop; one-shot open uses deferred openPosition (sync setState).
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

  const filteredTotals = useMemo(
    () =>
      filteredRows.reduce(
        (acc, row) => ({
          marketValue: acc.marketValue + (row.marketValue ?? 0),
          costBasis: acc.costBasis + (row.costBasis ?? 0),
          unrealizedPnl: acc.unrealizedPnl + (row.unrealizedPnl ?? 0),
          weightPct: acc.weightPct + (row.weightPct ?? 0),
          count: acc.count + 1,
        }),
        {
          marketValue: 0,
          costBasis: 0,
          unrealizedPnl: 0,
          weightPct: 0,
          count: 0,
        },
      ),
    [filteredRows],
  );

  const filteredDay = useMemo(
    () => computeSleeveDayChange(filteredRows),
    [filteredRows],
  );

  return (
    <div>
      {filteredRows.length === 0 ? (
        <FleetFilteredEmpty
          accountFilters={accountFilters}
          accounts={accounts}
          hasActiveFilters={hasActiveFilters}
          onAddPosition={onAddPosition}
          onClearFilters={hasActiveFilters ? onClearFilters : undefined}
        />
      ) : (
        <>
          <FleetMobileCards
            rows={table.getRowModel().rows.map((row) => row.original)}
            baseCurrency={portfolioBase}
            fxAsOf={fxAsOf}
            fxStale={fxStale}
            activeHighlight={activeHighlight}
            onSelect={(row) => void openPosition(row)}
            onEditPosition={openPositionName}
            onConfigureFeed={onConfigureFeed}
          />

          {hideDayColumn ? (
            <p className="captain-type-meta mb-2 hidden text-muted-foreground md:block">
              {fleetCopy.mobileCards.dayUnavailableNote}
            </p>
          ) : null}
          <div className={cn(FLEET_TABLE_SHELL_CLASS, "w-full max-w-none")}>
            <Table
              className={isFocus ? "table-fixed" : "min-w-full"}
              style={{ minWidth: TABLE_MIN_WIDTH[columnPreset] }}
            >
              <TableHeader className="sticky top-0 z-10 bg-[var(--fleet-surface)]/95 backdrop-blur-sm">
                {table.getHeaderGroups().map((hg) => (
                  <TableRow
                    key={hg.id}
                    className="border-border/80 hover:bg-transparent"
                  >
                    {hg.headers.map((header, columnIndex) => {
                      const columnId = header.column.id;
                      const perShareClass = isFocus
                        ? undefined
                        : fleetPerShareColumnClass(columnId, visibleColumnIds);
                      const showPerShare =
                        !isFocus && isFleetPerShareColumn(columnId);
                      const stackHint =
                        isFocus && columnId === "marketValue"
                          ? fleetCopy.columnHints.sincePurchase
                          : isFocus && columnId === "lastPrice"
                            ? fleetCopy.columnHints.vsPreviousDay
                            : undefined;

                      return (
                        <SortableTableHead
                          key={header.id}
                          header={header}
                          title={
                            columnId === "sparkline"
                              ? fleetCopy.columnHints.sparklineTrend
                              : showPerShare
                                ? fleetCopy.columnHints.perShare
                                : undefined
                          }
                          labelSuffix={
                            showPerShare ? perShareHeaderSuffix : undefined
                          }
                          stackHint={stackHint}
                          align={
                            isFocus && columnId === "momentum"
                              ? "center"
                              : "start"
                          }
                          className={cn(
                            perShareClass,
                            focusColumnClass(columnId),
                            columnId === "unrealizedPnl" && "min-w-[9.25rem]",
                            columnIndex === 0 &&
                              "sticky left-0 z-20 bg-[var(--fleet-surface)]/95 backdrop-blur-sm",
                          )}
                        />
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.length ? (
                  table.getRowModel().rows.map((row) => {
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
                          isFocus && "h-auto min-h-14",
                          isHighlighted && FLEET_ROW_HIGHLIGHTED_CLASS,
                        )}
                        onClick={(event) => {
                          if (isFleetRowInteriorControlClick(event.target)) {
                            return;
                          }
                          void openPosition(row.original);
                        }}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          positionRowKeyboard(e, () =>
                            openPosition(row.original),
                          );
                        }}
                        aria-label={fleetCopy.table.viewPositionAria(
                          row.original.symbol,
                        )}
                      >
                        {row.getVisibleCells().map((cell, columnIndex) => (
                          <TableCell
                            key={cell.id}
                            className={cn(
                              "px-3 py-2.5 text-sm",
                              isFocus && cell.column.id !== "symbol" && "px-2",
                              cell.column.id === "unrealizedPnl" &&
                                "min-w-[9.25rem]",
                              focusColumnClass(cell.column.id),
                              isFocus
                                ? undefined
                                : fleetPerShareColumnClass(
                                    cell.column.id,
                                    visibleColumnIds,
                                  ),
                              columnIndex === 0 &&
                                "fleet-col-sticky sticky left-0 z-10",
                              cell.column.id === "symbol" &&
                                "overflow-hidden whitespace-normal",
                            )}
                          >
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={orderedColumns.length}
                      className="h-24 text-center text-muted-foreground"
                    >
                      {fleetCopy.table.noMatchFilters}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
              {filteredRows.length > 0 ? (
                <TableFooter>
                  <TableRow className="border-t border-border/50 bg-[var(--fleet-surface)]/80 font-medium hover:bg-[var(--fleet-surface)]/80">
                    {orderedColumns.map((col, i) => (
                      <TableCell
                        key={col.id}
                        className={cn(
                          "whitespace-nowrap py-1.5 captain-type-meta font-mono tabular-nums text-muted-foreground",
                          col.id === "unrealizedPnl" && "min-w-[9.25rem]",
                          focusColumnClass(col.id),
                          col.id && !isFocus
                            ? fleetPerShareColumnClass(col.id, visibleColumnIds)
                            : undefined,
                        )}
                      >
                        {i === 0 ? (
                          <span className="font-sans text-xs font-medium text-foreground/80">
                            {footerLabel ??
                              fleetCopy.table.totals(filteredTotals.count)}
                          </span>
                        ) : col.id === "marketValue" ? (
                          isFocus ? (
                            <span className="inline-flex flex-col items-start gap-0.5">
                              <span className="font-medium text-foreground">
                                <FormattedAmount
                                  text={formatMoney(
                                    filteredTotals.marketValue,
                                    portfolioBase,
                                    true,
                                    formatLocale,
                                  )}
                                />
                              </span>
                              <FleetMoveWhisper
                                amount={filteredTotals.unrealizedPnl}
                                pct={fleetUnrealizedPctFromCost(
                                  filteredTotals.unrealizedPnl,
                                  filteredTotals.costBasis,
                                )}
                                currency={portfolioBase}
                              />
                            </span>
                          ) : (
                            <span className="font-medium text-foreground">
                              <FormattedAmount
                                text={formatMoney(
                                  filteredTotals.marketValue,
                                  portfolioBase,
                                  true,
                                  formatLocale,
                                )}
                              />
                            </span>
                          )
                        ) : col.id === "lastPrice" && isFocus && filteredDay ? (
                          <span className="inline-flex min-w-0 flex-col items-start gap-0.5">
                            <span
                              className="invisible font-mono text-sm tabular-nums"
                              aria-hidden
                            >
                              —
                            </span>
                            <FleetMoveWhisper
                              amount={filteredDay.dayChange}
                              pct={filteredDay.dayChangePct}
                              currency={portfolioBase}
                              showArrow
                            />
                          </span>
                        ) : col.id === "dayChangePct" && filteredDay ? (
                          <span className="inline-flex min-w-0 flex-col items-start gap-0.5">
                            <span
                              className={cn(
                                "font-mono text-sm font-medium tabular-nums",
                                fleetPnlClass(filteredDay.dayChangePct),
                              )}
                            >
                              <FormattedAmount
                                text={formatSignedPct(
                                  filteredDay.dayChangePct,
                                  formatLocale,
                                )}
                              />
                            </span>
                            <span
                              className={cn(
                                "captain-type-meta font-mono tabular-nums",
                                fleetPnlClass(filteredDay.dayChange),
                              )}
                            >
                              <FormattedAmount
                                text={formatSignedMoney(
                                  filteredDay.dayChange,
                                  portfolioBase,
                                  formatLocale,
                                )}
                              />
                            </span>
                          </span>
                        ) : col.id === "costBasis" ? (
                          <FormattedAmount
                            text={formatMoney(
                              filteredTotals.costBasis,
                              portfolioBase,
                              true,
                              formatLocale,
                            )}
                          />
                        ) : col.id === "unrealizedPnl" ? (
                          <span
                            className={cn(
                              "font-medium",
                              fleetPnlClass(filteredTotals.unrealizedPnl),
                            )}
                          >
                            <FormattedAmount
                              text={formatSignedMoney(
                                filteredTotals.unrealizedPnl,
                                portfolioBase,
                                formatLocale,
                              )}
                            />
                          </span>
                        ) : col.id === "weightPct" ? (
                          <FormattedAmount
                            text={formatPctValue(
                              filteredTotals.weightPct,
                              formatLocale,
                            )}
                          />
                        ) : (
                          ""
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableFooter>
              ) : null}
            </Table>
          </div>

          {hasActiveFilters ? (
            <p className="text-right captain-type-meta font-mono tabular-nums text-muted-foreground">
              {fleetCopy.table.filteredAum}{" "}
              <FormattedAmount
                text={formatMoney(
                  filteredTotals.marketValue,
                  portfolioBase,
                  true,
                  formatLocale,
                )}
              />
            </p>
          ) : null}
        </>
      )}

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
        focusName={focusName}
        focusNameNonce={nameFocusNonce}
        onRebuildFromLogbook={() => void rebuildFromLogbook()}
        onExtendHistory={() => void extendPositionHistory()}
        extendingHistory={extendingHistory}
        rebuilding={rebuildingFleet}
      />
    </div>
  );
}
