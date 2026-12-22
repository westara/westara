"use client";

import { Columns3, FileSpreadsheet, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import {
  AccountFilterChips,
  type AccountFilterOption,
} from "@/components/captain/account-filter-chips";
import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { KpiCard } from "@/components/captain/kpi-card";
import {
  MobileListCard,
  MobileStat,
} from "@/components/captain/mobile-list-card";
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
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { Input } from "@/components/ui/input";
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
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import { dividendsRowsToCsv, downloadCsv } from "@/lib/captain/core/csv-export";
import { formatDate, formatPctValue } from "@/lib/captain/core/formatters";
import {
  CAPTAIN_SEARCH_INPUT_PROPS,
  CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS,
  CAPTAIN_TOOLBAR_SEARCH_INPUT_CLASS,
} from "@/lib/captain/core/toolbar-ui-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
  CAPTAIN_FILTER_CHIP_ACTIVE_CLASS,
  CAPTAIN_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import {
  buildFleetPositionHref,
  fleetPnlClass,
} from "@/lib/captain/fleet/fleet-shared";
import { loadDividendsReportPdf } from "@/lib/captain/reports/dividends-report-pdf-lazy";
import type {
  DividendReportTotals,
  DividendRow,
  DividendYearSummary,
} from "@/lib/captain/reports/dividends-shared";
import {
  DIVIDEND_COLUMN_PRESET_COLUMNS,
  DIVIDEND_COLUMN_PRESET_KEYS,
  DIVIDEND_SORT_DEFAULT_DESC,
  DIVIDEND_TABLE_MIN_WIDTH,
  type DividendColumnPreset,
  type DividendSortKey,
  type DividendTableColumnId,
  readDividendColumnPreset,
  writeDividendColumnPreset,
} from "@/lib/captain/reports/dividends-table-shared";
import { dividendsReportPdfLabelsFromCopy } from "@/lib/captain/reports/pdf/report-pdf-labels-from-copy";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import {
  REPORTS_AUM_KPI_CARD_CLASS,
  REPORTS_AUM_KPI_STRIP_CLASS,
  REPORTS_MOBILE_ITEM_CLASS,
  REPORTS_MOBILE_LIST_CLASS,
  REPORTS_MOBILE_ROW_CLASS,
  REPORTS_ROW_BASE_CLASS,
  REPORTS_SUMMARY_TABLE_SHELL_CLASS,
  REPORTS_TABLE_SHELL_CLASS,
} from "@/lib/captain/reports/reports-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type DividendsReportPanelProps = {
  rows: DividendRow[];
  yearSummaries: DividendYearSummary[];
  baseCurrency?: string;
  totals: DividendReportTotals;
  defaultYear: number;
  accounts: AccountFilterOption[];
};

function rowMatchesSearch(row: DividendRow, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    row.symbol.toLowerCase().includes(q) ||
    (row.name?.toLowerCase().includes(q) ?? false) ||
    row.accountName.toLowerCase().includes(q)
  );
}

function sortValue(row: DividendRow, key: DividendSortKey): number | string {
  switch (key) {
    case "name":
      return row.name ?? row.symbol;
    case "symbol":
      return row.symbol;
    case "accountName":
      return row.accountName;
    case "grossEur":
      return row.amountEur;
    case "withholdingTax":
      return row.withholdingTax;
    case "netEur":
      return row.netEur;
    default:
      return row.paymentDate;
  }
}

function columnSortKey(column: DividendTableColumnId): DividendSortKey | null {
  switch (column) {
    case "holding":
      return "name";
    case "symbol":
      return "symbol";
    case "account":
      return "accountName";
    case "paymentDate":
      return "paymentDate";
    case "grossEur":
      return "grossEur";
    case "withholdingTax":
      return "withholdingTax";
    case "netEur":
      return "netEur";
    default:
      return null;
  }
}

function HoldingCell({ row }: { row: DividendRow }) {
  return (
    <div className="min-w-[9rem] max-w-[12rem]">
      <p className="truncate text-sm font-medium leading-tight">
        {row.name ?? row.symbol}
      </p>
      <Link
        href={buildFleetPositionHref({
          symbol: row.symbol,
          accountId: row.accountId,
        })}
        className="font-mono text-sm text-[var(--captain-gold)] underline-offset-2 hover:underline"
      >
        {row.symbol}
      </Link>
    </div>
  );
}

function DividendYearMobileCard({
  summary,
  selected,
  onSelect,
}: {
  summary: DividendYearSummary;
  selected: boolean;
  onSelect: () => void;
}) {
  const copy = useReportsCopy();
  const { money } = useFormatBaseMoney();

  return (
    <MobileListCard className={REPORTS_MOBILE_ITEM_CLASS}>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={cn(REPORTS_MOBILE_ROW_CLASS, selected && "bg-muted/40")}
      >
        <span className="flex items-baseline gap-2">
          <span className="text-base font-semibold tabular-nums">
            {summary.year}
          </span>
          <span
            className={cn(
              "ml-auto shrink-0 whitespace-nowrap font-mono text-base font-medium tabular-nums",
              fleetPnlClass(summary.netEur),
            )}
          >
            <FormattedAmount text={money(summary.netEur)} />
          </span>
        </span>
        <span className="captain-type-meta mt-0.5 block text-pretty text-muted-foreground">
          {copy.dividends.summary.payments}{" "}
          <span className="font-mono tabular-nums">{summary.count}</span>
          {" · "}
          {copy.dividends.summary.gross}{" "}
          <span className="font-mono tabular-nums">
            <FormattedNumericText text={money(summary.grossEur)} />
          </span>
          {" · "}
          {copy.dividends.summary.withholding}{" "}
          <span className="font-mono tabular-nums">
            <FormattedNumericText
              text={
                summary.withholdingEur > 0 ? money(summary.withholdingEur) : "—"
              }
            />
          </span>
        </span>
      </button>
    </MobileListCard>
  );
}

function DividendMobileCard({ row }: { row: DividendRow }) {
  const copy = useReportsCopy();
  const { money } = useFormatBaseMoney();
  const [expanded, setExpanded] = useState(false);
  const positionHref = buildFleetPositionHref({
    symbol: row.symbol,
    accountId: row.accountId,
  });

  return (
    <MobileListCard className={REPORTS_MOBILE_ITEM_CLASS}>
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        className={REPORTS_MOBILE_ROW_CLASS}
        aria-expanded={expanded}
      >
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 truncate text-base font-semibold text-foreground">
            {row.name ?? row.symbol}
          </span>
          <span
            className={cn(
              "ml-auto shrink-0 whitespace-nowrap font-mono text-base font-medium tabular-nums",
              fleetPnlClass(row.netEur),
            )}
          >
            <FormattedAmount text={money(row.netEur)} />
          </span>
        </span>
        <span className="captain-type-meta mt-0.5 block text-pretty text-muted-foreground">
          <FormattedDate text={formatDate(row.paymentDate)} />
          {" · "}
          {row.accountName}
          {" · "}
          {copy.common.gross}{" "}
          <span className="font-mono tabular-nums">
            <FormattedNumericText text={money(row.amountEur)} />
          </span>
          {" · "}
          {copy.common.withholding}{" "}
          <span className="font-mono tabular-nums">
            <FormattedNumericText
              text={row.withholdingTax > 0 ? money(row.withholdingTax) : "—"}
            />
          </span>
        </span>
      </button>
      {expanded ? (
        <div className="grid grid-cols-2 gap-2 border-t border-border/40 px-3 py-2">
          <MobileStat
            label={copy.dividends.mobile.currency}
            value={row.currency}
          />
          <MobileStat
            label={copy.dividends.mobile.source}
            value={copy.dividends.sourceLabel(row.source)}
            align="right"
          />
          {row.notes ? (
            <div className="col-span-2">
              <MobileStat
                label={copy.dividends.mobile.notes}
                value={row.notes}
              />
            </div>
          ) : null}
          <Link
            href={positionHref}
            className="captain-touch col-span-2 mt-1 flex min-h-11 items-center captain-type-meta text-foreground underline-offset-2 hover:underline"
          >
            {row.symbol}
          </Link>
        </div>
      ) : null}
    </MobileListCard>
  );
}

function renderDataCell(
  column: DividendTableColumnId,
  row: DividendRow,
  sourceLabel: (source: DividendRow["source"]) => string,
  money: (value: number, precise?: boolean) => string,
) {
  switch (column) {
    case "holding":
      return <HoldingCell row={row} />;
    case "symbol":
      return (
        <Link
          href={buildFleetPositionHref({
            symbol: row.symbol,
            accountId: row.accountId,
          })}
          className="font-mono text-sm font-medium text-[var(--captain-gold)] underline-offset-2 hover:underline"
        >
          {row.symbol}
        </Link>
      );
    case "account":
      return (
        <div className="flex min-w-0 items-center gap-2">
          <AccountTypeGlyph type={row.accountType} />
          <span className="truncate text-sm">{row.accountName}</span>
        </div>
      );
    case "paymentDate":
      return (
        <span className="whitespace-nowrap font-mono text-sm tabular-nums">
          <FormattedDate text={formatDate(row.paymentDate)} />
        </span>
      );
    case "grossEur":
      return (
        <span className="font-mono text-sm tabular-nums">
          <FormattedAmount text={money(row.amountEur)} />
        </span>
      );
    case "withholdingTax":
      return (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          {row.withholdingTax > 0 ? (
            <FormattedAmount text={money(row.withholdingTax)} />
          ) : (
            "—"
          )}
        </span>
      );
    case "netEur":
      return (
        <span className="font-mono text-sm font-medium tabular-nums text-[var(--captain-gold)]">
          <FormattedAmount text={money(row.netEur)} />
        </span>
      );
    case "currency":
      return <span className="font-mono text-sm">{row.currency}</span>;
    case "source":
      return (
        <span className="text-xs text-muted-foreground">
          {sourceLabel(row.source)}
        </span>
      );
    case "notes":
      return (
        <span className="block max-w-[14rem] truncate text-xs text-muted-foreground">
          {row.notes ?? "—"}
        </span>
      );
    default:
      return null;
  }
}

export function DividendsReportPanel({
  rows,
  yearSummaries,
  totals,
  defaultYear,
  accounts,
  baseCurrency = "EUR",
}: DividendsReportPanelProps) {
  const { money } = useFormatBaseMoney();
  const copy = useReportsCopy();
  const { locale } = useCaptainLocale();
  const pdfLabels = useMemo(
    () => dividendsReportPdfLabelsFromCopy(copy),
    [copy],
  );
  const [year, setYear] = useState(defaultYear);
  const [accountId, setAccountId] = useState("all");
  const [search, setSearch] = useState("");
  const dividendSearch = useCaptainSearchQuery(search, { onDraft: setSearch });
  const [sortKey, setSortKey] = useState<DividendSortKey>("paymentDate");
  const [sortDesc, setSortDesc] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [columnPreset, setColumnPreset] = useState<DividendColumnPreset>(
    () => readDividendColumnPreset() ?? "standard",
  );

  const visibleColumns = DIVIDEND_COLUMN_PRESET_COLUMNS[columnPreset];
  const yearOptions = useMemo(
    () => yearSummaries.map((summary) => summary.year),
    [yearSummaries],
  );

  const accountsForYear = useMemo(() => {
    const yearRows = rows.filter((row) =>
      row.paymentDate.startsWith(String(year)),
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
      if (!row.paymentDate.startsWith(String(year))) return false;
      if (activeAccountId !== "all" && row.accountId !== activeAccountId) {
        return false;
      }
      return true;
    });
  }, [rows, year, activeAccountId]);

  const filtered = useMemo(() => {
    return yearAccountFiltered.filter((row) =>
      rowMatchesSearch(row, dividendSearch.deferredQuery),
    );
  }, [yearAccountFiltered, dividendSearch.deferredQuery]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      const dir = sortDesc ? -1 : 1;
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      if (typeof av === "string" && typeof bv === "string") {
        return dir * av.localeCompare(bv);
      }
      return dir * (Number(av) - Number(bv));
    });
    return copy;
  }, [filtered, sortKey, sortDesc]);

  const footerTotals = useMemo(() => {
    return sorted.reduce(
      (acc, row) => {
        acc.grossEur += row.amountEur;
        acc.withholdingEur += row.withholdingTax;
        acc.netEur += row.netEur;
        return acc;
      },
      { grossEur: 0, withholdingEur: 0, netEur: 0 },
    );
  }, [sorted]);

  function toggleSort(key: DividendSortKey) {
    toggleTableSort(
      key,
      sortKey,
      sortDesc,
      setSortKey,
      setSortDesc,
      DIVIDEND_SORT_DEFAULT_DESC,
    );
  }

  function selectPreset(preset: DividendColumnPreset) {
    setColumnPreset(preset);
    writeDividendColumnPreset(preset);
  }

  const exportCsv = useCallback(() => {
    if (sorted.length === 0) {
      toast.error(copy.dividends.toasts.nothingToExport);
      return;
    }
    downloadCsv(
      `dividends-${year}.csv`,
      dividendsRowsToCsv(
        sorted.map((row) => ({
          name: row.name,
          symbol: row.symbol,
          accountName: row.accountName,
          paymentDate: row.paymentDate,
          grossEur: row.amountEur,
          withholdingTax: row.withholdingTax,
          netEur: row.netEur,
          source: row.source,
        })),
      ),
    );
    toast.success(copy.dividends.toasts.exported(sorted.length));
  }, [copy.dividends.toasts, sorted, year]);

  const exportPdf = useCallback(async () => {
    if (sorted.length === 0) {
      toast.error(copy.dividends.toasts.nothingToExport);
      return;
    }
    await withBusy(setExportingPdf, async () => {
      try {
        const { exportDividendsReportPdf } = await loadDividendsReportPdf();
        const result = await exportDividendsReportPdf({
          rows: sorted,
          year,
          locale,
          baseCurrency,
          labels: pdfLabels,
        });
        const toastMsg = reportPdfToastForResult(result, {
          nothingToExport: copy.dividends.toasts.nothingToExport,
          pdfDownloaded: copy.dividends.toasts.pdfDownloaded,
          pdfFailed: copy.dividends.toasts.pdfFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else toast.error(toastMsg.message);
      } catch {
        toast.error(copy.dividends.toasts.pdfFailed);
      }
    });
  }, [baseCurrency, copy.dividends.toasts, locale, pdfLabels, sorted, year]);

  useRegisterReportsExport({
    testIdPrefix: "dividends",
    menuAria: copy.dividends.exportAria,
    exportingPdf,
    exportEnabled: sorted.length > 0,
    onExportCsv: exportCsv,
    onExportPdf: () => {
      void exportPdf();
    },
  });

  if (rows.length === 0) {
    // Same CTA rhythm as Positionen: gold Import first, then log outline.
    return (
      <CaptainEmptyState
        picture={<Illustration name="no-reports" />}
        title={copy.dividends.empty.title}
        description={copy.dividends.empty.description}
      >
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={<Link href="/import" />}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {copy.dividends.empty.importLink}
        </Button>
        <Button
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          render={<Link href="/log" />}
        >
          <Plus className="size-3.5" aria-hidden />
          {copy.dividends.empty.logbookLink}
        </Button>
      </CaptainEmptyState>
    );
  }

  const topPayerHint = totals.topPayer
    ? copy.dividends.kpi.topPayerHint(
        money(totals.topPayer.netEur),
        totals.topPayer.count,
      )
    : copy.dividends.kpi.noYtdPayments;

  return (
    <div className="reports-toolbar-table-stack">
      <div className={REPORTS_AUM_KPI_STRIP_CLASS}>
        <KpiCard
          label={copy.dividends.kpi.ytdNet(totals.ytdYear)}
          value={money(totals.ytd.netEur)}
          hint={copy.dividends.kpi.paymentCountHint(totals.ytd.count)}
          accent
          density="bridge"
          className={REPORTS_AUM_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.dividends.kpi.ytdGross(totals.ytdYear)}
          value={money(totals.ytd.grossEur)}
          hint={copy.dividends.kpi.beforeWithholding}
          density="bridge"
          className={REPORTS_AUM_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.dividends.kpi.ytdWithholding}
          value={money(totals.ytd.withholdingEur)}
          hint={
            totals.ytd.withholdingPct != null
              ? copy.dividends.kpi.ofGross(
                  formatPctValue(totals.ytd.withholdingPct),
                )
              : copy.dividends.kpi.taxWithheldAtSource
          }
          density="bridge"
          className={REPORTS_AUM_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.dividends.kpi.topPayer}
          value={totals.topPayer?.symbol ?? "—"}
          hint={topPayerHint}
          density="bridge"
          className={REPORTS_AUM_KPI_CARD_CLASS}
        />
      </div>

      <ul className="grid gap-2 md:hidden">
        {yearSummaries.map((summary) => (
          <li key={summary.year}>
            <DividendYearMobileCard
              summary={summary}
              selected={year === summary.year}
              onSelect={() => setYear(summary.year)}
            />
          </li>
        ))}
      </ul>

      <div
        className={cn(
          REPORTS_SUMMARY_TABLE_SHELL_CLASS,
          "captain-desktop-only",
        )}
      >
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className="text-left captain-type-label text-muted-foreground">
              <th className="px-4 py-3">{copy.dividends.summary.year}</th>
              <th className="px-4 py-3 text-right">
                {copy.dividends.summary.payments}
              </th>
              <th className="px-4 py-3 text-right">
                {copy.dividends.summary.gross}
              </th>
              <th className="px-4 py-3 text-right">
                {copy.dividends.summary.withholding}
              </th>
              <th className="px-4 py-3 text-right">
                {copy.dividends.summary.net}
              </th>
              <th className="hidden px-4 py-3 text-right lg:table-cell">
                {copy.dividends.summary.topSymbol}
              </th>
            </tr>
          </thead>
          <tbody>
            {yearSummaries.map((summary) => (
              <tr
                key={summary.year}
                className={cn(
                  REPORTS_ROW_BASE_CLASS,
                  year === summary.year && "fleet-row--highlighted",
                )}
              >
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setYear(summary.year)}
                    aria-pressed={year === summary.year}
                    className="font-[family-name:var(--font-captain-display)] text-left text-sm font-semibold transition-colors hover:text-[var(--captain-gold)]"
                  >
                    {summary.year}
                  </button>
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {summary.count}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  <FormattedAmount text={money(summary.grossEur)} />
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                  {summary.withholdingEur > 0 ? (
                    <FormattedAmount text={money(summary.withholdingEur)} />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-[var(--captain-gold)]">
                  <FormattedAmount text={money(summary.netEur)} />
                </td>
                <td className="hidden px-4 py-3 text-right font-mono text-sm tabular-nums text-muted-foreground lg:table-cell">
                  {summary.topSymbol ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="reports-panel space-y-3">
        <div className="reports-page-toolbar flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="captain-scroll-hint flex flex-wrap gap-1">
              {(yearOptions.length > 0 ? yearOptions : [defaultYear]).map(
                (y) => (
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
                ),
              )}
            </div>
            <AccountFilterChips
              accounts={accountsForYear}
              value={activeAccountId}
              onChange={setAccountId}
              totalCount={yearAccountFiltered.length}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:ml-auto lg:justify-end">
            <div className="relative min-w-[10rem] flex-1 sm:max-w-[14rem]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground/55"
                aria-hidden
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={copy.common.searchPlaceholder}
                className={cn(
                  CAPTAIN_TOOLBAR_SEARCH_INPUT_CLASS,
                  "captain-search-input",
                )}
                aria-label={copy.dividends.searchAria}
                {...CAPTAIN_SEARCH_INPUT_PROPS}
                {...dividendSearch.compositionProps}
              />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger
                type="button"
                className={cn(
                  CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS,
                  "captain-touch",
                )}
                aria-label={copy.common.columnPresetAria}
                title={copy.dividends.presetLabel(columnPreset)}
              >
                <Columns3 className="size-4" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{copy.common.columns}</DropdownMenuLabel>
                  {DIVIDEND_COLUMN_PRESET_KEYS.map((preset) => (
                    <DropdownMenuItem
                      key={preset}
                      onClick={() => selectPreset(preset)}
                      className={cn(
                        columnPreset === preset &&
                          "bg-[var(--captain-gold)]/10",
                      )}
                    >
                      {copy.dividends.presetLabel(preset)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <ul
          className={REPORTS_MOBILE_LIST_CLASS}
          aria-label={copy.dividends.mobileListAria}
        >
          {sorted.length === 0 ? (
            <li className="rounded-xl border border-dashed border-border/70 px-4 py-8 text-center text-sm text-muted-foreground">
              {copy.dividends.noMatch}
            </li>
          ) : (
            sorted.map((row) => (
              <li key={row.id}>
                <DividendMobileCard row={row} />
              </li>
            ))
          )}
        </ul>

        <div
          className={cn(
            REPORTS_TABLE_SHELL_CLASS,
            // Shell stays viewport-width; table min-width drives horizontal scroll
            "max-h-[min(70vh,720px)] overflow-x-auto overflow-y-auto",
          )}
        >
          <Table style={{ minWidth: DIVIDEND_TABLE_MIN_WIDTH[columnPreset] }}>
            <TableHeader className="sticky top-0 z-10">
              <TableRow className="hover:bg-transparent">
                {visibleColumns.map((column) => {
                  const sortableKey = columnSortKey(column);
                  if (sortableKey) {
                    return (
                      <TableSortHead
                        key={column}
                        label={copy.dividends.columnLabel(column)}
                        active={sortKey === sortableKey}
                        desc={sortDesc}
                        align={
                          column === "grossEur" ||
                          column === "withholdingTax" ||
                          column === "netEur"
                            ? "right"
                            : "left"
                        }
                        onClick={() => toggleSort(sortableKey)}
                      />
                    );
                  }
                  return (
                    <TableHead
                      key={column}
                      className="captain-type-label text-muted-foreground"
                    >
                      {copy.dividends.columnLabel(column)}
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
                    {copy.dividends.noMatch}
                  </TableCell>
                </TableRow>
              ) : (
                sorted.map((row) => (
                  <TableRow key={row.id} className={REPORTS_ROW_BASE_CLASS}>
                    {visibleColumns.map((column) => (
                      <TableCell
                        key={column}
                        className={cn(
                          column === "grossEur" ||
                            column === "withholdingTax" ||
                            column === "netEur"
                            ? "text-right"
                            : undefined,
                        )}
                      >
                        {renderDataCell(
                          column,
                          row,
                          copy.dividends.sourceLabel,
                          money,
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
            {sorted.length > 0 ? (
              <TableFooter>
                <TableRow className="bg-muted/20 hover:bg-muted/20">
                  {visibleColumns.map((column, index) => {
                    if (index === 0) {
                      return (
                        <TableCell
                          key={column}
                          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                        >
                          {copy.common.yearTotal(year)}
                        </TableCell>
                      );
                    }
                    if (column === "grossEur") {
                      return (
                        <TableCell
                          key={column}
                          className="text-right font-mono text-sm font-semibold tabular-nums"
                        >
                          <FormattedAmount
                            text={money(footerTotals.grossEur)}
                          />
                        </TableCell>
                      );
                    }
                    if (column === "withholdingTax") {
                      return (
                        <TableCell
                          key={column}
                          className="text-right font-mono text-sm font-semibold tabular-nums text-muted-foreground"
                        >
                          {footerTotals.withholdingEur > 0 ? (
                            <FormattedAmount
                              text={money(footerTotals.withholdingEur)}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      );
                    }
                    if (column === "netEur") {
                      return (
                        <TableCell
                          key={column}
                          className="text-right font-mono text-sm font-semibold tabular-nums text-[var(--captain-gold)]"
                        >
                          <FormattedAmount text={money(footerTotals.netEur)} />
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
      </div>
    </div>
  );
}
