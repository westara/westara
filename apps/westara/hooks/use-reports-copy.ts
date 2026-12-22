"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  CLOSED_COLUMN_PRESET_KEYS,
  CLOSED_TABLE_COLUMN_KEYS,
  type ClosedColumnPreset,
  type ClosedTableColumnId,
} from "@/lib/captain/reports/closed-table-shared";
import {
  DIVIDEND_COLUMN_PRESET_KEYS,
  DIVIDEND_TABLE_COLUMN_KEYS,
  type DividendColumnPreset,
  type DividendTableColumnId,
} from "@/lib/captain/reports/dividends-table-shared";
import type { ReportsNavTabId } from "@/lib/captain/reports/reports-nav-shared";
import { REPORTS_NAV_TABS } from "@/lib/captain/reports/reports-nav-shared";
import type { YearEndImportStatusKey } from "@/lib/captain/reports/year-end-aum-import-shared";
import { formatYearEndDateLabel } from "@/lib/captain/reports/year-end-date-format-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export function useReportsCopy() {
  const t = useTranslations("reports");
  const formatLocale = useFormatLocale();

  const navTabLabel = useCallback(
    (tabId: ReportsNavTabId) => t(`nav.tabs.${tabId}.label`),
    [t],
  );

  const navTabAriaLabel = useCallback(
    (tabId: ReportsNavTabId) => t(`nav.tabs.${tabId}.ariaLabel`),
    [t],
  );

  const closedColumnLabel = useCallback(
    (columnId: ClosedTableColumnId) => t(`closed.columns.${columnId}`),
    [t],
  );

  const closedPresetLabel = useCallback(
    (preset: ClosedColumnPreset) => t(`presets.${preset}`),
    [t],
  );

  const dividendColumnLabel = useCallback(
    (columnId: DividendTableColumnId) => t(`dividends.columns.${columnId}`),
    [t],
  );

  const dividendPresetLabel = useCallback(
    (preset: DividendColumnPreset) => t(`presets.${preset}`),
    [t],
  );

  const importStatusLabel = useCallback(
    (statusKey: YearEndImportStatusKey) => t(`importStatus.${statusKey}`),
    [t],
  );

  const formatYearEndUpdatedAt = useCallback(
    (iso: string | null | undefined): string => {
      if (!iso) return "—";
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return "—";
      return date.toLocaleString(formatLocale, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    },
    [formatLocale],
  );

  const formatYearEndLabel = useCallback(
    (date: string, isExactDec31: boolean): string =>
      formatYearEndDateLabel(
        date,
        isExactDec31,
        formatLocale,
        // Template with `{year}` — must use raw, not `t()` (ICU requires vars).
        t.raw("aum.format.exactDec31"),
      ),
    [formatLocale, t],
  );

  const dividendSourceLabel = useCallback(
    (source: "logbook" | "import") =>
      source === "logbook"
        ? t("common.sourceLogbook")
        : t("common.sourceImport"),
    [t],
  );

  const topPayerHint = useCallback(
    (amount: string, count: number) => {
      if (count === 1) {
        return formatMessage(t.raw("dividends.kpi.topPayerHint"), {
          amount,
          count,
        });
      }
      return formatMessage(t.raw("dividends.kpi.topPayerHintPlural"), {
        amount,
        count,
      });
    },
    [t],
  );

  const paymentCountHint = useCallback(
    (count: number) =>
      count === 1
        ? formatMessage(t.raw("dividends.kpi.paymentCount"), { count })
        : formatMessage(t.raw("dividends.kpi.paymentCountPlural"), { count }),
    [t],
  );

  return useMemo(
    () => ({
      nav: {
        ariaLabel: t("nav.ariaLabel"),
        tabs: REPORTS_NAV_TABS.map((tab) => ({
          ...tab,
          label: navTabLabel(tab.id),
          ariaLabel: navTabAriaLabel(tab.id),
        })),
        navTabLabel,
        navTabAriaLabel,
      },
      common: {
        export: t("common.export"),
        actions: t("common.actions"),
        optionsAria: t("common.optionsAria"),
        csv: t("common.csv"),
        columns: t("common.columns"),
        optional: t("common.optional"),
        delete: t("common.delete"),
        confirmSave: t("common.confirmSave"),
        year: t("common.year"),
        status: t("common.status"),
        total: t("common.total"),
        tax: t("common.tax"),
        stocks: t("common.stocks"),
        btc: t("common.btc"),
        cash: t("common.cash"),
        taxRefund: t("common.taxRefund"),
        totalAum: t("common.totalAum"),
        yoyPct: t("common.yoyPct"),
        yoy: t("common.yoy"),
        update: t("common.update"),
        skip: t("common.skip"),
        new: t("common.new"),
        totals: (count: number) =>
          formatMessage(t.raw("common.totals"), { count: String(count) }),
        days: t("common.days"),
        holdDays: (count: number) => t("common.holdDays", { count }),
        closes: t("common.closes"),
        closesCount: (count: number) =>
          formatMessage(t.raw("common.closesCount"), { count: String(count) }),
        payments: t("common.payments"),
        gross: t("common.gross"),
        net: t("common.net"),
        withholding: t("common.withholding"),
        searchPlaceholder: t("common.searchPlaceholder"),
        columnPresetAria: t("common.columnPresetAria"),
        pdfReport: t("common.pdfReport"),
        pdfBrand: t("common.pdfBrand"),
        pdfConfidential: t("common.pdfConfidential"),
        pdfPersonalData: t("common.pdfPersonalData"),
        // PDF chrome templates — filled later by reportPdf* formatters.
        // Use `t.raw()` so next-intl does not require ICU vars at load time.
        pdfGenerated: t.raw("common.pdfGenerated"),
        pdfFooter: t("common.pdfFooter"),
        pdfFooterSecondary: t("common.pdfFooterSecondary"),
        pdfRef: t.raw("common.pdfRef"),
        pdfPageOf: t.raw("common.pdfPageOf"),
        pdfShowingOf: t.raw("common.pdfShowingOf"),
        pdfTruncatedCsv: t("common.pdfTruncatedCsv"),
        pdfPreparing: t("common.pdfPreparing"),
        pdfDownloaded: t("common.pdfDownloaded"),
        pdfFailed: t("common.pdfFailed"),
        registry: t("common.registry"),
        import: t("common.import"),
        yearTotal: (year: number) =>
          formatMessage(t.raw("common.yearTotal"), { year: String(year) }),
        asOfDec31: (year: number) =>
          formatMessage(t.raw("common.asOfDec31"), { year: String(year) }),
        firstYearOnly: t("common.firstYearOnly"),
        updated: (date: string) =>
          formatMessage(t.raw("common.updated"), { date }),
        lastUpdated: (date: string) =>
          formatMessage(t.raw("common.lastUpdated"), { date }),
        lastSaved: (date: string) =>
          formatMessage(t.raw("common.lastSaved"), { date }),
        closedOn: (date: string) =>
          formatMessage(t.raw("common.closedOn"), { date }),
      },
      presets: {
        keys: CLOSED_COLUMN_PRESET_KEYS,
        label: (preset: ClosedColumnPreset | DividendColumnPreset) =>
          t(`presets.${preset}`),
      },
      closed: {
        columnKeys: CLOSED_TABLE_COLUMN_KEYS,
        presetKeys: CLOSED_COLUMN_PRESET_KEYS,
        columnLabel: closedColumnLabel,
        presetLabel: closedPresetLabel,
        kpiAria: t("closed.kpiAria"),
        scope: t("closed.scope"),
        logbookAria: (name: string, symbol: string) =>
          formatMessage(t.raw("closed.logbookAria"), { name, symbol }),
        kpi: {
          ytd: (year: number) =>
            formatMessage(t.raw("closed.kpi.ytd"), { year: String(year) }),
          netPnlAll: t("closed.kpi.netPnlAll"),
          closes: t("closed.kpi.closes"),
          ytdRealized: (year: number) =>
            formatMessage(t.raw("closed.kpi.ytdRealized"), {
              year: String(year),
            }),
          ytdRealizedHint: t("closed.kpi.ytdRealizedHint"),
          closesThisYear: (count: number) =>
            formatMessage(t.raw("closed.kpi.closesThisYear"), {
              count: String(count),
            }),
          netPnlHint: t("closed.kpi.netPnlHint"),
          dividendsNet: t("closed.kpi.dividendsNet"),
          dividendsNetHint: t("closed.kpi.dividendsNetHint"),
          totalRealized: t("closed.kpi.totalRealized"),
          totalRealizedHint: t("closed.kpi.totalRealizedHint"),
          winLoss: t("closed.kpi.winLoss"),
          winLossHint: t("closed.kpi.winLossHint"),
          avgHold: t("closed.kpi.avgHold"),
          avgHoldHint: t("closed.kpi.avgHoldHint"),
        },
        pnlBar: {
          realized: t("closed.pnlBar.realized"),
          net: t("closed.pnlBar.net"),
        },
        exportAria: t("closed.exportAria"),
        mobileListAria: t("closed.mobileListAria"),
        mobile: {
          pnl: t("closed.mobile.pnl"),
          pct: t("closed.mobile.pct"),
          shares: t("closed.mobile.shares"),
          detailsToggle: t("closed.mobile.detailsToggle"),
          avgCostPerShare: t("closed.mobile.avgCostPerShare"),
          sellPerShare: t("closed.mobile.sellPerShare"),
          costBasis: t("closed.mobile.costBasis"),
          grossClosed: t("closed.mobile.grossClosed"),
          fees: t("closed.mobile.fees"),
          tradeTax: t("closed.mobile.tradeTax"),
          divNet: t("closed.mobile.divNet"),
          divPct: t("closed.mobile.divPct"),
          days: t("closed.mobile.days"),
        },
        emptyTitle: t("closed.emptyTitle"),
        emptyDescription: t("closed.emptyDescription"),
        emptyImportLink: t("closed.emptyImportLink"),
        emptyLogbookLink: t("closed.emptyLogbookLink"),
        noMatch: (year: number) =>
          formatMessage(t.raw("closed.noMatch"), { year: String(year) }),
        chart: {
          eyebrow: t("closed.chart.eyebrow"),
          closeAria: t("closed.chart.closeAria"),
          pathTitle: t("closed.chart.pathTitle"),
          noPath: t("closed.chart.noPath"),
          loadError: t("closed.chart.loadError"),
          fillClose: t("closed.chart.fillClose"),
          fillHint: t("closed.chart.fillHint"),
          viewPath: t("closed.chart.viewPath"),
          viewPathAria: (name: string) =>
            formatMessage(t.raw("closed.chart.viewPathAria"), { name }),
        },
        toasts: {
          nothingToExport: t("closed.toasts.nothingToExport"),
          exported: (count: number) =>
            formatMessage(t.raw("closed.toasts.exported"), {
              count: String(count),
            }),
          pdfDownloaded: t("closed.toasts.pdfDownloaded"),
          pdfFailed: t("closed.toasts.pdfFailed"),
        },
        pdf: {
          title: t("closed.pdf.title"),
          heroLabel: t("closed.pdf.heroLabel"),
          topWinners: t("closed.pdf.topWinners"),
          topLosers: t("closed.pdf.topLosers"),
          detailTitle: t("closed.pdf.detailTitle"),
          exportPdfAria: t("closed.pdf.exportPdfAria"),
          // Templates with {year}/{count}/{fees} or {wins}/{losses} — use raw.
          scopeLine: t.raw("closed.pdf.scopeLine") as string,
          feesLine: t.raw("closed.pdf.feesLine") as string,
          winLossHint: t.raw("closed.pdf.winLossHint") as string,
        },
      },
      dividends: {
        columnKeys: DIVIDEND_TABLE_COLUMN_KEYS,
        presetKeys: DIVIDEND_COLUMN_PRESET_KEYS,
        columnLabel: dividendColumnLabel,
        presetLabel: dividendPresetLabel,
        kpi: {
          ytdNet: (year: number) =>
            formatMessage(t.raw("dividends.kpi.ytdNet"), {
              year: String(year),
            }),
          topPayer: t("dividends.kpi.topPayer"),
          ytdGross: (year: number) =>
            formatMessage(t.raw("dividends.kpi.ytdGross"), {
              year: String(year),
            }),
          beforeWithholding: t("dividends.kpi.beforeWithholding"),
          ytdWithholding: t("dividends.kpi.ytdWithholding"),
          ofGross: (pct: string) =>
            formatMessage(t.raw("dividends.kpi.ofGross"), { pct }),
          taxWithheldAtSource: t("dividends.kpi.taxWithheldAtSource"),
          paymentCountHint,
          topPayerHint,
          noYtdPayments: t("dividends.kpi.noYtdPayments"),
        },
        summary: {
          year: t("dividends.summary.year"),
          payments: t("dividends.summary.payments"),
          gross: t("dividends.summary.gross"),
          withholding: t("dividends.summary.withholding"),
          net: t("dividends.summary.net"),
          topSymbol: t("dividends.summary.topSymbol"),
        },
        searchAria: t("dividends.searchAria"),
        exportAria: t("dividends.exportAria"),
        mobileListAria: t("dividends.mobileListAria"),
        mobile: {
          paymentDetails: t("dividends.mobile.paymentDetails"),
          currency: t("dividends.mobile.currency"),
          source: t("dividends.mobile.source"),
          notes: t("dividends.mobile.notes"),
        },
        pdf: {
          title: t("dividends.pdf.title"),
          heroLabel: t("dividends.pdf.heroLabel"),
          taxRate: t("dividends.pdf.taxRate"),
          payers: t("dividends.pdf.payers"),
          topPayers: t("dividends.pdf.topPayers"),
          detailTitle: t("dividends.pdf.detailTitle"),
          exportPdfAria: t("dividends.pdf.exportPdfAria"),
        },
        toasts: {
          nothingToExport: t("dividends.toasts.nothingToExport"),
          exported: (count: number) =>
            formatMessage(t.raw("dividends.toasts.exported"), {
              count: String(count),
            }),
          pdfDownloaded: t("dividends.toasts.pdfDownloaded"),
          pdfFailed: t("dividends.toasts.pdfFailed"),
        },
        empty: {
          title: t("dividends.emptyTitle"),
          description: t("dividends.emptyDescription"),
          logbookLink: t("dividends.emptyLogbookLink"),
          importLink: t("dividends.emptyImportLink"),
        },
        noMatch: t("dividends.noMatch"),
        sourceLabel: dividendSourceLabel,
      },
      realized: {
        kpiAria: t("realized.kpiAria"),
        scope: t("realized.scope"),
        kpi: {
          ytdNet: (year: number) =>
            formatMessage(t.raw("realized.kpi.ytdNet"), { year: String(year) }),
          ytdNetHint: t("realized.kpi.ytdNetHint"),
          allTimeNet: t("realized.kpi.allTimeNet"),
          allTimeNetHint: t("realized.kpi.allTimeNetHint"),
          sells: t("realized.kpi.sells"),
          sellsHint: t("realized.kpi.sellsHint"),
          years: t("realized.kpi.years"),
          allTimeGross: t("realized.kpi.allTimeGross"),
          allTimeGrossHint: t("realized.kpi.allTimeGrossHint"),
          ytdGross: (year: number) =>
            formatMessage(t.raw("realized.kpi.ytdGross"), {
              year: String(year),
            }),
          ytdGrossHint: t("realized.kpi.ytdGrossHint"),
        },
        summary: {
          year: t("realized.summary.year"),
          yearLogbookAria: (year: number) =>
            formatMessage(t.raw("realized.summary.yearLogbookAria"), {
              year: String(year),
            }),
          sells: t("realized.summary.sells"),
          winLoss: t("realized.summary.winLoss"),
          grossPnl: t("realized.summary.grossPnl"),
          grossPct: t("realized.summary.grossPct"),
          netPnl: t("realized.summary.netPnl"),
          netPct: t("realized.summary.netPct"),
          avgHold: t("realized.summary.avgHold"),
        },
        mobile: {
          ytdBadge: t("realized.mobile.ytdBadge"),
          openYearSales: (year: number) =>
            formatMessage(t.raw("realized.mobile.openYearSales"), {
              year: String(year),
            }),
        },
        pnlBar: {
          yearGross: t("realized.pnlBar.yearGross"),
          yearNet: t("realized.pnlBar.yearNet"),
        },
        empty: {
          title: t("realized.emptyTitle"),
          description: t("realized.emptyDescription"),
          importLink: t("realized.emptyImportLink"),
          logbookLink: t("realized.emptyLogbookLink"),
        },
        exportAria: t("realized.exportAria"),
        pdf: {
          title: t("realized.pdf.title"),
          heroLabel: t("realized.pdf.heroLabel"),
          chartTitle: t("realized.pdf.chartTitle"),
          detailTitle: t("realized.pdf.detailTitle"),
          exportPdfAria: t("realized.pdf.exportPdfAria"),
        },
        toasts: {
          nothingToExport: t("realized.toasts.nothingToExport"),
          exported: (count: number) =>
            formatMessage(t.raw("realized.toasts.exported"), {
              count: String(count),
            }),
          pdfDownloaded: t("realized.toasts.pdfDownloaded"),
          pdfFailed: t("realized.toasts.pdfFailed"),
        },
      },
      charts: {
        aum: {
          title: t("charts.aum.title"),
          subtitle: t("charts.aum.subtitle"),
          viewAria: t("charts.aum.viewAria"),
          views: {
            total: t("charts.aum.views.total"),
            breakdown: t("charts.aum.views.breakdown"),
          },
          empty: t("charts.aum.empty"),
          series: {
            totalAum: t("charts.aum.series.totalAum"),
            stocksEur: t("charts.aum.series.stocksEur"),
            btcEur: t("charts.aum.series.btcEur"),
            cashEur: t("charts.aum.series.cashEur"),
            taxRefundEur: t("charts.aum.series.taxRefundEur"),
          },
        },
        realized: {
          title: t("charts.realized.title"),
          viewAria: t("charts.realized.viewAria"),
          views: {
            net: t("charts.realized.views.net"),
            gross: t("charts.realized.views.gross"),
          },
          empty: t("charts.realized.empty"),
          series: {
            grossPnl: t("charts.realized.series.grossPnl"),
            netPnl: t("charts.realized.series.netPnl"),
          },
        },
      },
      aum: {
        emptyTitle: t("aum.emptyTitle"),
        emptyDescription: t("aum.emptyDescription"),
        addFirstYear: t("aum.addFirstYear"),
        uploadHistory: t("aum.uploadHistory"),
        importMenuAria: t("aum.importMenuAria"),
        kpi: {
          latestYearEnd: t("aum.kpi.latestYearEnd"),
          allTimeGrowth: t("aum.kpi.allTimeGrowth"),
          bestYoy: t("aum.kpi.bestYoy"),
          worstYoy: t("aum.kpi.worstYoy"),
        },
        exportAria: t("aum.exportAria"),
        pdf: {
          title: t("aum.pdf.title"),
          heroLabel: t("aum.pdf.heroLabel"),
          chartTitle: t("aum.pdf.chartTitle"),
          exactDec31: t("aum.pdf.exactDec31"),
          nearYearEnd: t("aum.pdf.nearYearEnd"),
        },
        addYear: t("aum.addYear"),
        editYearAria: (year: number) =>
          formatMessage(t.raw("aum.editYearAria"), { year: String(year) }),
        deleteYearAria: (year: number) =>
          formatMessage(t.raw("aum.deleteYearAria"), { year: String(year) }),
        snapshot: {
          eyebrow: t("aum.snapshot.eyebrow"),
          createTitle: (year: number) =>
            formatMessage(t.raw("aum.snapshot.createTitle"), {
              year: String(year),
            }),
          updateTitle: (year: number) =>
            formatMessage(t.raw("aum.snapshot.updateTitle"), {
              year: String(year),
            }),
          reviewExisting: (year: number) =>
            formatMessage(t.raw("aum.snapshot.reviewExisting"), {
              year: String(year),
            }),
          prefillLive: t("aum.snapshot.prefillLive"),
          leftOut: (count: number) => {
            const safeCount =
              Number.isFinite(count) && count > 0 ? Math.trunc(count) : 1;
            const fallback = `Rate or price missing for ${safeCount}`;
            try {
              const value = t("aum.snapshot.leftOut", { count: safeCount });
              return typeof value === "string" && value.length > 0
                ? value
                : fallback;
            } catch {
              return fallback;
            }
          },
          liveTotal: (amount: string) =>
            formatMessage(t.raw("aum.snapshot.liveTotal"), { amount }),
          createButton: (year: number) =>
            formatMessage(t.raw("aum.snapshot.createButton"), {
              year: String(year),
            }),
          updateButton: (year: number) =>
            formatMessage(t.raw("aum.snapshot.updateButton"), {
              year: String(year),
            }),
        },
        sheet: {
          eyebrow: t("aum.sheet.eyebrow"),
          addTitle: t("aum.sheet.addTitle"),
          createSnapshotTitle: (year: number) =>
            formatMessage(t.raw("aum.sheet.createSnapshotTitle"), {
              year: String(year),
            }),
          updateSnapshotTitle: (year: number) =>
            formatMessage(t.raw("aum.sheet.updateSnapshotTitle"), {
              year: String(year),
            }),
          editTitle: (year: number) =>
            formatMessage(t.raw("aum.sheet.editTitle"), { year: String(year) }),
          prefillHint: t("aum.sheet.prefillHint"),
          description: t("aum.sheet.description"),
          periodSection: t("aum.sheet.periodSection"),
          breakdownSection: t("aum.sheet.breakdownSection"),
          breakdownHint: t("aum.sheet.breakdownHint"),
          breakdownSum: (amount: string) =>
            formatMessage(t.raw("aum.sheet.breakdownSum"), { amount }),
          asOfDate: t("aum.sheet.asOfDate"),
          totalAumEur: t("aum.sheet.totalAumEur"),
          stocksEur: t("aum.sheet.stocksEur"),
          btcEur: t("aum.sheet.btcEur"),
          cashEur: t("aum.sheet.cashEur"),
          taxRefundEur: t("aum.sheet.taxRefundEur"),
          btcWeightPct: t("aum.sheet.btcWeightPct"),
          btcWeightPlaceholder: t("aum.sheet.btcWeightPlaceholder"),
          notes: t("aum.sheet.notes"),
          notesPlaceholder: t("aum.sheet.notesPlaceholder"),
          cancel: t("aum.sheet.cancel"),
          saving: t("aum.sheet.saving"),
          closeAria: t("aum.sheet.closeAria"),
        },
        deleteDialog: {
          title: t("aum.deleteDialog.title"),
          description: (year: number) =>
            formatMessage(t.raw("aum.deleteDialog.description"), {
              year: String(year),
            }),
        },
        import: {
          eyebrow: t("aum.import.eyebrow"),
          title: t("aum.import.title"),
          description: t("aum.import.description"),
          whenTitle: t("aum.import.whenTitle"),
          whenMigrating: t("aum.import.whenMigrating"),
          whenBeforeLogbook: t("aum.import.whenBeforeLogbook"),
          formatTitle: t("aum.import.formatTitle"),
          formatRequired: t("aum.import.formatRequired"),
          formatOptional: t("aum.import.formatOptional"),
          formatSheet: t("aum.import.formatSheet"),
          downloadExample: t("aum.import.downloadExample"),
          parsing: t("aum.import.parsing"),
          dropHint: t("aum.import.dropHint"),
          fileHint: t("aum.import.fileHint"),
          browseFile: t("aum.import.browseFile"),
          importRows: (count: number) =>
            count === 1
              ? formatMessage(t.raw("aum.import.importRows"), {
                  count: String(count),
                })
              : formatMessage(t.raw("aum.import.importRowsPlural"), {
                  count: String(count),
                }),
          lastImport: t("aum.import.lastImport"),
          lastImportSummary: (
            imported: number,
            updated: number,
            skipped: number,
          ) =>
            formatMessage(t.raw("aum.import.lastImportSummary"), {
              imported: String(imported),
              updated: String(updated),
              skipped: String(skipped),
            }),
          parseNotes: t("aum.import.parseNotes"),
          previewTitle: (count: number, sheetName?: string | null) => {
            const base =
              count === 1
                ? formatMessage(t.raw("aum.import.previewTitle"), {
                    count: String(count),
                  })
                : formatMessage(t.raw("aum.import.previewTitlePlural"), {
                    count: String(count),
                  });
            return sheetName
              ? `${base}${formatMessage(t.raw("aum.import.previewFromSheet"), { sheet: sheetName })}`
              : base;
          },
          conflictsInRegistry: (count: number) =>
            count === 1
              ? formatMessage(t.raw("aum.import.conflictsInRegistry"), {
                  count: String(count),
                })
              : formatMessage(t.raw("aum.import.conflictsInRegistryPlural"), {
                  count: String(count),
                }),
          existingYearsPolicyAria: t("aum.import.existingYearsPolicyAria"),
          existingYears: t("aum.import.existingYears"),
        },
        errors: {
          invalidYear: t("aum.errors.invalidYear"),
          invalidDate: t("aum.errors.invalidDate"),
          invalidTotalAum: t("aum.errors.invalidTotalAum"),
          invalidStocks: t("aum.errors.invalidStocks"),
          invalidBtc: t("aum.errors.invalidBtc"),
          invalidCash: t("aum.errors.invalidCash"),
          invalidTaxRefund: t("aum.errors.invalidTaxRefund"),
          invalidBtcWeight: t("aum.errors.invalidBtcWeight"),
          noLiveData: t("aum.errors.noLiveData"),
          saveFailed: t("aum.errors.saveFailed"),
          deleteFailed: t("aum.errors.deleteFailed"),
          couldNotSave: t("aum.errors.couldNotSave"),
          couldNotDelete: t("aum.errors.couldNotDelete"),
          parseFailed: t("aum.errors.parseFailed"),
          couldNotParse: t("aum.errors.couldNotParse"),
          importFailed: t("aum.errors.importFailed"),
          pdfExportFailed: t("aum.errors.pdfExportFailed"),
        },
        warnings: {
          breakdownMismatch: (
            breakdown: string,
            total: string,
            delta: string,
          ) =>
            formatMessage(t.raw("aum.warnings.breakdownMismatch"), {
              breakdown,
              total,
              delta,
            }),
        },
        toasts: {
          saved: (year: number) =>
            formatMessage(t.raw("aum.toasts.saved"), { year: String(year) }),
          removed: (year: number) =>
            formatMessage(t.raw("aum.toasts.removed"), { year: String(year) }),
          nothingToExport: t("aum.toasts.nothingToExport"),
          exportedRows: (count: number) =>
            formatMessage(t.raw("aum.toasts.exportedRows"), {
              count: String(count),
            }),
          pdfDownloaded: t("aum.toasts.pdfDownloaded"),
          noImportableRows: t("aum.toasts.noImportableRows"),
          parsedRows: (count: number, sheetName?: string | null) => {
            const base =
              count === 1
                ? formatMessage(t.raw("aum.toasts.parsedRows"), {
                    count: String(count),
                  })
                : formatMessage(t.raw("aum.toasts.parsedRowsPlural"), {
                    count: String(count),
                  });
            return sheetName
              ? `${base}${formatMessage(t.raw("aum.toasts.parsedFromSheet"), { sheet: sheetName })}`
              : base;
          },
          importComplete: (
            imported: number,
            updated: number,
            skipped: number,
          ) =>
            formatMessage(t.raw("aum.toasts.importComplete"), {
              imported: String(imported),
              updated: String(updated),
              skipped: String(skipped),
            }),
          resultTitle: t("aum.toasts.resultTitle"),
          resultNew: t("aum.toasts.resultNew"),
          resultUpdated: t("aum.toasts.resultUpdated"),
          resultSkipped: t("aum.toasts.resultSkipped"),
        },
        formatYearEndUpdatedAt,
        formatYearEndLabel,
      },
      importStatusLabel,
    }),
    [
      t,
      navTabLabel,
      navTabAriaLabel,
      closedColumnLabel,
      closedPresetLabel,
      dividendColumnLabel,
      dividendPresetLabel,
      importStatusLabel,
      formatYearEndUpdatedAt,
      formatYearEndLabel,
      dividendSourceLabel,
      topPayerHint,
      paymentCountHint,
    ],
  );
}

export type ReportsCopy = ReturnType<typeof useReportsCopy>;
