"use client";

import { Columns3, FileSpreadsheet, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import {
  AccountFilterChips,
  type AccountFilterOption,
} from "@/components/captain/account-filter-chips";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import {
  ClosedMobileCard,
  columnSortKey,
  isNumericColumn,
  pnlClass,
  renderDataCell,
  sortValue,
} from "@/components/captain/reports/closed-positions-table-cells";
import { useRegisterReportsExport } from "@/components/captain/reports/reports-export-host";
import {
  TableSortHead,
  toggleTableSort,
} from "@/components/captain/table-sort-head";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import { usePnlVisualBarsEnabled } from "@/hooks/use-session-preferences";
import { closedRowsToCsv, downloadCsv } from "@/lib/captain/core/csv-export";
import { computeMaxAbsPnl } from "@/lib/captain/core/pnl-bar-shared";
import { CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
  CAPTAIN_FILTER_CHIP_ACTIVE_CLASS,
  CAPTAIN_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import { loadClosedReportPdf } from "@/lib/captain/reports/closed-report-pdf-lazy";
import {
  CLOSED_COLUMN_PRESET_COLUMNS,
  CLOSED_COLUMN_PRESET_KEYS,
  CLOSED_SORT_DEFAULT_DESC,
  CLOSED_TABLE_MIN_WIDTH,
  type ClosedColumnPreset,
  type ClosedSortKey,
  readClosedColumnPreset,
  writeClosedColumnPreset,
} from "@/lib/captain/reports/closed-table-shared";
import { closedReportPdfLabelsFromCopy } from "@/lib/captain/reports/pdf/report-pdf-labels-from-copy";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import {
  REPORTS_MOBILE_LIST_CLASS,
  REPORTS_ROW_BASE_CLASS,
  REPORTS_TABLE_SHELL_CLASS,
} from "@/lib/captain/reports/reports-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const ClosedRoundChartSheet = dynamic(
  () =>
    import("@/components/captain/reports/closed-round-chart-sheet").then(
      (m) => m.ClosedRoundChartSheet,
    ),
  { ssr: false },
);

type ClosedPositionsTableProps = {
  rows: ClosedPositionRow[];
  defaultYear: number;
  years: number[];
  accounts: AccountFilterOption[];
  baseCurrency?: string;
};

export function ClosedPositionsTable({
  rows,
  defaultYear,
  years,
  accounts,
  baseCurrency = "EUR",
}: ClosedPositionsTableProps) {
  const { money, signed } = useFormatBaseMoney();
  const copy = useReportsCopy();
  const { locale } = useCaptainLocale();
  const pdfLabels = useMemo(() => closedReportPdfLabelsFromCopy(copy), [copy]);
  const [year, setYear] = useState(defaultYear);
  const [accountId, setAccountId] = useState("all");
  const [sortKey, setSortKey] = useState<ClosedSortKey>("closeDate");
  const [sortDesc, setSortDesc] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [columnPreset, setColumnPreset] = useState<ClosedColumnPreset>(
    () => readClosedColumnPreset() ?? "standard",
  );
  const [pnlBarsEnabled] = usePnlVisualBarsEnabled();
  const [chartRow, setChartRow] = useState<ClosedPositionRow | null>(null);

  const visibleColumns = CLOSED_COLUMN_PRESET_COLUMNS[columnPreset];

  const accountsForYear = useMemo(() => {
    const yearRows = rows.filter((row) =>
      row.closeDate.startsWith(String(year)),
    );
    const counts = new Map<string, number>();
    for (const row of yearRows) {
      counts.set(row.accountId, (counts.get(row.accountId) ?? 0) + 1);
    }
    return accounts
      .map((account) => ({
        ...account,
        count: counts.get(account.id) ?? 0,
      }))
      .filter((account) => account.count > 0);
  }, [accounts, rows, year]);

  const activeAccountId = useMemo(() => {
    if (accountId === "all") return "all";
    return accountsForYear.some((account) => account.id === accountId)
      ? accountId
      : "all";
  }, [accountId, accountsForYear]);

  const yearAccountFiltered = useMemo(() => {
    return rows.filter((row) => {
      if (!row.closeDate.startsWith(String(year))) return false;
      if (activeAccountId !== "all" && row.accountId !== activeAccountId) {
        return false;
      }
      return true;
    });
  }, [rows, year, activeAccountId]);

  const sorted = useMemo(() => {
    const next = [...yearAccountFiltered];
    next.sort((a, b) => {
      const dir = sortDesc ? -1 : 1;
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      if (typeof av === "string" && typeof bv === "string") {
        return dir * av.localeCompare(bv);
      }
      return dir * (Number(av) - Number(bv));
    });
    return next;
  }, [yearAccountFiltered, sortKey, sortDesc]);

  const maxGrossPnlAbs = useMemo(
    () => computeMaxAbsPnl(sorted.map((row) => row.realizedPnl)),
    [sorted],
  );
  const maxNetPnlAbs = useMemo(
    () => computeMaxAbsPnl(sorted.map((row) => row.netPnlEur)),
    [sorted],
  );

  const footerTotals = useMemo(() => {
    return sorted.reduce(
      (acc, row) => {
        acc.grossPnl += row.realizedPnl ?? 0;
        acc.netPnl += row.netPnlEur;
        acc.dividends += row.dividendsNetEur;
        acc.fees += row.feesTotal;
        return acc;
      },
      { grossPnl: 0, netPnl: 0, dividends: 0, fees: 0 },
    );
  }, [sorted]);

  function toggleSort(key: ClosedSortKey) {
    toggleTableSort(
      key,
      sortKey,
      sortDesc,
      setSortKey,
      setSortDesc,
      CLOSED_SORT_DEFAULT_DESC,
    );
  }

  function selectPreset(preset: ClosedColumnPreset) {
    setColumnPreset(preset);
    writeClosedColumnPreset(preset);
  }

  const exportCsv = useCallback(() => {
    if (sorted.length === 0) {
      toast.error(copy.closed.toasts.nothingToExport);
      return;
    }
    downloadCsv(
      `closed-positions-${year}.csv`,
      closedRowsToCsv(
        sorted.map((row) => ({
          name: row.name,
          symbol: row.symbol,
          accountName: row.accountName,
          closeDate: row.closeDate,
          openDate: row.openDate,
          sharesTotal: row.sharesTotal,
          avgCostPerShare: row.avgCostPerShare,
          avgSellPricePerShare: row.avgSellPricePerShare,
          pnlPerShare: row.pnlPerShare,
          costBasis: row.costBasis,
          feesTotal: row.feesTotal,
          tradeTaxTotal: row.tradeTaxTotal,
          proceeds: row.proceeds,
          realizedPnl: row.realizedPnl,
          realizedPct: row.realizedPct,
          netPnlEur: row.netPnlEur,
          dividendsNetEur: row.dividendsNetEur,
          dividendTaxTotal: row.dividendTaxTotal,
          dividendYieldPct: row.dividendYieldPct,
          holdingDays: row.holdingDays,
        })),
      ),
    );
    toast.success(copy.closed.toasts.exported(sorted.length));
  }, [copy.closed.toasts, sorted, year]);

  const exportPdf = useCallback(async () => {
    if (sorted.length === 0) {
      toast.error(copy.closed.toasts.nothingToExport);
      return;
    }
    await withBusy(setExportingPdf, async () => {
      try {
        const { exportClosedReportPdf } = await loadClosedReportPdf();
        const result = await exportClosedReportPdf({
          rows: sorted,
          year,
          locale,
          baseCurrency,
          labels: pdfLabels,
        });
        const toastMsg = reportPdfToastForResult(result, {
          nothingToExport: copy.closed.toasts.nothingToExport,
          pdfDownloaded: copy.closed.toasts.pdfDownloaded,
          pdfFailed: copy.closed.toasts.pdfFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else toast.error(toastMsg.message);
      } catch {
        toast.error(copy.closed.toasts.pdfFailed);
      }
    });
  }, [baseCurrency, copy.closed.toasts, locale, pdfLabels, sorted, year]);

  useRegisterReportsExport({
    testIdPrefix: "closed",
    menuAria: copy.closed.exportAria,
    exportingPdf,
    exportEnabled: sorted.length > 0,
    onExportCsv: exportCsv,
    onExportPdf: () => {
      void exportPdf();
    },
  });

  if (rows.length === 0) {
    return (
      <CaptainEmptyState
        picture={<Illustration name="no-reports" />}
        title={copy.closed.emptyTitle}
        description={copy.closed.emptyDescription}
      >
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={<Link href="/import" />}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {copy.closed.emptyImportLink}
        </Button>
        <Button
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          render={<Link href="/log" />}
        >
          <Plus className="size-3.5" aria-hidden />
          {copy.closed.emptyLogbookLink}
        </Button>
      </CaptainEmptyState>
    );
  }

  const yearOptions = years.length > 0 ? years : [defaultYear];

  return (
    <div className="reports-toolbar-table-stack">
      <div className="reports-page-toolbar flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="captain-scroll-hint flex flex-wrap gap-1">
            {yearOptions.map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setYear(y)}
                className={cn(
                  "captain-filter-chip rounded-md px-3 py-2 font-medium transition-colors md:px-2.5 md:py-1",
                  year === y
                    ? CAPTAIN_FILTER_CHIP_ACTIVE_CLASS
                    : CAPTAIN_FILTER_CHIP_IDLE_CLASS,
                )}
                aria-pressed={year === y}
              >
                {y}
              </button>
            ))}
          </div>
          <AccountFilterChips
            accounts={accountsForYear}
            value={activeAccountId}
            onChange={setAccountId}
            totalCount={yearAccountFiltered.length}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:ml-auto lg:justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger
              type="button"
              className={cn(
                CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS,
                "captain-touch",
              )}
              aria-label={copy.common.columnPresetAria}
              title={copy.closed.presetLabel(columnPreset)}
            >
              <Columns3 className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{copy.common.columns}</DropdownMenuLabel>
                {CLOSED_COLUMN_PRESET_KEYS.map((preset) => (
                  <DropdownMenuItem
                    key={preset}
                    onClick={() => selectPreset(preset)}
                    className={cn(
                      columnPreset === preset && "bg-[var(--captain-gold)]/10",
                    )}
                  >
                    {copy.closed.presetLabel(preset)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <ul
        className={REPORTS_MOBILE_LIST_CLASS}
        aria-label={copy.closed.mobileListAria}
      >
        {sorted.length === 0 ? (
          <li className="rounded-xl border border-dashed border-border/70 px-4 py-8 text-center text-sm text-muted-foreground">
            {copy.closed.noMatch(year)}
          </li>
        ) : (
          sorted.map((row) => (
            <li key={row.id}>
              <ClosedMobileCard row={row} onViewPath={setChartRow} />
            </li>
          ))
        )}
      </ul>

      <div
        className={cn(
          REPORTS_TABLE_SHELL_CLASS,
          "max-h-[min(70vh,720px)] overflow-x-auto overflow-y-auto",
        )}
      >
        <Table style={{ minWidth: CLOSED_TABLE_MIN_WIDTH[columnPreset] }}>
          <TableHeader className="sticky top-0 z-20">
            <TableRow className="hover:bg-transparent">
              {visibleColumns.map((column, index) => {
                const sortable = columnSortKey(column);
                const alignRight = isNumericColumn(column);
                const sticky =
                  column === "holding"
                    ? "sticky left-0 z-30 bg-[var(--fleet-surface)]/95 after:pointer-events-none after:absolute after:top-0 after:right-0 after:h-full after:w-px after:bg-border/60"
                    : undefined;
                if (sortable) {
                  return (
                    <TableSortHead
                      key={column}
                      label={copy.closed.columnLabel(column)}
                      active={sortKey === sortable}
                      desc={sortDesc}
                      align={alignRight ? "right" : "left"}
                      className={sticky}
                      onClick={() => toggleSort(sortable)}
                    />
                  );
                }
                return (
                  <TableHead
                    key={column}
                    className={cn(
                      "h-9 px-2 captain-type-label text-muted-foreground",
                      alignRight && "text-right",
                      sticky,
                      index === 0 && "pl-3",
                    )}
                  >
                    {copy.closed.columnLabel(column)}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={visibleColumns.length}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  {copy.closed.noMatch(year)}
                </TableCell>
              </TableRow>
            ) : (
              sorted.map((row) => (
                <TableRow
                  key={row.id}
                  tabIndex={0}
                  aria-label={copy.closed.chart.viewPathAria(
                    row.name?.trim() || row.symbol,
                  )}
                  className={cn(REPORTS_ROW_BASE_CLASS, "group cursor-pointer")}
                  onClick={(event) => {
                    const target = event.target;
                    if (
                      target instanceof Element &&
                      target.closest("a, button")
                    ) {
                      return;
                    }
                    setChartRow(row);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    const target = event.target;
                    if (
                      target instanceof Element &&
                      target.closest("a, button")
                    ) {
                      return;
                    }
                    event.preventDefault();
                    setChartRow(row);
                  }}
                >
                  {visibleColumns.map((column) => {
                    const alignRight = isNumericColumn(column);
                    const sticky =
                      column === "holding"
                        ? "sticky left-0 z-10 bg-[var(--fleet-surface)] group-hover:bg-[var(--fleet-row-hover)] after:pointer-events-none after:absolute after:top-0 after:right-0 after:h-full after:w-px after:bg-border/40"
                        : undefined;
                    return (
                      <TableCell
                        key={column}
                        className={cn(
                          sticky,
                          alignRight && "text-right",
                          column === "grossPnl" || column === "netPnl"
                            ? "min-w-[9.25rem]"
                            : undefined,
                        )}
                      >
                        <div
                          className={cn(
                            alignRight && "flex justify-end",
                            column === "holding" && "pl-1",
                          )}
                        >
                          {renderDataCell(column, row, {
                            maxGrossPnlAbs,
                            maxNetPnlAbs,
                            pnlBarsEnabled,
                            pnlBarLabels: copy.closed.pnlBar,
                            logbookAria: copy.closed.logbookAria(
                              row.name ?? row.symbol,
                              row.symbol,
                            ),
                            holdingColumnVisible:
                              visibleColumns.includes("holding"),
                            money,
                            signed,
                          })}
                        </div>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
          {sorted.length > 0 ? (
            <TableFooter className="sticky bottom-0 z-10 bg-[var(--fleet-surface-deep)]/95 backdrop-blur-sm">
              <TableRow className="hover:bg-transparent">
                {visibleColumns.map((column, index) => {
                  if (index === 0) {
                    return (
                      <TableCell
                        key={column}
                        className="sticky left-0 z-10 bg-[var(--fleet-surface-deep)]/95 font-medium"
                      >
                        {copy.common.totals(sorted.length)}
                      </TableCell>
                    );
                  }
                  if (column === "grossPnl") {
                    return (
                      <TableCell
                        key={column}
                        className={cn(
                          "text-right font-mono text-sm font-semibold tabular-nums",
                          pnlClass(footerTotals.grossPnl),
                        )}
                      >
                        <FormattedAmount text={signed(footerTotals.grossPnl)} />
                      </TableCell>
                    );
                  }
                  if (column === "netPnl") {
                    return (
                      <TableCell
                        key={column}
                        className={cn(
                          "text-right font-mono text-sm font-semibold tabular-nums",
                          pnlClass(footerTotals.netPnl),
                        )}
                      >
                        <FormattedAmount text={signed(footerTotals.netPnl)} />
                      </TableCell>
                    );
                  }
                  if (column === "dividendsNet") {
                    return (
                      <TableCell
                        key={column}
                        className="text-right font-mono text-sm font-semibold tabular-nums text-[var(--captain-gold)]"
                      >
                        <FormattedAmount text={money(footerTotals.dividends)} />
                      </TableCell>
                    );
                  }
                  if (column === "feesTotal") {
                    return (
                      <TableCell
                        key={column}
                        className="text-right font-mono text-sm tabular-nums text-muted-foreground"
                      >
                        <FormattedAmount text={money(footerTotals.fees)} />
                      </TableCell>
                    );
                  }
                  return <TableCell key={column} />;
                })}
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
      <ClosedRoundChartSheet
        row={chartRow}
        open={chartRow != null}
        onOpenChange={(next) => {
          if (!next) setChartRow(null);
        }}
      />
    </div>
  );
}
