"use client";

import { Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { KpiCard } from "@/components/captain/kpi-card";
import { MobileListCard } from "@/components/captain/mobile-list-card";
import { useRegisterReportsExport } from "@/components/captain/reports/reports-export-host";
import {
  type Draft,
  EntrySheet,
  parseOptionalAmount,
  SnapshotCta,
  UploadHistorySheet,
} from "@/components/captain/reports/year-end-aum-sheets";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { formatCashTreasuryLabel } from "@/lib/captain/bridge/treasury-shared";
import { downloadCsv, yearEndRowsToCsv } from "@/lib/captain/core/csv-export";
import { formatMoney, formatSignedPct } from "@/lib/captain/core/formatters";
import {
  formatNumberForGermanInput,
  parseGermanNumberInput,
} from "@/lib/captain/core/number-input-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
} from "@/lib/captain/core/ui-classes-shared";
import {
  type LivePortfolioSnapshot,
  type YearEndAumRow,
  type YearEndAumSummary,
  type YearEndChartPoint,
  yearEndLeftOutNote,
} from "@/lib/captain/reports/aum-report-shared";
import { yearEndAumPdfLabelsFromCopy } from "@/lib/captain/reports/pdf/report-pdf-labels-from-copy";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import {
  REPORTS_AUM_KPI_CARD_CLASS,
  REPORTS_AUM_KPI_STRIP_CLASS,
  REPORTS_ROW_BASE_CLASS,
  REPORTS_SUMMARY_TABLE_SHELL_CLASS,
  REPORTS_TABLE_HEAD_CLASS,
  REPORTS_TABLE_HEAD_RIGHT_CLASS,
} from "@/lib/captain/reports/reports-ui-shared";
import { loadYearEndAumExport } from "@/lib/captain/reports/year-end-aum-export-lazy";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type YearEndAumPanelProps = {
  rows: YearEndAumRow[];
  summary: YearEndAumSummary;
  chartSeries: YearEndChartPoint[];
  liveSnapshot: LivePortfolioSnapshot;
  snapshotYear: number;
  captainName: string;
  /** Portfolio base — year-end cash amounts are reported in this currency. */
  baseCurrency?: string;
};

function emptyDraft(year?: number): Draft {
  const y = year ?? new Date().getFullYear() - 1;
  return {
    year: String(y),
    asOfDate: `${y}-12-31`,
    totalAum: "",
    stocksEur: "",
    btcEur: "",
    cashEur: "",
    taxRefundEur: "",
    btcWeightPct: "",
    notes: "",
  };
}

function formatDraftEur(value: number): string {
  return formatNumberForGermanInput(value, {
    maxFractionDigits: 2,
    trimTrailingZeros: true,
    grouping: false,
  });
}

function formatDraftOptionalEur(value: number | null | undefined): string {
  if (value == null) return "";
  return formatDraftEur(value);
}

function draftFromRow(row: YearEndAumRow): Draft {
  return {
    year: String(row.year),
    asOfDate: row.asOfDate,
    totalAum: formatDraftEur(row.totalAum),
    stocksEur: formatDraftOptionalEur(row.stocksEur),
    btcEur: formatDraftOptionalEur(row.btcEur),
    cashEur: formatDraftOptionalEur(row.cashEur),
    taxRefundEur: formatDraftOptionalEur(row.taxRefundEur),
    btcWeightPct:
      row.btcWeightPct != null
        ? formatNumberForGermanInput(row.btcWeightPct, {
            maxFractionDigits: 1,
            trimTrailingZeros: true,
            grouping: false,
          })
        : "",
    notes: row.notes ?? "",
  };
}

function draftFromLiveSnapshot(
  year: number,
  snapshot: LivePortfolioSnapshot,
): Draft {
  return {
    year: String(year),
    asOfDate: snapshot.asOfDate,
    totalAum: formatDraftEur(snapshot.totalAum),
    stocksEur: formatDraftEur(snapshot.stocksEur),
    btcEur: formatDraftEur(snapshot.btcEur),
    cashEur: formatDraftEur(snapshot.cashEur),
    taxRefundEur: "",
    btcWeightPct: formatNumberForGermanInput(snapshot.btcWeightPct, {
      maxFractionDigits: 1,
      trimTrailingZeros: true,
      grouping: false,
    }),
    notes: "",
  };
}

function formatBreakdownCell(
  value: number | null,
  formatLocale: string,
  currency: string,
): string {
  return value != null
    ? formatMoney(value, currency, false, formatLocale)
    : "—";
}

function yoyClass(value: number | null | undefined) {
  if (value == null || value === 0) return undefined;
  return value > 0
    ? "text-[var(--captain-gold)]"
    : "text-[var(--captain-crimson)]";
}

export function YearEndAumPanel({
  rows,
  summary,
  chartSeries,
  liveSnapshot,
  snapshotYear,
  captainName,
  baseCurrency = "EUR",
}: YearEndAumPanelProps) {
  const copy = useReportsCopy();
  const { locale } = useCaptainLocale();
  const { money, signed, formatLocale } = useFormatBaseMoney();
  const pdfLabels = useMemo(() => yearEndAumPdfLabelsFromCopy(copy), [copy]);
  const router = useRouter();
  const isMobile = useIsMobile();
  const { toastCaptainError } = useCaptainErrorToast();
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingYear, setEditingYear] = useState<number | "new" | null>(null);
  const [deleteDialogYear, setDeleteDialogYear] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [prefillFromLive, setPrefillFromLive] = useState(false);

  const cashLabel = useMemo(
    () => formatCashTreasuryLabel([baseCurrency], copy.common.cash),
    [baseCurrency, copy.common.cash],
  );

  /** Newest year first — same rhythm as Realized / Dividends tables. */
  const tableRows = useMemo(
    () => [...rows].sort((a, b) => b.year - a.year),
    [rows],
  );

  const existingYears = useMemo(
    () => tableRows.map((row) => row.year),
    [tableRows],
  );

  const editingRow = useMemo(() => {
    if (editingYear == null || editingYear === "new") return null;
    return rows.find((row) => row.year === editingYear) ?? null;
  }, [editingYear, rows]);

  const snapshotRow = useMemo(
    () => rows.find((row) => row.year === snapshotYear) ?? null,
    [rows, snapshotYear],
  );

  const snapshotExists = snapshotRow != null;
  const leftOut = yearEndLeftOutNote(liveSnapshot, snapshotExists);
  const leftOutLabel =
    leftOut.count > 0 ? copy.aum.snapshot.leftOut(leftOut.count) : null;

  async function saveEntry(nextDraft: Draft) {
    const year = Number(nextDraft.year);
    const totalAum = parseGermanNumberInput(nextDraft.totalAum);
    const stocksEur = parseOptionalAmount(nextDraft.stocksEur);
    const btcEur = parseOptionalAmount(nextDraft.btcEur);
    const cashEur = parseOptionalAmount(nextDraft.cashEur);
    const taxRefundEur = parseOptionalAmount(nextDraft.taxRefundEur);
    const btcWeightPct = nextDraft.btcWeightPct.trim()
      ? parseGermanNumberInput(nextDraft.btcWeightPct.trim())
      : null;

    if (!Number.isInteger(year) || year < 1990 || year > 2100) {
      throw new Error(copy.aum.errors.invalidYear);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDraft.asOfDate)) {
      throw new Error(copy.aum.errors.invalidDate);
    }
    if (totalAum == null || totalAum < 0) {
      throw new Error(copy.aum.errors.invalidTotalAum);
    }
    if (
      nextDraft.stocksEur.trim() &&
      (stocksEur == null || !Number.isFinite(stocksEur))
    ) {
      throw new Error(copy.aum.errors.invalidStocks);
    }
    if (
      nextDraft.btcEur.trim() &&
      (btcEur == null || !Number.isFinite(btcEur))
    ) {
      throw new Error(copy.aum.errors.invalidBtc);
    }
    if (
      nextDraft.cashEur.trim() &&
      (cashEur == null || !Number.isFinite(cashEur))
    ) {
      throw new Error(copy.aum.errors.invalidCash);
    }
    if (
      nextDraft.taxRefundEur.trim() &&
      (taxRefundEur == null || !Number.isFinite(taxRefundEur))
    ) {
      throw new Error(copy.aum.errors.invalidTaxRefund);
    }
    if (
      btcWeightPct != null &&
      (!Number.isFinite(btcWeightPct) || btcWeightPct < 0 || btcWeightPct > 100)
    ) {
      throw new Error(copy.aum.errors.invalidBtcWeight);
    }

    const breakdownParts = [stocksEur, btcEur, cashEur, taxRefundEur].filter(
      (v) => v != null,
    ) as number[];
    if (breakdownParts.length > 0) {
      const sum = breakdownParts.reduce((acc, v) => acc + v, 0);
      const delta = Math.abs(sum - totalAum);
      if (delta > 1) {
        toast.warning(
          copy.aum.warnings.breakdownMismatch(
            money(sum),
            money(totalAum),
            money(delta),
          ),
        );
      }
    }

    await withBusy(setSaving, async () => {
      try {
        await captainFetchJson(
          withHouseholdPersonQuery("/api/reports/year-end-aum"),
          {
            method: "PATCH",
            body: JSON.stringify({
              year,
              asOfDate: nextDraft.asOfDate,
              totalAum,
              stocksEur,
              btcEur,
              cashEur,
              taxRefundEur,
              btcWeightPct,
              notes: nextDraft.notes.trim() || null,
            }),
          },
        );
        setSheetOpen(false);
        setEditingYear(null);
        setPrefillFromLive(false);
        toast.success(copy.aum.toasts.saved(year));
        router.refresh();
      } catch (err) {
        toastCaptainError(copy.aum.errors.saveFailed, err, {
          fallbackMessage: copy.aum.errors.couldNotSave,
        });
      }
    });
  }

  async function deleteEntry(year: number) {
    await withBusy(setDeleting, async () => {
      try {
        await captainFetchJson(
          withHouseholdPersonQuery(
            `/api/reports/year-end-aum?year=${encodeURIComponent(year)}`,
          ),
          { method: "DELETE" },
        );
        setDeleteDialogYear(null);
        toast.success(copy.aum.toasts.removed(year));
        router.refresh();
      } catch (err) {
        toastCaptainError(copy.aum.errors.deleteFailed, err, {
          fallbackMessage: copy.aum.errors.couldNotDelete,
        });
      }
    });
  }

  function openNew() {
    setUploadOpen(false);
    setEditingYear("new");
    setPrefillFromLive(false);
    setDraft(emptyDraft());
    setSheetOpen(true);
  }

  function openEdit(row: YearEndAumRow) {
    setUploadOpen(false);
    setEditingYear(row.year);
    setPrefillFromLive(false);
    setDraft(draftFromRow(row));
    setSheetOpen(true);
  }

  function openSnapshot() {
    if (snapshotRow) {
      setEditingYear(snapshotRow.year);
      setPrefillFromLive(false);
      setDraft(draftFromRow(snapshotRow));
    } else if (liveSnapshot.hasData) {
      setEditingYear(snapshotYear);
      setPrefillFromLive(true);
      setDraft(draftFromLiveSnapshot(snapshotYear, liveSnapshot));
    } else {
      toast.error(copy.aum.errors.noLiveData);
      return;
    }
    setUploadOpen(false);
    setSheetOpen(true);
  }

  function openUploadHistory() {
    setSheetOpen(false);
    setUploadOpen(true);
  }

  const exportCsv = useCallback(() => {
    if (tableRows.length === 0) {
      toast.error(copy.aum.toasts.nothingToExport);
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `year-end-aum-${stamp}.csv`,
      yearEndRowsToCsv(
        tableRows.map((row) => ({
          year: row.year,
          asOfDate: row.asOfDate,
          stocksEur: row.stocksEur,
          btcEur: row.btcEur,
          cashEur: row.cashEur,
          taxRefundEur: row.taxRefundEur,
          totalAum: row.totalAum,
          yoyChangePct: row.yoyChangePct,
        })),
        {
          // Import maps "Cash EUR", "Cash USD", bare ISO codes, etc.
          cashHeader: `Cash ${baseCurrency}`,
        },
      ),
    );
    toast.success(copy.aum.toasts.exportedRows(tableRows.length));
  }, [baseCurrency, copy.aum.toasts, tableRows]);

  const exportPdf = useCallback(async () => {
    if (tableRows.length === 0) {
      toast.error(copy.aum.toasts.nothingToExport);
      return;
    }
    await withBusy(setExportingPdf, async () => {
      try {
        const { exportYearEndAumPdf } = await loadYearEndAumExport();
        const result = await exportYearEndAumPdf({
          rows: tableRows,
          summary,
          chartSeries,
          captainName,
          cashLabel,
          baseCurrency,
          locale,
          labels: pdfLabels,
        });
        const toastMsg = reportPdfToastForResult(result, {
          nothingToExport: copy.aum.toasts.nothingToExport,
          pdfDownloaded: copy.aum.toasts.pdfDownloaded,
          pdfFailed: copy.aum.errors.pdfExportFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else toast.error(toastMsg.message);
      } catch {
        toast.error(copy.aum.errors.pdfExportFailed);
      }
    });
  }, [
    baseCurrency,
    captainName,
    cashLabel,
    chartSeries,
    copy.aum.errors.pdfExportFailed,
    copy.aum.toasts,
    locale,
    pdfLabels,
    summary,
    tableRows,
  ]);

  const registryEmpty = rows.length === 0;
  const canSnapshot = snapshotExists || liveSnapshot.hasData;
  // Entry sheet replaces empty state; upload sheet is a portal over it.
  const showRegistryEmptyState = registryEmpty && !sheetOpen;

  useRegisterReportsExport({
    testIdPrefix: "aum",
    menuAria: copy.aum.exportAria,
    exportingPdf,
    exportEnabled: rows.length > 0,
    onExportCsv: exportCsv,
    onExportPdf: () => {
      void exportPdf();
    },
    onAdd: openNew,
    addLabel: registryEmpty ? copy.aum.addFirstYear : copy.aum.addYear,
    onImport: openUploadHistory,
    importLabel: copy.aum.uploadHistory,
  });

  return (
    <div className="fleet-stagger space-y-6 md:space-y-8">
      {showRegistryEmptyState ? (
        <CaptainEmptyState
          picture={<Illustration name="no-reports" />}
          title={copy.aum.emptyTitle}
          description={
            leftOut.onEmpty && leftOutLabel
              ? leftOutLabel
              : copy.aum.emptyDescription
          }
        >
          <Button
            type="button"
            variant="gold"
            className={CAPTAIN_EMPTY_BTN_GOLD}
            onClick={openNew}
          >
            <Plus className="size-3.5" aria-hidden />
            {copy.aum.addFirstYear}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={CAPTAIN_EMPTY_BTN_OUTLINE}
            onClick={openUploadHistory}
          >
            <Upload className="size-3.5" aria-hidden />
            {copy.aum.uploadHistory}
          </Button>
        </CaptainEmptyState>
      ) : (
        <>
          {summary.latestAum != null ? (
            <div className={REPORTS_AUM_KPI_STRIP_CLASS}>
              <KpiCard
                label={copy.aum.kpi.latestYearEnd}
                value={money(summary.latestAum)}
                hint={
                  summary.latestYear != null
                    ? copy.common.asOfDec31(summary.latestYear)
                    : undefined
                }
                density="bridge"
                className={REPORTS_AUM_KPI_CARD_CLASS}
              />
              <KpiCard
                label={copy.aum.kpi.allTimeGrowth}
                value={
                  summary.allTimeGrowthEur != null
                    ? signed(summary.allTimeGrowthEur)
                    : "—"
                }
                hint={
                  summary.allTimeGrowthPct != null
                    ? formatSignedPct(summary.allTimeGrowthPct, formatLocale)
                    : copy.common.firstYearOnly
                }
                valueClassName={yoyClass(summary.allTimeGrowthEur)}
                density="bridge"
                className={REPORTS_AUM_KPI_CARD_CLASS}
              />
              <KpiCard
                label={copy.aum.kpi.bestYoy}
                value={
                  summary.bestYoyPct != null
                    ? formatSignedPct(summary.bestYoyPct, formatLocale)
                    : "—"
                }
                hint={
                  summary.bestYear != null ? `${summary.bestYear}` : undefined
                }
                valueClassName={yoyClass(summary.bestYoyPct)}
                density="bridge"
                className={REPORTS_AUM_KPI_CARD_CLASS}
              />
              <KpiCard
                label={copy.aum.kpi.worstYoy}
                value={
                  summary.worstYoyPct != null
                    ? formatSignedPct(summary.worstYoyPct, formatLocale)
                    : "—"
                }
                hint={
                  summary.worstYear != null ? `${summary.worstYear}` : undefined
                }
                valueClassName={yoyClass(summary.worstYoyPct)}
                density="bridge"
                className={REPORTS_AUM_KPI_CARD_CLASS}
              />
            </div>
          ) : null}

          {tableRows.length > 0 ? (
            <div className="space-y-4 md:space-y-5">
              <div
                className={cn(
                  REPORTS_SUMMARY_TABLE_SHELL_CLASS,
                  "hidden md:block",
                )}
              >
                <Table>
                  <TableHeader>
                    <TableRow className="border-0 hover:bg-transparent">
                      <TableHead className={REPORTS_TABLE_HEAD_CLASS}>
                        {copy.common.year}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {copy.common.stocks}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {copy.common.btc}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {cashLabel}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {copy.common.taxRefund}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {copy.common.totalAum}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {copy.common.yoyPct}
                      </TableHead>
                      <TableHead className="w-[88px]" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tableRows.map((row) => (
                      <TableRow
                        key={row.year}
                        className={REPORTS_ROW_BASE_CLASS}
                      >
                        <TableCell>
                          <p className="font-medium">{row.year}</p>
                          <p className="captain-type-meta text-muted-foreground">
                            {copy.aum.formatYearEndLabel(
                              row.asOfDate,
                              row.isExactDec31,
                            )}
                          </p>
                          {leftOut.onSavedYear &&
                          row.year === snapshotYear &&
                          leftOutLabel ? (
                            <p
                              className="captain-type-meta text-muted-foreground"
                              data-testid="year-end-left-out"
                            >
                              {leftOutLabel}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm tabular-nums">
                          {formatBreakdownCell(
                            row.stocksEur,
                            formatLocale,
                            baseCurrency,
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm tabular-nums">
                          {formatBreakdownCell(
                            row.btcEur,
                            formatLocale,
                            baseCurrency,
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm tabular-nums">
                          {formatBreakdownCell(
                            row.cashEur,
                            formatLocale,
                            baseCurrency,
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm tabular-nums">
                          {formatBreakdownCell(
                            row.taxRefundEur,
                            formatLocale,
                            baseCurrency,
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-semibold tabular-nums text-[var(--captain-gold)]">
                          {money(row.totalAum)}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right font-mono text-sm tabular-nums",
                            yoyClass(row.yoyChangePct),
                          )}
                        >
                          {row.yoyChangePct != null
                            ? formatSignedPct(row.yoyChangePct, formatLocale)
                            : "—"}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={copy.aum.editYearAria(row.year)}
                              onClick={() => openEdit(row)}
                            >
                              <Pencil className="size-3.5" aria-hidden />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={copy.aum.deleteYearAria(row.year)}
                              onClick={() => setDeleteDialogYear(row.year)}
                            >
                              <Trash2 className="size-3.5" aria-hidden />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <ul className="grid gap-2 md:hidden">
                {tableRows.map((row) => {
                  const yoyText =
                    row.yoyChangePct != null
                      ? formatSignedPct(row.yoyChangePct, formatLocale)
                      : "—";
                  return (
                    <li key={row.year}>
                      <MobileListCard
                        className="captain-touch w-full px-3 py-2 shadow-none"
                        onClick={() => openEdit(row)}
                        aria-label={copy.aum.editYearAria(row.year)}
                      >
                        <div className="flex items-baseline gap-2">
                          <p className="text-base font-semibold tabular-nums">
                            {row.year}
                          </p>
                          <p className="ml-auto font-mono text-base font-medium tabular-nums text-foreground">
                            <FormattedNumericText text={money(row.totalAum)} />
                          </p>
                          <p
                            className={cn(
                              "shrink-0 font-mono text-base font-medium tabular-nums",
                              yoyClass(row.yoyChangePct) ??
                                "text-muted-foreground",
                            )}
                          >
                            <FormattedNumericText text={yoyText} />
                          </p>
                        </div>
                        {leftOut.onSavedYear &&
                        row.year === snapshotYear &&
                        leftOutLabel ? (
                          <p
                            className="captain-type-meta mt-0.5 w-full text-pretty text-muted-foreground"
                            data-testid="year-end-left-out"
                          >
                            {leftOutLabel}
                          </p>
                        ) : null}
                        <p className="captain-type-meta mt-0.5 text-pretty text-muted-foreground">
                          {copy.common.stocks}{" "}
                          <span className="font-mono tabular-nums">
                            <FormattedNumericText
                              text={formatBreakdownCell(
                                row.stocksEur,
                                formatLocale,
                                baseCurrency,
                              )}
                            />
                          </span>
                          {" · "}
                          {copy.common.btc}{" "}
                          <span className="font-mono tabular-nums">
                            <FormattedNumericText
                              text={formatBreakdownCell(
                                row.btcEur,
                                formatLocale,
                                baseCurrency,
                              )}
                            />
                          </span>
                          {" · "}
                          {cashLabel}{" "}
                          <span className="font-mono tabular-nums">
                            <FormattedNumericText
                              text={formatBreakdownCell(
                                row.cashEur,
                                formatLocale,
                                baseCurrency,
                              )}
                            />
                          </span>
                          {" · "}
                          {copy.common.taxRefund}{" "}
                          <span className="font-mono tabular-nums">
                            <FormattedNumericText
                              text={formatBreakdownCell(
                                row.taxRefundEur,
                                formatLocale,
                                baseCurrency,
                              )}
                            />
                          </span>
                        </p>
                      </MobileListCard>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </>
      )}

      {canSnapshot ? (
        <SnapshotCta
          snapshotYear={snapshotYear}
          snapshotExists={snapshotExists}
          liveSnapshot={liveSnapshot}
          leftOutNote={
            leftOut.onPrefill || leftOut.onSavedYear ? leftOutLabel : null
          }
          onClick={openSnapshot}
          copy={copy}
        />
      ) : leftOut.onEmpty && !registryEmpty && leftOutLabel ? (
        <p
          className="captain-type-meta text-muted-foreground"
          data-testid="year-end-left-out"
        >
          {leftOutLabel}
        </p>
      ) : null}

      <EntrySheet
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (!open) {
            setEditingYear(null);
            setDeleteDialogYear(null);
            setPrefillFromLive(false);
          }
        }}
        draft={draft}
        onDraftChange={setDraft}
        onSave={() => void saveEntry(draft)}
        saving={saving}
        yearLocked={editingYear !== "new" && editingYear != null}
        title={
          editingYear === "new"
            ? copy.aum.sheet.addTitle
            : snapshotExists && editingYear === snapshotYear && prefillFromLive
              ? copy.aum.sheet.createSnapshotTitle(snapshotYear)
              : snapshotExists && editingYear === snapshotYear
                ? copy.aum.sheet.updateSnapshotTitle(snapshotYear)
                : copy.aum.sheet.editTitle(Number(draft.year))
        }
        prefillHint={prefillFromLive ? copy.aum.sheet.prefillHint : undefined}
        leftOutNote={
          leftOutLabel &&
          (prefillFromLive ||
            (editingYear === snapshotYear && leftOut.onSavedYear))
            ? leftOutLabel
            : undefined
        }
        lastSavedLabel={
          editingRow?.updatedAt
            ? copy.common.lastSaved(
                copy.aum.formatYearEndUpdatedAt(editingRow.updatedAt),
              )
            : undefined
        }
        copy={copy}
        cashLabel={cashLabel}
      />

      <UploadHistorySheet
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        existingYears={existingYears}
        copy={copy}
        isMobile={isMobile}
      />

      <CaptainConfirmDialog
        open={deleteDialogYear != null}
        onOpenChange={(open) => {
          if (!open) setDeleteDialogYear(null);
        }}
        title={copy.aum.deleteDialog.title}
        description={
          deleteDialogYear != null
            ? copy.aum.deleteDialog.description(deleteDialogYear)
            : undefined
        }
        confirmLabel={copy.common.delete}
        variant="destructive"
        loading={deleting}
        onConfirm={() => {
          if (deleteDialogYear != null) {
            void deleteEntry(deleteDialogYear);
          }
        }}
      />
    </div>
  );
}
