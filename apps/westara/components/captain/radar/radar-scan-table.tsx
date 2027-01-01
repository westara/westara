"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type SortingState,
} from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import {
  MobileListCard,
  MobileStat,
} from "@/components/captain/mobile-list-card";
import { MomentumBadge } from "@/components/captain/momentum-badge";
import { RadarScanToolbar } from "@/components/captain/radar-scan-toolbar";
import { SortableTableHead } from "@/components/captain/sortable-table-head";
import { useCaptainFiltersExpanded } from "@/components/captain/use-captain-strip-expanded";
import { Badge } from "@/components/ui/badge";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useCaptainReactTable } from "@/hooks/use-captain-react-table";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { type RadarCopy, useRadarCopy } from "@/hooks/use-radar-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { radarRowsToCsv } from "@/lib/captain/core/csv-export";
import { formatSignedPct } from "@/lib/captain/core/formatters";
import {
  CAPTAIN_STATUS_NEGATIVE,
  CAPTAIN_STATUS_NEUTRAL,
  CAPTAIN_STATUS_POSITIVE,
} from "@/lib/captain/core/ui-classes-shared";
import {
  buildFleetPositionHref,
  type FleetMomentum,
} from "@/lib/captain/fleet/fleet-shared";
import {
  isRadarRowPending,
  type MomentumSignalKind,
  type RadarScanMeta,
  type RadarScanRow,
} from "@/lib/captain/radar/radar-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { numberFormatLocale } from "@/lib/i18n/config";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const FILTERS_STORAGE_KEY = "radar-filters-expanded";

function positionRowKeyboard(e: React.KeyboardEvent, open: () => void) {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    open();
  }
}

function signalBadgeStyles(signal: MomentumSignalKind | null) {
  switch (signal) {
    case "strong":
      return CAPTAIN_STATUS_POSITIVE;
    case "weak":
      return CAPTAIN_STATUS_NEGATIVE;
    default:
      return CAPTAIN_STATUS_NEUTRAL;
  }
}

function fmtNum(v: number | null, digits = 2) {
  if (v == null) return "—";
  return v.toFixed(digits);
}

function toMomentum(row: RadarScanRow): FleetMomentum {
  return {
    score: row.compositeScore,
    signal: row.signal,
    rsi14: row.rsi14,
    macd: row.macd,
    macdSignal: row.macdSignal,
    strength52w: row.strength52w,
  };
}

type RadarScanTableProps = {
  rows: RadarScanRow[];
  accounts: {
    id: string;
    name: string;
    color: string | null;
    accountType?: string | null;
  }[];
  meta: RadarScanMeta;
  scanning: boolean;
  onScanningChange: (scanning: boolean) => void;
  onScoredCountChange?: (count: number | null) => void;
};

export function RadarScanTable({
  rows,
  accounts,
  meta,
  scanning,
  onScanningChange,
  onScoredCountChange,
}: RadarScanTableProps) {
  const router = useRouter();
  const fleetCopy = useFleetCopy();
  const radarCopy = useRadarCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const { money, formatLocale } = useFormatBaseMoney();
  const [search, setSearch] = useState("");
  const radarSearch = useCaptainSearchQuery(search, { onDraft: setSearch });
  const appliedSearch = radarSearch.deferredQuery;
  const [accountFilter, setAccountFilter] = useState("all");
  const [assetClassFilter, setAssetClassFilter] = useState("all");
  const [signalFilter, setSignalFilter] = useState("all");
  const [sorting, setSorting] = useState<SortingState>([
    { id: "compositeScore", desc: true },
  ]);

  const hasPanelFiltersOnLoad =
    accountFilter !== "all" ||
    assetClassFilter !== "all" ||
    signalFilter !== "all" ||
    search.trim().length > 0;

  const { expanded: filtersExpanded, toggleExpanded: toggleFiltersExpanded } =
    useCaptainFiltersExpanded(FILTERS_STORAGE_KEY, hasPanelFiltersOnLoad);

  const filteredRows = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (accountFilter !== "all" && row.accountId !== accountFilter)
        return false;
      if (assetClassFilter !== "all" && row.assetClass !== assetClassFilter)
        return false;
      if (signalFilter !== "all") {
        if (isRadarRowPending(row)) return false;
        if (row.signal !== signalFilter) return false;
      }
      if (!q) return true;
      return (
        row.symbol.toLowerCase().includes(q) ||
        (row.name?.toLowerCase().includes(q) ?? false) ||
        row.accountName.toLowerCase().includes(q)
      );
    });
  }, [rows, accountFilter, assetClassFilter, signalFilter, appliedSearch]);

  const panelActiveCount =
    (search.trim().length > 0 ? 1 : 0) +
    (accountFilter !== "all" ? 1 : 0) +
    (assetClassFilter !== "all" ? 1 : 0) +
    (signalFilter !== "all" ? 1 : 0);

  const filterSummary = useMemo(() => {
    if (panelActiveCount === 0) return null;
    const parts: string[] = [];
    if (search.trim()) parts.push(`“${search.trim()}”`);
    if (accountFilter !== "all") {
      const acct = accounts.find((a) => a.id === accountFilter);
      if (acct) parts.push(acct.name);
    }
    if (assetClassFilter !== "all") {
      parts.push(fleetCopy.assetClassFilterLabel(assetClassFilter));
    }
    if (signalFilter !== "all")
      parts.push(radarCopy.scan.signalLabel(signalFilter));
    return radarCopy.scan.filterSummary(
      filteredRows.length.toLocaleString(numberFormatLocale(formatLocale)),
      parts.join(" · "),
    );
  }, [
    panelActiveCount,
    search,
    accountFilter,
    assetClassFilter,
    signalFilter,
    filteredRows.length,
    accounts,
    fleetCopy,
    radarCopy,
    formatLocale,
  ]);

  const rankMap = useMemo(() => {
    const sorted = [...rows]
      .filter((r) => !isRadarRowPending(r))
      .sort((a, b) => (b.compositeScore ?? 0) - (a.compositeScore ?? 0));
    return new Map(sorted.map((r, i) => [r.id, i + 1]));
  }, [rows]);

  const columns = useMemo<ColumnDef<RadarScanRow>[]>(
    () => [
      {
        id: "rank",
        header: radarCopy.scan.columns.rank,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {isRadarRowPending(row.original)
              ? "—"
              : (rankMap.get(row.original.id) ?? "—")}
          </span>
        ),
        enableSorting: false,
      },
      {
        id: "symbol",
        accessorKey: "symbol",
        header: radarCopy.scan.columns.symbol,
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono text-sm font-semibold">
              {row.original.symbol}
            </span>
            {row.original.minerFlip ? (
              <Badge
                variant="outline"
                className="border-[var(--captain-crimson)]/50 bg-[var(--captain-crimson)]/10 text-[11px] text-[var(--captain-crimson)] sm:text-[10px]"
                title={radarCopy.scan.minerFlipTitle}
              >
                {radarCopy.scan.minerFlip}
              </Badge>
            ) : null}
          </span>
        ),
      },
      {
        id: "name",
        accessorKey: "name",
        header: radarCopy.scan.columns.name,
        cell: ({ getValue }) => (
          <span className="block max-w-[140px] truncate text-sm text-muted-foreground">
            {(getValue() as string | null) ?? "—"}
          </span>
        ),
      },
      {
        id: "accountName",
        accessorKey: "accountName",
        header: radarCopy.scan.columns.account,
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1.5">
            <AccountTypeGlyph type={row.original.accountType} />
            <span className="truncate text-sm">{row.original.accountName}</span>
          </span>
        ),
      },
      {
        id: "compositeScore",
        accessorKey: "compositeScore",
        header: radarCopy.scan.scoreColumn,
        sortingFn: (rowA, rowB) => {
          const aPending = isRadarRowPending(rowA.original);
          const bPending = isRadarRowPending(rowB.original);
          if (aPending && bPending) return 0;
          if (aPending) return 1;
          if (bPending) return -1;
          return (
            (rowA.original.compositeScore ?? 0) -
            (rowB.original.compositeScore ?? 0)
          );
        },
        cell: ({ row }) => {
          if (isRadarRowPending(row.original)) {
            return (
              <p className="max-w-[220px] text-xs leading-relaxed text-muted-foreground">
                {radarCopy.scan.formatPendingHistory(row.original.historyDays)}
              </p>
            );
          }
          return <MomentumBadge momentum={toMomentum(row.original)} />;
        },
      },
      {
        id: "signal",
        accessorKey: "signal",
        header: radarCopy.scan.columns.signal,
        cell: ({ row, getValue }) => {
          if (isRadarRowPending(row.original)) {
            return <span className="text-muted-foreground">—</span>;
          }
          const signal = getValue() as MomentumSignalKind | null;
          if (!signal) return <span className="text-muted-foreground">—</span>;
          return (
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-medium capitalize",
                signalBadgeStyles(signal),
              )}
            >
              {radarCopy.scan.signalLabel(signal)}
            </Badge>
          );
        },
      },
      {
        id: "rsi14",
        accessorKey: "rsi14",
        header: radarCopy.scan.columns.rsi14,
        cell: ({ row, getValue }) => (
          <span
            className={cn(
              "font-mono text-sm tabular-nums",
              isRadarRowPending(row.original) && "text-muted-foreground/50",
            )}
          >
            {isRadarRowPending(row.original)
              ? "—"
              : fmtNum(getValue() as number | null, 1)}
          </span>
        ),
      },
      {
        id: "macd",
        accessorKey: "macd",
        header: radarCopy.scan.columns.macd,
        cell: ({ row, getValue }) => (
          <span
            className={cn(
              "font-mono text-sm tabular-nums",
              isRadarRowPending(row.original) && "text-muted-foreground/50",
            )}
          >
            {isRadarRowPending(row.original)
              ? "—"
              : fmtNum(getValue() as number | null, 2)}
          </span>
        ),
      },
      {
        id: "strength52w",
        accessorKey: "strength52w",
        header: radarCopy.scan.columns.strength52w,
        cell: ({ row, getValue }) => (
          <span
            className={cn(
              "font-mono text-sm tabular-nums",
              isRadarRowPending(row.original) && "text-muted-foreground/50",
            )}
          >
            {isRadarRowPending(row.original)
              ? "—"
              : `${fmtNum(getValue() as number | null, 1)}\u00a0%`}
          </span>
        ),
      },
      {
        id: "marketValue",
        accessorKey: "marketValue",
        header: radarCopy.scan.columns.value,
        cell: ({ getValue }) => (
          <span className="font-mono text-sm tabular-nums">
            <FormattedAmount text={money((getValue() as number | null) ?? 0)} />
          </span>
        ),
      },
      {
        id: "weightPct",
        accessorKey: "weightPct",
        header: radarCopy.scan.columns.weight,
        cell: ({ getValue }) => (
          <span className="font-mono text-sm tabular-nums text-muted-foreground">
            <FormattedAmount
              text={formatSignedPct(getValue() as number | null)}
            />
          </span>
        ),
      },
    ],
    [rankMap, radarCopy, money],
  );

  const table = useCaptainReactTable({
    data: filteredRows,
    columns,
    getRowId: (row) => row.id,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const openPosition = useCallback(
    (row: RadarScanRow) => {
      router.push(
        buildFleetPositionHref({
          symbol: row.symbol,
          accountId: row.accountId,
        }),
      );
    },
    [router],
  );

  const runScan = useCallback(async () => {
    if (!meta.hasFleetData) {
      toast.error(fleetCopy.scanNoFleetTitle, {
        description: fleetCopy.scanNoFleetDescription,
      });
      return;
    }
    await withBusy(onScanningChange, async () => {
      try {
        const body = await captainFetchJson<{
          message?: string;
          scoredCount?: number;
        }>("/api/momentum/scan", { method: "POST" });
        if (typeof body.scoredCount === "number") {
          onScoredCountChange?.(body.scoredCount);
        }
        toast.success(radarCopy.scan.toasts.scanSuccess, {
          description: body.message,
        });
        router.refresh();
      } catch (err) {
        toastCaptainError(radarCopy.scan.toasts.scanFailed, err, {
          fallbackMessage: radarCopy.scan.toasts.tryAgain,
        });
      }
    });
    onScoredCountChange?.(null);
  }, [
    fleetCopy,
    meta.hasFleetData,
    onScanningChange,
    onScoredCountChange,
    radarCopy,
    router,
    toastCaptainError,
  ]);

  const exportCsv = useCallback(() => {
    const sorted = [...filteredRows].sort(
      (a, b) => (b.compositeScore ?? 0) - (a.compositeScore ?? 0),
    );
    const csv = radarRowsToCsv(sorted);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fleet-momentum-scan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(radarCopy.scan.toasts.exported, {
      description: radarCopy.scan.toasts.exportedDescription(sorted.length),
    });
  }, [filteredRows, radarCopy]);

  const clearPanelFilters = useCallback(() => {
    setSearch("");
    setAccountFilter("all");
    setAssetClassFilter("all");
    setSignalFilter("all");
  }, []);

  return (
    <div className="radar-toolbar-table-stack">
      <RadarScanToolbar
        search={search}
        onSearchChange={setSearch}
        searchComposition={radarSearch.compositionProps}
        accountFilter={accountFilter}
        onAccountFilterChange={setAccountFilter}
        assetClassFilter={assetClassFilter}
        onAssetClassFilterChange={setAssetClassFilter}
        signalFilter={signalFilter}
        onSignalFilterChange={setSignalFilter}
        accounts={accounts}
        filteredCount={filteredRows.length}
        totalCount={rows.length}
        pendingCount={meta.pendingCount}
        avgScore={meta.avgScore}
        lastScanAt={meta.lastScanAt}
        filtersExpanded={filtersExpanded}
        onToggleFilters={toggleFiltersExpanded}
        panelActiveCount={panelActiveCount}
        onClearPanelFilters={clearPanelFilters}
        filterSummary={filterSummary}
        scanning={scanning}
        onScan={() => void runScan()}
        onExportCsv={exportCsv}
        exportDisabled={!filteredRows.length}
        canScan={meta.hasFleetData}
      />

      <ul
        className="captain-mobile-only fleet-stagger space-y-0"
        aria-label={radarCopy.scan.mobileListAria}
      >
        {filteredRows.length === 0 ? (
          <li className="radar-empty-state px-4 py-10 text-center text-sm text-muted-foreground">
            {radarCopy.scan.noMatchFilters}
          </li>
        ) : (
          filteredRows.map((row) => {
            const pending = isRadarRowPending(row);
            return (
              <li key={`${row.accountId}-${row.symbol}`}>
                <MobileListCard
                  className={cn(
                    "fleet-mobile-card--calm",
                    pending && "radar-mobile-card--pending",
                  )}
                  onClick={() => openPosition(row)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 font-mono text-sm font-semibold">
                          {row.symbol}
                        </span>
                        {pending ? (
                          <span className="captain-type-meta text-muted-foreground">
                            {radarCopy.scan.pending}
                          </span>
                        ) : (
                          <MomentumBadge momentum={toMomentum(row)} />
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground/80">
                        {row.name ?? row.accountName}
                      </p>
                    </div>
                    {!pending ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          "mt-0.5 shrink-0 text-xs capitalize",
                          signalBadgeStyles(row.signal),
                        )}
                      >
                        {radarCopy.scan.signalLabel(row.signal ?? "neutral")}
                      </Badge>
                    ) : null}
                  </div>
                  {pending ? (
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {radarCopy.scan.formatPendingHistory(row.historyDays)}
                    </p>
                  ) : null}
                  {!pending ? (
                    <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 border-t border-border/30 pt-3">
                      <MobileStat
                        label={radarCopy.scan.mobileStats.score}
                        value={
                          row.compositeScore != null
                            ? Math.round(row.compositeScore)
                            : "—"
                        }
                        valueClassName="text-[var(--captain-gold)]"
                      />
                      <MobileStat
                        label={radarCopy.scan.mobileStats.rsi}
                        value={fmtNum(row.rsi14, 0)}
                        align="center"
                      />
                      <MobileStat
                        label={radarCopy.scan.mobileStats.value}
                        value={money(row.marketValue ?? 0)}
                        align="right"
                      />
                    </div>
                  ) : null}
                </MobileListCard>
              </li>
            );
          })
        )}
      </ul>

      <div className="captain-desktop-only fleet-table-shell fleet-table-shell--calm overflow-x-auto rounded-none">
        <Table className="min-w-[1100px]">
          <TableHeader className="sticky top-0 z-10 bg-background/95 backdrop-blur-sm">
            {table.getHeaderGroups().map((hg) => (
              <TableRow
                key={hg.id}
                className="border-border/30 hover:bg-transparent"
              >
                {hg.headers.map((header) => (
                  <SortableTableHead
                    key={header.id}
                    header={header}
                    trailing={
                      header.column.id === "compositeScore" ? (
                        <RadarScoreColumnHelp copy={radarCopy} />
                      ) : undefined
                    }
                  />
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  tabIndex={0}
                  className={cn(
                    "fleet-row fleet-row--calm cursor-pointer border-border/20",
                    isRadarRowPending(row.original)
                      ? "radar-row--pending h-auto min-h-11"
                      : "h-9",
                  )}
                  onClick={() => openPosition(row.original)}
                  onKeyDown={(e) =>
                    positionRowKeyboard(e, () => openPosition(row.original))
                  }
                  aria-label={radarCopy.scan.viewInFleetAria(
                    row.original.symbol,
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="py-2 text-sm">
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center text-muted-foreground"
                >
                  {radarCopy.scan.noMatchFilters}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function RadarScoreColumnHelp({ copy }: { copy: RadarCopy }) {
  return (
    <CaptainHelpInfotip
      ariaLabel={copy.scan.scoreColumnTooltipAria}
      help={copy.scan.scoreColumnTooltip}
      triggerClassName={cn(
        "size-4 text-muted-foreground/65 hover:bg-muted/50 hover:text-muted-foreground",
        "focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40",
      )}
      iconClassName="size-2.5"
      contentClassName="max-w-[240px]"
      align="end"
    />
  );
}
