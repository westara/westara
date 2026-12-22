"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { localizedAccountSelectionLabel } from "@/lib/captain/core/filter-copy-shared";
import { fleetReconcileQuantityHint } from "@/lib/captain/fleet/fleet-reconcile-quantity-hint-shared";
import type { FleetReconcile } from "@/lib/captain/fleet/fleet-reconcile-shared";
import { fleetReconcileBadgeKey } from "@/lib/captain/fleet/fleet-reconcile-shared";
import type { FleetViewMode } from "@/lib/captain/fleet/fleet-shared";
import {
  FLEET_COLUMN_PRESET_KEYS,
  FLEET_TABLE_COLUMN_KEYS,
  type FleetColumnPreset,
  type FleetTableColumnId,
} from "@/lib/captain/fleet/fleet-table-shared";
import type { PriceFeedStatus } from "@/lib/captain/pricing/instrument-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/** Label keys for filter chips + table badges (cash/BTC display only — not filter chips). */
const FLEET_ASSET_CLASS_FILTER_KEYS = [
  "all",
  "us_equity",
  "eu_equity",
  "etf",
  "cash",
  "other",
  "bitcoin",
] as const;

export type FleetAssetClassFilterKey =
  (typeof FLEET_ASSET_CLASS_FILTER_KEYS)[number];

const PRICE_FEED_STATUS_KEYS = [
  "live",
  "delayed",
  "stale",
  "unresolved",
] as const satisfies readonly PriceFeedStatus[];

export function useFleetCopy() {
  const t = useTranslations("fleet");
  const tCommon = useTranslations("common.filters");
  const formatLocale = useFormatLocale();

  const columnLabel = useCallback(
    (columnId: FleetTableColumnId | "sparkline" | "sector" | "assetClass") =>
      t(`columns.${columnId}`),
    [t],
  );

  const presetLabel = useCallback(
    (preset: FleetColumnPreset) => t(`presets.${preset}`),
    [t],
  );

  const assetClassFilterLabel = useCallback(
    (value: FleetAssetClassFilterKey | string) => {
      if (
        (FLEET_ASSET_CLASS_FILTER_KEYS as readonly string[]).includes(value)
      ) {
        return t(`assetClass.${value as FleetAssetClassFilterKey}`);
      }
      return value.replace(/_/g, " ");
    },
    [t],
  );

  const priceFeedStatusLabel = useCallback(
    (status: PriceFeedStatus, options?: { priceUnavailable?: boolean }) => {
      // Coin with no verified feed: say so instead of the generic "No feed".
      if (options?.priceUnavailable) return t("priceFeed.priceUnavailable");
      if ((PRICE_FEED_STATUS_KEYS as readonly string[]).includes(status)) {
        return t(`priceFeed.${status}`);
      }
      return "";
    },
    [t],
  );

  const reconcileBadgeLabel = useCallback(
    (reconcile: FleetReconcile | null | undefined) => {
      const key = reconcile ? fleetReconcileBadgeKey(reconcile) : null;
      return key ? t(`reconcile.badges.${key}`) : "";
    },
    [t],
  );

  const reconcileQuantityHint = useCallback(
    (input: {
      fleetQuantity: number;
      logbookNetQuantity: number;
      hasLogbookEvents: boolean;
    }) =>
      fleetReconcileQuantityHint(
        (key, values) => (values ? formatMessage(t.raw(key), values) : t(key)),
        formatLocale,
        input,
      ),
    [formatLocale, t],
  );

  const accountDisplayName = useAccountDisplayName();
  const formatAccountSelectionLabel = useCallback(
    (names: readonly string[]) =>
      localizedAccountSelectionLabel(
        names.map((name) => accountDisplayName(name)),
        (key, values) => tCommon(key, values),
      ),
    [accountDisplayName, tCommon],
  );

  return useMemo(
    () => ({
      viewModes: [
        { value: "all" as FleetViewMode, label: t("viewAll"), shortcut: "⌘⇧1" },
        {
          value: "equities" as FleetViewMode,
          label: t("viewEquities"),
          shortcut: "⌘⇧2",
        },
        {
          value: "cash" as FleetViewMode,
          label: t("viewCash"),
          shortcut: "⌘⇧3",
        },
        { value: "btc" as FleetViewMode, label: t("viewBtc"), shortcut: "⌘⇧4" },
        { value: "xbt" as FleetViewMode, label: t("viewXbt"), shortcut: "⌘⇧5" },
        {
          value: "statement" as FleetViewMode,
          label: t("viewStatement"),
          shortcut: "⌘⇧6",
        },
      ],
      bitcoinSleeve: t("bitcoinSleeve"),
      viewXbtReference: t("viewXbtReference"),
      barNoFleetLabel: t("barNoFleetLabel"),
      barNoFleetHint: t("barNoFleetHint"),
      refreshNoFleetTitle: t("refreshNoFleetTitle"),
      refreshNoFleetDescription: t("refreshNoFleetDescription"),
      scanNoFleetTitle: t("scanNoFleetTitle"),
      scanNoFleetDescription: t("scanNoFleetDescription"),
      emptyTitle: t("emptyTitle"),
      emptyDescription: t("emptyDescription"),
      emptyCtaLogbook: t("emptyCtaLogbook"),
      emptyCtaImport: t("emptyCtaImport"),
      emptyCtaAccounts: t("emptyCtaAccounts"),
      emptyCtaBridge: t("emptyCtaBridge"),
      emptyCtaFleet: t("emptyCtaFleet"),
      emptyCtaFleetTable: t("emptyCtaFleetTable"),
      accountEmptyTitle: t.raw("accountEmptyTitle") as string,
      accountEmptyDescription: t("accountEmptyDescription"),
      accountEmptyDescriptionCash: t("accountEmptyDescriptionCash"),
      accountEmptyDescriptionBtcWallet: t("accountEmptyDescriptionBtcWallet"),
      accountEmptyDescriptionBtc: t("accountEmptyDescriptionBtc"),
      accountEmptyCtaTrade: t("accountEmptyCtaTrade"),
      accountEmptyCtaCash: t("accountEmptyCtaCash"),
      accountEmptyCtaBtcWallet: t("accountEmptyCtaBtcWallet"),
      accountEmptyCtaBtc: t("accountEmptyCtaBtc"),
      accountEmptyViewLogbook: t("accountEmptyViewLogbook"),
      filteredEmptyTitle: t("filteredEmptyTitle"),
      filteredEmptyClear: t("filteredEmptyClear"),
      columnKeys: FLEET_TABLE_COLUMN_KEYS,
      presetKeys: FLEET_COLUMN_PRESET_KEYS,
      columnLabel,
      presetLabel,
      assetClassFilterLabel,
      priceFeedStatusLabel,
      reconcileBadgeLabel,
      reconcileQuantityHint,
      formatAccountSelectionLabel,
      accountDisplayName,
      priceMark: {
        lastMarkedRelative: (time: string) =>
          formatMessage(t.raw("priceMark.lastMarkedRelative"), { time }),
        lastMarkedClock: (time: string) =>
          formatMessage(t.raw("priceMark.lastMarkedClock"), { time }),
        lastMarkedRelativeClock: (time: string, clock: string) =>
          formatMessage(t.raw("priceMark.lastMarkedRelativeClock"), {
            time,
            clock,
          }),
        noMarkYet: t("priceMark.noMarkYet"),
        feedLine: (status: string) =>
          formatMessage(t.raw("priceMark.feedLine"), { status }),
        listingLine: (ticker: string) =>
          formatMessage(t.raw("priceMark.listingLine"), { ticker }),
        sessionOpen: t("priceMark.sessionOpen"),
        sessionClosed: t("priceMark.sessionClosed"),
        sessionAlwaysOpen: t("priceMark.sessionAlwaysOpen"),
        sessionClosedChip: t("priceMark.sessionClosedChip"),
        delayedChip: t("priceMark.delayedChip"),
        ariaWithDetail: (price: string, detail: string) =>
          formatMessage(t.raw("priceMark.ariaWithDetail"), { price, detail }),
        missingQuote: t("priceMark.missingQuote"),
        staleQuote: t("priceMark.staleQuote"),
      },
      fxTooltip: {
        nativeLabel: t("fxTooltip.nativeLabel"),
        rateLine: (native: string, rate: string, base: string) =>
          formatMessage(t.raw("fxTooltip.rateLine"), { native, rate, base }),
        asOf: (time: string) =>
          formatMessage(t.raw("fxTooltip.asOf"), { time }),
        stale: t("fxTooltip.stale"),
        staleRefreshHint: t("fxTooltip.staleRefreshHint"),
        ecbReference: (date: string) =>
          formatMessage(t.raw("fxTooltip.ecbReference"), { date }),
        ecbAttribution: t("fxTooltip.ecbAttribution"),
        pending: t("fxTooltip.pending"),
        compact: (native: string, rate: string) =>
          formatMessage(t.raw("fxTooltip.compact"), { native, rate }),
        more: (count: number) =>
          formatMessage(t.raw("fxTooltip.more"), { count }),
        pairsAria: (line: string) =>
          formatMessage(t.raw("fxTooltip.pairsAria"), { line }),
        ariaFull: (
          baseAmount: string,
          base: string,
          nativeAmount: string,
          rateLine: string,
        ) =>
          formatMessage(t.raw("fxTooltip.ariaFull"), {
            baseAmount,
            base,
            nativeAmount,
            rateLine,
          }),
        ariaPending: (baseAmount: string, currency: string, base: string) =>
          formatMessage(t.raw("fxTooltip.ariaPending"), {
            baseAmount,
            currency,
            base,
          }),
      },
      columnHints: {
        sparklineTrend: t("columnHints.sparklineTrend"),
        perShare: t("columnHints.perShare"),
        perShareSuffix: t("columnHints.perShareSuffix"),
        unrealizedPnlAria: t("columnHints.unrealizedPnlAria"),
        sincePurchase: t("columnHints.sincePurchase"),
        vsPreviousDay: t("columnHints.vsPreviousDay"),
      },
      toolbar: {
        searchLabel: t("toolbar.searchLabel"),
        searchPlaceholder: t("toolbar.searchPlaceholder"),
        clearSearchAria: t("toolbar.clearSearchAria"),
        sections: {
          view: t("toolbar.sections.view"),
          search: t("toolbar.sections.search"),
          account: t("toolbar.sections.account"),
          assetClass: t("toolbar.sections.assetClass"),
          priceFeed: t("toolbar.sections.priceFeed"),
        },
        filterViewLegend: t("toolbar.filterViewLegend"),
        filterAssetClassLegend: t("toolbar.filterAssetClassLegend"),
        filterPriceFeedLegend: t("toolbar.filterPriceFeedLegend"),
        needsFeedFilter: (count: number) =>
          formatMessage(t.raw("toolbar.needsFeedFilter"), { count }),
        filter: t("toolbar.filter"),
        import: t("toolbar.import"),
        columnPresetAria: t("toolbar.columnPresetAria"),
        columnsMenu: t("toolbar.columnsMenu"),
        tableOptionsAria: t("toolbar.tableOptionsAria"),
        displayMenu: t("toolbar.displayMenu"),
        pnlVisualBars: t("toolbar.pnlVisualBars"),
        actionsMenu: t("toolbar.actionsMenu"),
        enterMenu: t("toolbar.enterMenu"),
        downloadMenu: t("toolbar.downloadMenu"),
        exportCsv: t("toolbar.exportCsv"),
        logTradeManually: t("toolbar.logTradeManually"),
      },
      preciousMetal: {
        filter: t("preciousMetal.filter"),
        metalLabel: (metal: string) => {
          const labels: Record<string, string> = {
            gold: t("preciousMetal.metals.gold"),
            silver: t("preciousMetal.metals.silver"),
            platinum: t("preciousMetal.metals.platinum"),
            palladium: t("preciousMetal.metals.palladium"),
            other: t("preciousMetal.metals.other"),
          };
          return labels[metal] ?? t("preciousMetal.badge");
        },
        sheetLine: (metal: string) =>
          formatMessage(t.raw("preciousMetal.sheet"), { metal }),
      },
      export: {
        export: t("export.export"),
        exportAria: t("export.exportAria"),
        csv: t("export.csv"),
        pdfReport: t("export.pdfReport"),
        pdfPreparing: t("export.pdfPreparing"),
      },
      pdf: {
        title: t("pdf.title"),
        heroLabel: t("pdf.heroLabel"),
        positions: t("pdf.positions"),
        unrealized: t("pdf.unrealized"),
        costBasis: t("pdf.costBasis"),
        weightOfAum: t("pdf.weightOfAum"),
        topHoldings: t("pdf.topHoldings"),
        detailTitle: t("pdf.detailTitle"),
        brand: t("pdf.brand"),
        confidential: t("pdf.confidential"),
        personalData: t("pdf.personalData"),
        generatedTemplate: t.raw("pdf.generated") as string,
        footer: t("pdf.footer"),
        footerSecondary: t("pdf.footerSecondary"),
        pageOf: t.raw("pdf.pageOf") as string,
        showingOf: t.raw("pdf.showingOf") as string,
        truncatedCsvHint: t("pdf.truncatedCsv"),
        refTemplate: t.raw("pdf.ref") as string,
      },
      statusDots: {
        configureFeedAria: (status: string) =>
          formatMessage(t.raw("statusDots.configureFeedAria"), { status }),
        clickToFix: t("statusDots.clickToFix"),
      },
      table: {
        noMatchFilters: t("table.noMatchFilters"),
        viewPositionAria: (symbol: string) =>
          formatMessage(t.raw("table.viewPositionAria"), { symbol }),
        editNicknameAria: (symbol: string) =>
          formatMessage(t.raw("table.editNicknameAria"), { symbol }),
        totals: (count: number) =>
          formatMessage(t.raw("table.totals"), { count }),
        filteredAum: t("table.filteredAum"),
        rebuiltFromLogbook: t("table.rebuiltFromLogbook"),
        couldNotRebuild: t("table.couldNotRebuild"),
      },
      mobileCards: {
        ariaLabel: t("mobileCards.ariaLabel"),
        noMatchFilters: t("mobileCards.noMatchFilters"),
        value: t("mobileCards.value"),
        pnl: t("mobileCards.pnl"),
        day: t("mobileCards.day"),
        dayUnavailableNote: t("mobileCards.dayUnavailableNote"),
        price: t("mobileCards.price"),
        weight: t("mobileCards.weight"),
        feedFix: (status: string) =>
          formatMessage(t.raw("mobileCards.feedFix"), { status }),
      },
      hero: {
        label: t("hero.label"),
        onCost: (pct: string) => formatMessage(t.raw("hero.onCost"), { pct }),
        value: (amount: string) =>
          formatMessage(t.raw("hero.value"), { amount }),
        cost: (amount: string) => formatMessage(t.raw("hero.cost"), { amount }),
        exCash: (amount: string) =>
          formatMessage(t.raw("hero.exCash"), { amount }),
        noPnl: t("hero.noPnl"),
        contributionTitle: t("hero.contributionTitle"),
        contributionOpen: t("hero.contributionOpen"),
        contributionClose: t("hero.contributionClose"),
        // ICU plural: next-intl formats it; formatMessage only fills `{var}`.
        contributionMore: (count: number) =>
          t("hero.contributionMore", { count }),
        contributionNote: t("hero.contributionNote"),
        contributionRowAria: (name: string, amount: string) =>
          formatMessage(t.raw("hero.contributionRowAria"), { name, amount }),
        contributionRankHigher: (places: number) =>
          formatMessage(t.raw("hero.contributionRankHigher"), { places }),
        contributionRankLower: (places: number) =>
          formatMessage(t.raw("hero.contributionRankLower"), { places }),
        contributionRankNote: t("hero.contributionRankNote"),
        sleeveFilterAria: t("hero.sleeveFilterAria"),
      },
      segmentAriaLabel: t("segmentAriaLabel"),
      sectionShow: t("sectionShow"),
      sectionHide: t("sectionHide"),
      sectionDayChange: t("sectionDayChange"),
      sectionDayChangeHint: t("sectionDayChangeHint"),
      statusStrip: {
        expandAria: t("statusStrip.expandAria"),
        aum: t("statusStrip.aum"),
        unrealizedPnl: t("statusStrip.unrealizedPnl"),
        positions: t("statusStrip.positions"),
        positionSingular: t("statusStrip.positionSingular"),
        positionPlural: t("statusStrip.positionPlural"),
        accountSingular: t("statusStrip.accountSingular"),
        accountPlural: t("statusStrip.accountPlural"),
        driftBadge: (count: number) =>
          formatMessage(t.raw("statusStrip.driftBadge"), { count }),
        totalAum: t("statusStrip.totalAum"),
        treasuryBreakdown: (
          equities: string,
          cash: string,
          btc: string,
          cashLabel: string,
          btcQty?: string,
        ) =>
          btcQty
            ? formatMessage(t.raw("statusStrip.treasuryBreakdownWithBtcQty"), {
                equities,
                cash,
                btc,
                cashLabel,
                btcQty,
              })
            : formatMessage(t.raw("statusStrip.treasuryBreakdown"), {
                equities,
                cash,
                btc,
                cashLabel,
              }),
        onCostBasis: (pct: string) =>
          formatMessage(t.raw("statusStrip.onCostBasis"), { pct }),
        costBasis: t("statusStrip.costBasis"),
        outOfSync: (count: number) =>
          formatMessage(t.raw("statusStrip.outOfSync"), { count }),
        syncing: t("statusStrip.syncing"),
        syncFromLogbook: t("statusStrip.syncFromLogbook"),
        rebuilding: t("statusStrip.rebuilding"),
        rebuildAllBackfill: t("statusStrip.rebuildAllBackfill"),
      },
      sheet: {
        eyebrow: t("sheet.eyebrow"),
        closeAria: t("sheet.closeAria"),
        actionsAria: t("sheet.actionsAria"),
        detailsSection: t("sheet.detailsSection"),
        edit: t("sheet.edit"),
        openLogbook: t("sheet.openLogbook"),
        rebuilding: t("sheet.rebuilding"),
        rebuildFromLogbook: t("sheet.rebuildFromLogbook"),
        snapshotTitle: t("sheet.snapshotTitle"),
        priceSection: t("sheet.priceSection"),
        periodChange: (pct: string) =>
          formatMessage(t.raw("sheet.periodChange"), { pct }),
        chartRangeAria: t("sheet.chartRangeAria"),
        chartRange90d: t("sheet.chartRange90d"),
        chartRangeHolding: t("sheet.chartRangeHolding"),
        chartRangeOpened: t("sheet.chartRangeOpened"),
        chartTapeFrom: (date: string) =>
          formatMessage(t.raw("sheet.chartTapeFrom"), { date }),
        chartExtending: t("sheet.chartExtending"),
        chartExtendAction: t("sheet.chartExtendAction"),
        chartSma200: t("sheet.chartSma200"),
        noPriceHistory: t("sheet.noPriceHistory"),
        recentLogbookEvents: t("sheet.recentLogbookEvents"),
        positionNotes: t("sheet.positionNotes"),
        summaryAria: t("sheet.summaryAria"),
        marketValue: t("sheet.marketValue"),
        openLogbookEventAria: (type: string, date: string) =>
          formatMessage(t.raw("sheet.openLogbookEventAria"), { type, date }),
        chartClose: t("sheet.chartClose"),
        chartEventLine: (type: string, quantity: string, price: string) =>
          formatMessage(t.raw("sheet.chartEventLine"), {
            type,
            quantity,
            price,
          }),
        chartEventLineNoPrice: (type: string, quantity: string) =>
          formatMessage(t.raw("sheet.chartEventLineNoPrice"), {
            type,
            quantity,
          }),
        chartMarkAria: (type: string, date: string) =>
          formatMessage(t.raw("sheet.chartMarkAria"), { type, date }),
        labels: {
          quantity: t("sheet.labels.quantity"),
          avgCost: t("sheet.labels.avgCost"),
          lastPrice: t("sheet.labels.lastPrice"),
          dayChangePct: t("sheet.labels.dayChangePct"),
          sharePnl: t("sheet.labels.sharePnl"),
          marketValue: t("sheet.labels.marketValue"),
          costBasis: t("sheet.labels.costBasis"),
          unrealizedPnl: t("sheet.labels.unrealizedPnl"),
          weight: t("sheet.labels.weight"),
          lastActivity: t("sheet.labels.lastActivity"),
          lastDividend: t("sheet.labels.lastDividend"),
          ev: t("sheet.labels.ev"),
          ebitda: t("sheet.labels.ebitda"),
        },
        tableMetricsTitle: t("sheet.tableMetricsTitle"),
        fundamentals: {
          title: t("sheet.fundamentals.title"),
          asOf: (date: string) =>
            formatMessage(t.raw("sheet.fundamentals.asOf"), { date }),
          metrics: {
            peTtm: t("sheet.fundamentals.metrics.peTtm"),
            roic: t("sheet.fundamentals.metrics.roic"),
            revenueGrowthYoy: t("sheet.fundamentals.metrics.revenueGrowthYoy"),
            netDebtToEbitda: t("sheet.fundamentals.metrics.netDebtToEbitda"),
            dividendYield: t("sheet.fundamentals.metrics.dividendYield"),
          },
        },
        cash: {
          eyebrow: t("sheet.cash.eyebrow"),
          title: (accountName: string, symbol: string) =>
            formatMessage(t.raw("sheet.cash.title"), { accountName, symbol }),
          snapshotTitle: t("sheet.cash.snapshotTitle"),
          balanceSection: t("sheet.cash.balanceSection"),
          periodChange: (pct: string) =>
            formatMessage(t.raw("sheet.cash.periodChange"), { pct }),
          noBalanceHistory: t("sheet.cash.noBalanceHistory"),
          recentMovements: t("sheet.cash.recentMovements"),
          accountNotes: t("sheet.cash.accountNotes"),
          recordMovement: t("sheet.cash.recordMovement"),
          editLabel: t("sheet.cash.editLabel"),
          chartBalance: t("sheet.cash.chartBalance"),
          nativeBalance: (amount: string, currency: string) =>
            formatMessage(t.raw("sheet.cash.nativeBalance"), {
              amount,
              currency,
            }),
          labels: {
            balance: t("sheet.cash.labels.balance"),
            currency: t("sheet.cash.labels.currency"),
            lastActivity: t("sheet.cash.labels.lastActivity"),
            weight: t("sheet.cash.labels.weight"),
          },
        },
      },
      formSheet: {
        eyebrow: t("formSheet.eyebrow"),
        description: t("formSheet.description"),
        qtyPreview: (quantity: string) =>
          formatMessage(t.raw("formSheet.qtyPreview"), { quantity }),
        avgPreview: (amount: string) =>
          formatMessage(t.raw("formSheet.avgPreview"), { amount }),
        marketPreview: t("formSheet.marketPreview"),
        viewLogbookEvents: t("formSheet.viewLogbookEvents"),
        name: t("formSheet.name"),
        namePlaceholder: t("formSheet.namePlaceholder"),
        nickname: t("formSheet.nickname"),
        nicknamePlaceholder: t("formSheet.nicknamePlaceholder"),
        nicknameHint: t("formSheet.nicknameHint"),
        positionNotes: t("formSheet.positionNotes"),
        positionNotesPlaceholder: t("formSheet.positionNotesPlaceholder"),
        deletePosition: t("formSheet.deletePosition"),
        cancel: t("formSheet.cancel"),
        saveMetadata: t("formSheet.saveMetadata"),
        feedVerifyHint: t("formSheet.feedVerifyHint"),
        feedSaveRequiresTest: t("formSheet.feedSaveRequiresTest"),
        feedSaveRequiresTestTitle: t("formSheet.feedSaveRequiresTestTitle"),
        deleteTitle: t("formSheet.deleteTitle"),
        deleteDescription: (symbol: string) =>
          formatMessage(t.raw("formSheet.deleteDescription"), { symbol }),
        deleteConfirm: t("formSheet.deleteConfirm"),
      },
      cashTable: {
        account: t("cashTable.account"),
        date: t("cashTable.date"),
        description: t("cashTable.description"),
        amount: t("cashTable.amount"),
        balance: t("cashTable.balance"),
        weight: t("cashTable.weight"),
        empty: t("cashTable.empty"),
        mobileListAria: t("cashTable.mobileListAria"),
        mobileLast: (date: string) =>
          formatMessage(t.raw("cashTable.mobileLast"), { date }),
        /** @deprecated Prefer labeled Wert/Gewicht + mobileLast on mobile rows. */
        mobileMeta: (date: string, weight: string) =>
          formatMessage(t.raw("cashTable.mobileMeta"), { date, weight }),
      },
      btcTable: {
        wallet: t("btcTable.wallet"),
        qty: t("btcTable.qty"),
        baseCurrencyValue: (currency: string) =>
          formatMessage(t.raw("btcTable.baseCurrencyValue"), { currency }),
        dayChange: t("btcTable.dayChange"),
        pnl: t("btcTable.pnl"),
        feed: t("btcTable.feed"),
        chainWatch: t("btcTable.chainWatch"),
        empty: t("btcTable.empty"),
        mobileListAria: t("btcTable.mobileListAria"),
        cfdMark: t("btcTable.cfdMark"),
        btcQty: (qty: string) =>
          formatMessage(t.raw("btcTable.btcQty"), { qty }),
        mobileMeta: (qty: string, change: string) =>
          formatMessage(t.raw("btcTable.mobileMeta"), { qty, change }),
      },
      reconcile: {
        needsFeed: t("reconcile.needsFeed"),
      },
      toast: {
        exported: t("toast.exported"),
        exportedDescription: (count: number) =>
          formatMessage(t.raw("toast.exportedDescription"), { count }),
        nothingToExport: t("toast.nothingToExport"),
        pdfDownloaded: t("toast.pdfDownloaded"),
        pdfFailed: t("toast.pdfFailed"),
        fleetSynced: t("toast.fleetSynced"),
        healedDescription: (count: number) =>
          t("toast.healedDescription", { count }),
        fleetInSync: t("toast.fleetInSync"),
        fleetInSyncDescription: t("toast.fleetInSyncDescription"),
        someDriftRemains: t("toast.someDriftRemains"),
        someDriftRemainsDescription: (count: number) =>
          t("toast.someDriftRemainsDescription", { count }),
        noHealableDrift: t("toast.noHealableDrift"),
        noHealableDriftDescription: t("toast.noHealableDriftDescription"),
        couldNotReconcile: t("toast.couldNotReconcile"),
        rebuiltFromLogbook: t("toast.rebuiltFromLogbook"),
        couldNotRebuild: t("toast.couldNotRebuild"),
        refreshTitle: t("toast.refreshTitle"),
        refreshFailed: t("toast.refreshFailed"),
        refreshMarked: (count: number) => t("toast.refreshMarked", { count }),
        refreshPartial: (count: number) => t("toast.refreshPartial", { count }),
        dataRefreshFailed: t("toast.dataRefreshFailed"),
        positionUpdated: t("toast.positionUpdated"),
        couldNotSave: t("toast.couldNotSave"),
        positionDeleted: t("toast.positionDeleted"),
        couldNotDelete: t("toast.couldNotDelete"),
        testQuoteRequired: t("toast.testQuoteRequired"),
      },
    }),
    [
      t,
      columnLabel,
      presetLabel,
      assetClassFilterLabel,
      priceFeedStatusLabel,
      reconcileBadgeLabel,
      reconcileQuantityHint,
      formatAccountSelectionLabel,
      accountDisplayName,
    ],
  );
}

export type FleetCopy = ReturnType<typeof useFleetCopy>;
