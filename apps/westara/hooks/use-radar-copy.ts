"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import type { RadarScanFormatCopy } from "@/lib/captain/radar/radar-shared";
import {
  formatRadarLastScanLabel,
  formatRadarPhaseLabel,
  formatRadarScanTabBadge,
  RADAR_MOMENTUM_MIN_HISTORY_DAYS,
  type RadarScanMeta,
  type RadarScanStatus,
  radarPendingHistoryMessage,
} from "@/lib/captain/radar/radar-shared";
import { formatMessage } from "@/lib/i18n/message-format";

const RADAR_SIGNAL_KEYS = ["all", "strong", "neutral", "weak"] as const;
export type RadarSignalFilterKey = (typeof RADAR_SIGNAL_KEYS)[number];

const WATCHLIST_ASSET_CLASS_KEYS = [
  "us_equity",
  "eu_equity",
  "bitcoin",
  "etf",
  "other",
] as const;

export function useRadarCopy() {
  const t = useTranslations("radar");
  const formatLocale = useFormatLocale();

  const formatCopy = useMemo<RadarScanFormatCopy>(
    () => ({
      lastScanNever: t("scan.lastScanNever"),
      phaseNoFleet: t("scan.phase.noFleet"),
      phaseScored: t.raw("scan.phase.scored"),
      phaseScoredWithAvg: t.raw("scan.phase.scoredWithAvg"),
      badgeScanning: t("scan.badge.scanning"),
      badgeScanningProgress: t.raw("scan.badge.scanningProgress"),
      badgeScored: t.raw("scan.badge.scored"),
      pendingHistoryZero: t.raw("scan.pendingHistory.zero"),
      pendingHistoryPartial: t.raw("scan.pendingHistory.partial"),
    }),
    [t],
  );

  const signalLabel = useCallback(
    (value: RadarSignalFilterKey | string) => {
      if ((RADAR_SIGNAL_KEYS as readonly string[]).includes(value)) {
        return t(`scan.signals.${value as RadarSignalFilterKey}`);
      }
      return value;
    },
    [t],
  );

  const signalOptions = useMemo(
    () =>
      RADAR_SIGNAL_KEYS.map((value) => ({
        value,
        label: t(`scan.signals.${value}`),
      })),
    [t],
  );

  const watchlistAssetClassOptions = useMemo(
    () =>
      WATCHLIST_ASSET_CLASS_KEYS.map((value) => ({
        value,
        label: t(`watchlist.assetClasses.${value}`),
      })),
    [t],
  );

  const watchlistAssetClassLabel = useCallback(
    (value: string) => {
      if ((WATCHLIST_ASSET_CLASS_KEYS as readonly string[]).includes(value)) {
        return t(
          `watchlist.assetClasses.${value as (typeof WATCHLIST_ASSET_CLASS_KEYS)[number]}`,
        );
      }
      return value.replace(/_/g, " ");
    },
    [t],
  );

  const formatLastScan = useCallback(
    (lastScanAt: string | null) =>
      formatRadarLastScanLabel(
        lastScanAt,
        formatLocale,
        formatCopy.lastScanNever,
      ),
    [formatCopy.lastScanNever, formatLocale],
  );

  const formatPhase = useCallback(
    (meta: Pick<RadarScanMeta, "scannedCount" | "scoredCount" | "avgScore">) =>
      formatRadarPhaseLabel(meta, formatCopy),
    [formatCopy],
  );

  const formatScanTabBadge = useCallback(
    (status: RadarScanStatus) => formatRadarScanTabBadge(status, formatCopy),
    [formatCopy],
  );

  const formatPendingHistory = useCallback(
    (historyDays: number, minDays = RADAR_MOMENTUM_MIN_HISTORY_DAYS) =>
      radarPendingHistoryMessage(historyDays, minDays, formatCopy),
    [formatCopy],
  );

  return useMemo(
    () => ({
      scan: {
        searchLabel: t("scan.searchLabel"),
        searchPlaceholder: t("scan.searchPlaceholder"),
        clearSearchAria: t("scan.clearSearchAria"),
        scanFleet: t("scan.scanFleet"),
        scanning: t("scan.scanning"),
        export: t("scan.export"),
        exportCsvAria: t("scan.exportCsvAria"),
        filterAccount: t("scan.filterAccount"),
        allAccounts: t("scan.allAccounts"),
        filterAssetClass: t("scan.filterAssetClass"),
        filterSignal: t("scan.filterSignal"),
        signalLabel,
        signalOptions,
        positionsCount: (filtered: number, total: number) =>
          formatMessage(t.raw("scan.positionsCount"), { filtered, total }),
        avgScore: (score: number) =>
          formatMessage(t.raw("scan.avgScore"), { score: String(score) }),
        awaitingHistory: (count: number) =>
          formatMessage(t.raw("scan.awaitingHistory"), { count }),
        lastScan: (when: string) =>
          formatMessage(t.raw("scan.lastScan"), { when }),
        filterSummary: (count: string, parts: string) =>
          formatMessage(t.raw("scan.filterSummary"), { count, parts }),
        mobileListAria: t("scan.mobileListAria"),
        noMatchFilters: t("scan.noMatchFilters"),
        viewInFleetAria: (symbol: string) =>
          formatMessage(t.raw("scan.viewInFleetAria"), { symbol }),
        pending: t("scan.pending"),
        minerFlip: t("scan.minerFlip"),
        minerFlipTitle: t("scan.minerFlipTitle"),
        scoreColumn: t("scan.scoreColumn"),
        scoreColumnTooltipAria: t("scan.scoreColumnTooltipAria"),
        scoreColumnTooltip: t("scan.scoreColumnTooltip"),
        columns: {
          rank: t("scan.columns.rank"),
          symbol: t("scan.columns.symbol"),
          name: t("scan.columns.name"),
          account: t("scan.columns.account"),
          signal: t("scan.columns.signal"),
          rsi14: t("scan.columns.rsi14"),
          macd: t("scan.columns.macd"),
          strength52w: t("scan.columns.strength52w"),
          value: t("scan.columns.value"),
          weight: t("scan.columns.weight"),
        },
        mobileStats: {
          score: t("scan.mobileStats.score"),
          rsi: t("scan.mobileStats.rsi"),
          value: t("scan.mobileStats.value"),
        },
        toasts: {
          scanSuccess: t("scan.toasts.scanSuccess"),
          scanFailed: t("scan.toasts.scanFailed"),
          tryAgain: t("scan.toasts.tryAgain"),
          exported: t("scan.toasts.exported"),
          exportedDescription: (count: number) =>
            formatMessage(t.raw("scan.toasts.exportedDescription"), { count }),
        },
        formatLastScan,
        formatPhase,
        formatScanTabBadge,
        formatPendingHistory,
      },
      history: {
        refresh: t("history.refresh"),
        refreshing: t("history.refreshing"),
        toastSuccess: t("history.toastSuccess"),
        toastFailed: t("history.toastFailed"),
        tryAgain: t("history.tryAgain"),
      },
      watchlist: {
        symbol: t("watchlist.symbol"),
        assetClass: t("watchlist.assetClass"),
        notes: t("watchlist.notes"),
        notesOptional: t("watchlist.notesOptional"),
        symbolPlaceholder: t("watchlist.symbolPlaceholder"),
        add: t("watchlist.add"),
        addToggle: t("watchlist.addToggle"),
        addToggleAria: t("watchlist.addToggleAria"),
        hideAddAria: t("watchlist.hideAddAria"),
        batchActions: t("watchlist.batchActions"),
        batchActionsAria: t("watchlist.batchActionsAria"),
        emptyTitle: t("watchlist.emptyTitle"),
        emptyDescription: t("watchlist.emptyDescription"),
        grokPathTitle: t("watchlist.grokPathTitle"),
        grokPathPlan: t("watchlist.grokPathPlan"),
        grokPathSetup: t("watchlist.grokPathSetup"),
        grokPathHub: t("watchlist.grokPathHub"),
        grokPathPlans: t("watchlist.grokPathPlans"),
        listAria: t("watchlist.listAria"),
        removeAria: (symbol: string) =>
          formatMessage(t.raw("watchlist.removeAria"), { symbol }),
        columns: {
          select: t("watchlist.columns.select"),
          symbol: t("watchlist.columns.symbol"),
          class: t("watchlist.columns.class"),
          notes: t("watchlist.columns.notes"),
          scan: t("watchlist.columns.scan"),
          actions: t("watchlist.columns.actions"),
        },
        deepScan: t("watchlist.deepScan"),
        deepScanAria: (symbol: string) =>
          formatMessage(t.raw("watchlist.deepScanAria"), { symbol }),
        pulse: t("watchlist.pulse"),
        pulseAria: (symbol: string) =>
          formatMessage(t.raw("watchlist.pulseAria"), { symbol }),
        pulseShortlist: t("watchlist.pulseShortlist"),
        pulseUnscanned: t("watchlist.pulseUnscanned"),
        pulseUnscannedAria: t("watchlist.pulseUnscannedAria"),
        pulseNeedsRefresh: t("watchlist.pulseNeedsRefresh"),
        pulseNeedsRefreshAria: t("watchlist.pulseNeedsRefreshAria"),
        selectVisible: t("watchlist.selectVisible"),
        selectVisibleAria: t("watchlist.selectVisibleAria"),
        refreshMomentum: t("watchlist.refreshMomentum"),
        refreshMomentumAria: t("watchlist.refreshMomentumAria"),
        refreshMomentumRunning: t("watchlist.refreshMomentumRunning"),
        openWarRoom: t("watchlist.openWarRoom"),
        openWarRoomAria: (symbol: string) =>
          formatMessage(t.raw("watchlist.openWarRoomAria"), { symbol }),
        openScanAria: (symbol: string) =>
          formatMessage(t.raw("watchlist.openScanAria"), { symbol }),
        moreActionsAria: (symbol: string) =>
          formatMessage(t.raw("watchlist.moreActionsAria"), { symbol }),
        remove: t("watchlist.remove"),
        scannedAt: (time: string) =>
          formatMessage(t.raw("watchlist.scannedAt"), { time }),
        scanAgeFresh: t("watchlist.scanAgeFresh"),
        scanAgeAging: t("watchlist.scanAgeAging"),
        scanAgeStale: t("watchlist.scanAgeStale"),
        scanAgeNone: t("watchlist.scanAgeNone"),
        selectAria: (symbol: string) =>
          formatMessage(t.raw("watchlist.selectAria"), { symbol }),
        scanShortlist: t("watchlist.scanShortlist"),
        scanShortlistAria: t("watchlist.scanShortlistAria"),
        shortlistCount: (count: number) =>
          formatMessage(t.raw("watchlist.shortlistCount"), {
            count: String(count),
          }),
        shortlistFull: t("watchlist.shortlistFull"),
        clearShortlist: t("watchlist.clearShortlist"),
        batchEmpty: t("watchlist.batchEmpty"),
        inFleetHint: t("watchlist.inFleetHint"),
        momentumScore: (score: string) =>
          formatMessage(t.raw("watchlist.momentumScore"), { score }),
        filters: {
          legend: t("watchlist.filters.legend"),
          all: t("watchlist.filters.all"),
          unscanned: t("watchlist.filters.unscanned"),
          stale: t("watchlist.filters.stale"),
          strongMom: t("watchlist.filters.strongMom"),
        },
        sort: {
          legend: t("watchlist.sort.legend"),
          symbol: t("watchlist.sort.symbol"),
          momentum: t("watchlist.sort.momentum"),
          scanAge: t("watchlist.sort.scanAge"),
        },
        filteredEmptyTitle: t("watchlist.filteredEmptyTitle"),
        filteredEmptyClear: t("watchlist.filteredEmptyClear"),
        scanSheet: {
          title: (symbol: string) =>
            formatMessage(t.raw("watchlist.scanSheet.title"), { symbol }),
          titleShortlist: (count: number) =>
            formatMessage(t.raw("watchlist.scanSheet.titleShortlist"), {
              count: String(count),
            }),
          description: t("watchlist.scanSheet.description"),
          descriptionPulse: t("watchlist.scanSheet.descriptionPulse"),
          descriptionShortlist: t("watchlist.scanSheet.descriptionShortlist"),
          descriptionPulseShortlist: t(
            "watchlist.scanSheet.descriptionPulseShortlist",
          ),
          kindPulse: t("watchlist.scanSheet.kindPulse"),
          kindDeep: t("watchlist.scanSheet.kindDeep"),
          closeAria: t("watchlist.scanSheet.closeAria"),
          runAgain: t("watchlist.scanSheet.runAgain"),
          running: t("watchlist.scanSheet.running"),
          includeFleet: t("watchlist.scanSheet.includeFleet"),
          cachedHint: (time: string) =>
            formatMessage(t.raw("watchlist.scanSheet.cachedHint"), { time }),
        },
        symbolCount: (count: number) => t("watchlist.symbolCount", { count }),
        assetClassOptions: watchlistAssetClassOptions,
        assetClassLabel: watchlistAssetClassLabel,
        toasts: {
          added: t("watchlist.toasts.added"),
          watchlist: t("watchlist.toasts.watchlist"),
          removed: t("watchlist.toasts.removed"),
          removeFailed: t("watchlist.toasts.removeFailed"),
          tryAgain: t("watchlist.toasts.tryAgain"),
          refreshFailed: t("watchlist.toasts.refreshFailed"),
          scanReady: t("watchlist.toasts.scanReady"),
          scanFailed: t("watchlist.toasts.scanFailed"),
          pulseReady: t("watchlist.toasts.pulseReady"),
          pulseFailed: t("watchlist.toasts.pulseFailed"),
          momentumReady: t("watchlist.toasts.momentumReady"),
          momentumFailed: t("watchlist.toasts.momentumFailed"),
          shortlistReady: (count: number) =>
            formatMessage(t.raw("watchlist.toasts.shortlistReady"), {
              count: String(count),
            }),
          shortlistEmpty: t("watchlist.toasts.shortlistEmpty"),
        },
      },
    }),
    [
      t,
      signalLabel,
      signalOptions,
      watchlistAssetClassOptions,
      watchlistAssetClassLabel,
      formatLastScan,
      formatPhase,
      formatScanTabBadge,
      formatPendingHistory,
    ],
  );
}

export type RadarCopy = ReturnType<typeof useRadarCopy>;
