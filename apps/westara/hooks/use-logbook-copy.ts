"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useAccountDisplayName } from "@/hooks/use-account-display-name";

import { btcWalletChainOrBitcoin } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  isBtcAccountType,
  isBtcExchangeAccountType,
  isBtcWalletAccountType,
  isCashAccountType,
  isMembershipAccountType,
  ledgerAmountUnitForAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  localizedAccountSelectionLabel,
  localizedYearRangeLabel,
} from "@/lib/captain/core/filter-copy-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import { LOGBOOK_BULK_MIXED_VALUE_PREFIX } from "@/lib/captain/reports/logbook-bulk-identifiers-shared";
import type {
  LogbookPayloadErrorCode,
  LogbookPayloadErrorParams,
} from "@/lib/captain/reports/logbook-form-shared";
import { formatMessage } from "@/lib/i18n/message-format";

const LOGBOOK_TYPE_KEYS = [
  "all",
  "buy",
  "sell",
  "dividend",
  "stock_split",
  "transfer_in",
  "transfer_out",
  "opening_balance",
  "fee",
] as const;

export type LogbookTypeFilterKey = (typeof LOGBOOK_TYPE_KEYS)[number];

export type BulkIdentifierPatchErrorCode =
  | "invalidTicker"
  | "selectAccount"
  | "enableField";

export function useLogbookCopy() {
  const t = useTranslations("logbook");
  const tCommon = useTranslations("common.filters");
  const accountDisplayName = useAccountDisplayName();

  const typeFilterOptions = useMemo(
    () =>
      LOGBOOK_TYPE_KEYS.map((value) => ({
        value,
        label: t(`types.${value}`),
      })),
    [t],
  );

  const typeFilterLabel = useCallback(
    (type: string) => {
      if ((LOGBOOK_TYPE_KEYS as readonly string[]).includes(type)) {
        return t(`types.${type as LogbookTypeFilterKey}`);
      }
      return type.replace(/_/g, " ");
    },
    [t],
  );

  const allTypesLabel = t("types.all");

  const ledgerTypeLabel = useCallback(
    (accountType: string | null | undefined, type: string) => {
      if (isMembershipAccountType(accountType)) {
        if (type === "transfer_in") return t("form.membershipMoves.payIn");
        if (type === "transfer_out") return t("form.membershipMoves.payOut");
      }
      return typeFilterLabel(type);
    },
    [t, typeFilterLabel],
  );

  const formTitle = useCallback(
    (
      accountType: string | null | undefined,
      isCreate: boolean,
      transactionType?: TransactionType,
      network?: string | null,
    ) => {
      const xbtWallet =
        isBtcWalletAccountType(accountType) &&
        btcWalletChainOrBitcoin(network) === "xbt";
      if (!isCreate) {
        if (isCashAccountType(accountType))
          return t("form.titles.editCashEntry");
        if (isMembershipAccountType(accountType)) {
          return t("form.titles.editMembership");
        }
        if (xbtWallet) return t("form.titles.editXbtEntry");
        if (isBtcWalletAccountType(accountType)) {
          return t("form.titles.editBtcEntry");
        }
        return t("form.titles.editTransaction");
      }
      if (isCashAccountType(accountType)) return t("form.titles.recordCash");
      if (isMembershipAccountType(accountType)) {
        return t("form.titles.recordMembership");
      }
      if (xbtWallet) return t("form.titles.recordXbtBalance");
      if (isBtcWalletAccountType(accountType)) {
        return t("form.titles.recordBtcBalance");
      }
      if (
        isBtcExchangeAccountType(accountType) &&
        transactionType === "opening_balance"
      ) {
        return t("form.titles.setBtcOpening");
      }
      if (isBtcAccountType(accountType))
        return t("form.titles.logBtcTransaction");
      return t("form.titles.logTrade");
    },
    [t],
  );

  const formDescription = useCallback(
    (
      accountType: string | null | undefined,
      isCreate: boolean,
      transactionType?: TransactionType,
    ) => {
      if (!isCreate) return t("form.descriptions.editEntry");
      if (isCashAccountType(accountType))
        return t("form.descriptions.cashCreate");
      if (isMembershipAccountType(accountType)) {
        return t("form.descriptions.membershipCreate");
      }
      if (isBtcWalletAccountType(accountType)) {
        return t("form.descriptions.btcWalletCreate");
      }
      if (
        isBtcExchangeAccountType(accountType) &&
        transactionType === "opening_balance"
      ) {
        return t("form.descriptions.btcExchangeOpeningCreate");
      }
      if (isBtcAccountType(accountType))
        return t("form.descriptions.btcCreate");
      return t("form.descriptions.tradeCreate");
    },
    [t],
  );

  const ledgerEditTitle = useCallback(
    (accountType: string | null | undefined, network?: string | null) => {
      if (isCashAccountType(accountType)) return t("form.titles.editCashEntry");
      if (isMembershipAccountType(accountType)) {
        return t("form.titles.editMembership");
      }
      if (
        isBtcWalletAccountType(accountType) &&
        btcWalletChainOrBitcoin(network) === "xbt"
      ) {
        return t("form.titles.editXbtEntry");
      }
      if (isBtcWalletAccountType(accountType))
        return t("form.titles.editBtcEntry");
      return t("form.titles.editTransaction");
    },
    [t],
  );

  const ledgerCreateBreadcrumb = useCallback(
    (accountType: string | null | undefined, network?: string | null) => {
      if (isCashAccountType(accountType)) return t("form.titles.recordCash");
      if (isMembershipAccountType(accountType)) {
        return t("form.titles.recordMembership");
      }
      if (
        isBtcWalletAccountType(accountType) &&
        btcWalletChainOrBitcoin(network) === "xbt"
      ) {
        return t("form.titles.recordXbtBalance");
      }
      if (isBtcWalletAccountType(accountType)) {
        return t("form.titles.recordBtcBalance");
      }
      return t("form.titles.logNewTransaction");
    },
    [t],
  );

  const ledgerBaseValueLabel = useCallback(
    (baseCurrency = "EUR") => {
      const code = baseCurrency.trim().toUpperCase() || "EUR";
      return formatMessage(t.raw("form.ledger.fiatPrice"), { code });
    },
    [t],
  );

  const ledgerBaseValueHint = useCallback(
    (
      accountType: string | null | undefined,
      baseCurrency = "EUR",
      network?: string | null,
    ) => {
      const code = baseCurrency.trim().toUpperCase() || "EUR";
      if (
        isBtcWalletAccountType(accountType) &&
        btcWalletChainOrBitcoin(network) === "xbt"
      ) {
        return formatMessage(t.raw("form.ledger.fiatPriceXbtHint"), { code });
      }
      if (isBtcWalletAccountType(accountType)) {
        return formatMessage(t.raw("form.ledger.fiatPriceBtcHint"), { code });
      }
      return formatMessage(t.raw("form.ledger.fiatPriceHint"), { code });
    },
    [t],
  );

  const ledgerPricePerBtcLabel = useCallback(
    (baseCurrency = "EUR", network?: string | null) => {
      const code = baseCurrency.trim().toUpperCase() || "EUR";
      const xbt = btcWalletChainOrBitcoin(network) === "xbt";
      return formatMessage(
        t.raw(xbt ? "form.ledger.pricePerXbt" : "form.ledger.pricePerBtc"),
        { code },
      );
    },
    [t],
  );

  const ledgerQuantityFieldLabel = useCallback(
    (
      accountType: string | null | undefined,
      currency = "EUR",
      network?: string | null,
    ) => {
      if (
        isBtcWalletAccountType(accountType) &&
        btcWalletChainOrBitcoin(network) === "xbt"
      ) {
        return t("form.ledger.xbtAmount");
      }
      if (isBtcWalletAccountType(accountType))
        return t("form.ledger.btcAmount");
      const unit = ledgerAmountUnitForAccountType(
        accountType,
        currency,
        network,
      );
      return formatMessage(t.raw("form.ledger.amountUnit"), { unit });
    },
    [t],
  );

  const exchangePlaceholder = useCallback(
    (accountType: string | null | undefined) => {
      if (isCashAccountType(accountType))
        return t("form.exchangePlaceholders.cash");
      if (isBtcAccountType(accountType))
        return t("form.exchangePlaceholders.btc");
      return t("form.exchangePlaceholders.equities");
    },
    [t],
  );

  const bulkValidationMessage = useCallback(
    (code: BulkIdentifierPatchErrorCode) => t(`bulk.validation.${code}`),
    [t],
  );

  const formatBulkSummarizedValue = useCallback(
    (value: string) => {
      if (value.startsWith(LOGBOOK_BULK_MIXED_VALUE_PREFIX)) {
        const count = value.slice(LOGBOOK_BULK_MIXED_VALUE_PREFIX.length);
        return formatMessage(t.raw("bulk.mixed"), { count });
      }
      return value;
    },
    [t],
  );

  const formatCount = useCallback(
    (count: number, formatLocale: string) => count.toLocaleString(formatLocale),
    [],
  );

  const formatYearRangeLabel = useCallback(
    (years: readonly number[]) =>
      localizedYearRangeLabel(years, (key, values) => tCommon(key, values)),
    [tCommon],
  );

  const formatAccountSelectionLabel = useCallback(
    (names: readonly string[], allLabel?: string, maxNames = 2) =>
      localizedAccountSelectionLabel(
        names.map((name) => accountDisplayName(name)),
        (key, values) => tCommon(key, values),
        { allLabel, maxNames },
      ),
    [accountDisplayName, tCommon],
  );

  const bulkDescription = useCallback(
    (count: number, formatLocale: string) => {
      const countLabel =
        count === 1
          ? t("bulk.transactionSingular")
          : t("bulk.transactionPlural");
      return formatMessage(t.raw("bulk.description"), {
        count: formatCount(count, formatLocale),
        countLabel,
      });
    },
    [t, formatCount],
  );

  return useMemo(
    () => ({
      typeFilterOptions,
      typeFilterLabel,
      ledgerTypeLabel,
      snapshotHolding: t("snapshotHolding"),
      balanceAdjustment: t("balanceAdjustment"),
      balanceAdjustmentName: t("balanceAdjustmentName"),
      balanceAdjustmentHint: t("balanceAdjustmentHint"),
      balanceAdjustmentHelp: t("balanceAdjustmentHelp"),
      balanceAdjustmentHelpAria: t("balanceAdjustmentHelpAria"),
      balanceAdjustmentHelpLink: t("balanceAdjustmentHelpLink"),
      allTypesLabel,
      scopedTypeFilterOptions: typeFilterOptions.filter(
        (option) => option.value !== "all",
      ),
      formTitle,
      formDescription,
      ledgerEditTitle,
      ledgerCreateBreadcrumb,
      ledgerBaseValueLabel,
      ledgerBaseValueHint,
      ledgerPricePerBtcLabel,
      ledgerQuantityFieldLabel,
      exchangePlaceholder,
      bulkValidationMessage,
      formatBulkSummarizedValue,
      formatCount,
      bulkDescription,
      toolbar: {
        searchPlaceholder: t("toolbar.searchPlaceholder"),
        searchAria: t("toolbar.searchAria"),
        clearSearchAria: t("toolbar.clearSearchAria"),
        optionsAria: t("toolbar.optionsAria"),
        actions: t("toolbar.actions"),
        importCsv: t("toolbar.importCsv"),
        importFile: t("toolbar.importFile"),
        importButton: t("toolbar.importButton"),
        logTradeManually: t("toolbar.logTradeManually"),
        selectRows: t("toolbar.selectRows"),
        doneSelecting: t("toolbar.doneSelecting"),
        restoreJson: t("toolbar.restoreJson"),
        exportCsv: t("toolbar.exportCsv"),
        exportMatching: t("toolbar.exportMatching"),
        exportAll: t("toolbar.exportAll"),
        exportFormatCsv: t("toolbar.exportFormatCsv"),
        exportFormatJson: t("toolbar.exportFormatJson"),
        editAllMatching: t("toolbar.editAllMatching"),
        filterByYear: t("toolbar.filterByYear"),
        filterByAccount: t("toolbar.filterByAccount"),
        filterByType: t("toolbar.filterByType"),
        rowLayoutAria: t("toolbar.rowLayoutAria"),
        chronological: t("toolbar.chronological"),
        byTicker: t("toolbar.byTicker"),
      },
      filters: {
        toggle: t("filters.toggle"),
        clearSelectionAria: t("filters.clearSelectionAria"),
        matchingCount: (count: number, formatLocale: string) =>
          formatMessage(t.raw("filters.matchingCount"), {
            count: formatCount(count, formatLocale),
          }),
      },
      form: {
        titles: {
          fallbackTransaction: t("form.titles.fallbackTransaction"),
          logNewTransaction: t("form.titles.logNewTransaction"),
          editTransaction: t("form.titles.editTransaction"),
        },
        descriptions: {
          editSplit: t("form.descriptions.editSplit"),
          editLedger: t("form.descriptions.editLedger"),
          editTradeEntry: t("form.descriptions.editTradeEntry"),
        },
        sections: {
          trade: t("form.sections.trade"),
          assignment: t("form.sections.assignment"),
          moreDetails: t("form.sections.moreDetails"),
          priceListing: t("form.sections.priceListing"),
          account: t("form.sections.account"),
          type: t("form.sections.type"),
          asset: t("form.sections.asset"),
          splitRatio: t("form.sections.splitRatio"),
          financials: t("form.sections.financials"),
          holdingsAndCost: t("form.sections.holdingsAndCost"),
          details: t("form.sections.details"),
        },
        provenance: {
          imported: t("form.provenance.imported"),
          openBanking: t("form.provenance.openBanking"),
          fileImport: t("form.provenance.fileImport"),
          watchOnly: t("form.provenance.watchOnly"),
          source: t("form.provenance.source"),
          orderId: t("form.provenance.orderId"),
          noOrderId: t("form.provenance.noOrderId"),
          entryId: t("form.provenance.entryId"),
        },
        watchOnlyManualWarn: t("form.watchOnlyManualWarn"),
        fields: {
          date: t("form.fields.date"),
          dateAria: t("form.fields.dateAria"),
          title: t("form.fields.title"),
          titlePlaceholder: t("form.fields.titlePlaceholder"),
          notes: t("form.fields.notes"),
          optional: t("form.fields.optional"),
          symbol: t("form.fields.symbol"),
          symbolWknHint: t("form.fields.symbolWknHint"),
          symbolIsinHint: t("form.fields.symbolIsinHint"),
          wkn: t("form.fields.wkn"),
          isin: t("form.fields.isin"),
          wknPlaceholder: t("form.fields.wknPlaceholder"),
          isinPlaceholder: t("form.fields.isinPlaceholder"),
          name: t("form.fields.name"),
          namePlaceholder: t("form.fields.namePlaceholder"),
          quantity: t("form.fields.quantity"),
          price: t("form.fields.price"),
          amount: t("form.fields.amount"),
          tradeValue: t("form.fields.tradeValue"),
          fee: t("form.fields.fee"),
          tax: t("form.fields.tax"),
          netCash: t("form.fields.netCash"),
          netProceeds: t("form.fields.netProceeds"),
          netProceedsHint: t("form.fields.netProceedsHint"),
          netProceedsInvalid: t("form.fields.netProceedsInvalid"),
          netProceedsTooLow: t("form.fields.netProceedsTooLow"),
          netCashBase: (base: string) =>
            formatMessage(t.raw("form.fields.netCashBase"), { base }),
          fxRate: t("form.fields.fxRate"),
          realizedPnl: t("form.fields.realizedPnl"),
          realizedPnlHint: t("form.fields.realizedPnlHint"),
          realizedUnavailable: t("form.fields.realizedUnavailable"),
          realizedLoadError: t("form.fields.realizedLoadError"),
          realizedClippedHint: t("form.fields.realizedClippedHint"),
          realizedBasisUnknown: t("form.fields.realizedBasisUnknown"),
          realizedCurrencyDeferred: t("form.fields.realizedCurrencyDeferred"),
          realizedNoLotsAsOfDate: t("form.fields.realizedNoLotsAsOfDate"),
          currency: t("form.fields.currency"),
          amountNativeHint: t("form.fields.amountNativeHint"),
          fxLocked: (rate: string) =>
            formatMessage(t.raw("form.fields.fxLocked"), { rate }),
          fxLockedHint: t("form.fields.fxLockedHint"),
          exchange: t("form.fields.exchange"),
          shares: t("form.fields.shares"),
          sharesBefore: t("form.fields.sharesBefore"),
          sharesAfter: t("form.fields.sharesAfter"),
          ratio: t("form.fields.ratio"),
          satoshis: t("form.fields.satoshis"),
          btcOpeningAsset: t("form.fields.btcOpeningAsset"),
        },
        ledger: {
          totalPaidPlaceholder: t("form.ledger.totalPaidPlaceholder"),
          zeroPlaceholder: t("form.ledger.zeroPlaceholder"),
          btcAmount: t("form.ledger.btcAmount"),
        },
        btcOpening: {
          hint: (code: string) =>
            formatMessage(t.raw("form.btcOpening.hint"), { code }),
          previewFooter: t("form.btcOpening.previewFooter"),
          quantity: t("form.ledger.btcAmount"),
          price: (code: string) =>
            formatMessage(t.raw("form.ledger.pricePerBtc"), { code }),
          total: (code: string) =>
            formatMessage(t.raw("form.ledger.totalPaid"), { code }),
        },
        split: {
          intro: t("form.split.intro"),
          previewFooter: t("form.split.previewFooter"),
          placeholderBefore: t("form.split.placeholderBefore"),
          placeholderAfter: t("form.split.placeholderAfter"),
        },
        preview: {
          summary: t("form.preview.summary"),
          splitPreview: t("form.preview.splitPreview"),
          openingBalance: t("form.preview.openingBalance"),
          impactPreview: t("form.preview.impactPreview"),
          ledgerAccount: t("form.preview.ledgerAccount"),
          btcExchange: t("form.preview.btcExchange"),
        },
        aria: {
          transactionType: t("form.aria.transactionType"),
          bookingType: t("form.aria.bookingType"),
          formActions: t("form.aria.formActions"),
          saveTransaction: t("form.aria.saveTransaction"),
          ledgerEntrySummary: t("form.aria.ledgerEntrySummary"),
          stockSplitSummary: t("form.aria.stockSplitSummary"),
          btcOpeningSummary: t("form.aria.btcOpeningSummary"),
          tradeImpactSummary: t("form.aria.tradeImpactSummary"),
          closeEditor: t("form.aria.closeEditor"),
          closeBookingEditor: t("form.aria.closeBookingEditor"),
        },
        actions: {
          cancel: t("form.actions.cancel"),
          save: t("form.actions.save"),
          saveChanges: t("form.actions.saveChanges"),
          saveOpeningBalance: t("form.actions.saveOpeningBalance"),
          logTrade: t("form.actions.logTrade"),
          copy: t("form.actions.copy"),
          delete: t("form.actions.delete"),
        },
        emptyAccounts: {
          title: t("form.emptyAccounts.title"),
          description: t("form.emptyAccounts.description"),
          cta: t("form.emptyAccounts.cta"),
        },
        validation: {
          message: (
            code: LogbookPayloadErrorCode,
            params?: LogbookPayloadErrorParams,
          ) =>
            formatMessage(t.raw(`form.validation.${code}`), {
              code: params?.code ?? "",
            }),
        },
        footer: {
          feedUnverifiedMobile: t("form.footer.feedUnverifiedMobile"),
          feedUnverifiedSave: t("form.footer.feedUnverifiedSave"),
          feedUnverifiedPreview: t("form.footer.feedUnverifiedPreview"),
          convertedOnSave: (base: string) =>
            formatMessage(t.raw("form.footer.convertedOnSave"), { base }),
          convertedOnSaveWithRate: t("form.footer.convertedOnSaveWithRate"),
        },
        toast: {
          openingBalanceSaved: t("form.toast.openingBalanceSaved"),
          transactionAdded: t("form.toast.transactionAdded"),
          openingBalanceUpdated: t("form.toast.openingBalanceUpdated"),
          transactionUpdated: t("form.toast.transactionUpdated"),
          transactionCopied: t("form.toast.transactionCopied"),
          transactionRemoved: t("form.toast.transactionRemoved"),
          bookingAdded: t("form.toast.bookingAdded"),
          bookingUpdated: t("form.toast.bookingUpdated"),
          bookingCopied: t("form.toast.bookingCopied"),
          bookingRemoved: t("form.toast.bookingRemoved"),
          couldNotSave: t("form.toast.couldNotSave"),
          couldNotCopy: t("form.toast.couldNotCopy"),
          couldNotDelete: t("form.toast.couldNotDelete"),
          couldNotCopyBooking: t("form.toast.couldNotCopyBooking"),
          couldNotDeleteBooking: t("form.toast.couldNotDeleteBooking"),
          networkError: t("form.toast.networkError"),
          unknownError: t("form.toast.unknownError"),
          failedCreate: t("form.toast.failedCreate"),
          failedUpdate: t("form.toast.failedUpdate"),
          failedCopy: t("form.toast.failedCopy"),
          failedDelete: t("form.toast.failedDelete"),
          failedCreateBooking: t("form.toast.failedCreateBooking"),
          failedUpdateBooking: t("form.toast.failedUpdateBooking"),
          failedCopyBooking: t("form.toast.failedCopyBooking"),
          failedDeleteBooking: t("form.toast.failedDeleteBooking"),
          possibleDuplicate: t("form.toast.possibleDuplicate"),
          possibleDuplicateDescription: (importedHint: string) =>
            formatMessage(t.raw("form.toast.possibleDuplicateDescription"), {
              imported: importedHint,
            }),
          possibleDuplicateImported: t("form.toast.possibleDuplicateImported"),
          saveAnyway: t("form.toast.saveAnyway"),
          reviewCancel: t("form.toast.reviewCancel"),
        },
        delete: {
          title: t("form.delete.title"),
          description: t("form.delete.description"),
          cancel: t("form.delete.cancel"),
          confirm: t("form.delete.confirm"),
        },
        deleteBooking: {
          title: t("form.deleteBooking.title"),
          description: t("form.deleteBooking.description"),
          cancel: t("form.deleteBooking.cancel"),
          confirm: t("form.deleteBooking.confirm"),
        },
        duplicateDialog: {
          title: t("form.duplicateDialog.title"),
          description: t("form.duplicateDialog.description"),
          descriptionBooking: t("form.duplicateDialog.descriptionBooking"),
          confirm: t("form.duplicateDialog.confirm"),
          cancel: t("form.duplicateDialog.cancel"),
          matchLine: (input: {
            symbol: string;
            type: string;
            date: string;
            qty: string;
          }) => formatMessage(t.raw("form.duplicateDialog.matchLine"), input),
        },
      },
      bulk: {
        eyebrow: t("bulk.eyebrow"),
        title: t("bulk.title"),
        scope: t("bulk.scope"),
        selectedRows: t("bulk.selectedRows"),
        selectedRowsHint: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulk.selectedRowsHint"), {
            count: formatCount(count, formatLocale),
          }),
        allMatchingFilters: t("bulk.allMatchingFilters"),
        allMatchingHint: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulk.allMatchingHint"), {
            count: formatCount(count, formatLocale),
          }),
        applyToggle: t("bulk.applyToggle"),
        ticker: t("bulk.ticker"),
        name: t("bulk.name"),
        exchange: t("bulk.exchange"),
        account: t("bulk.account"),
        tickerPlaceholder: t("bulk.tickerPlaceholder"),
        clearNamePlaceholder: t("bulk.clearNamePlaceholder"),
        clearExchangePlaceholder: t("bulk.clearExchangePlaceholder"),
        preview: t("bulk.preview"),
        warningTickerAndAccount: t("bulk.warningTickerAndAccount"),
        warningTicker: t("bulk.warningTicker"),
        warningAccount: t("bulk.warningAccount"),
        cancel: t("bulk.cancel"),
        applyTo: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulk.applyTo"), {
            count: formatCount(count, formatLocale),
          }),
        largeBatchTitle: t("bulk.largeBatchTitle"),
        largeBatchDescription: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulk.largeBatchDescription"), {
            count: formatCount(count, formatLocale),
          }),
        largeBatchConfirm: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulk.largeBatchConfirm"), {
            count: formatCount(count, formatLocale),
          }),
        toastUpdated: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulk.toastUpdated"), {
            count: formatCount(count, formatLocale),
          }),
        toastFleetRebuild: t("bulk.toastFleetRebuild"),
        toastFailed: t("bulk.toastFailed"),
        toastBulkFailed: t("bulk.toastBulkFailed"),
      },
      table: {
        columns: {
          date: t("table.columns.date"),
          type: t("table.columns.type"),
          ticker: t("table.columns.symbol"),
          symbol: t("table.columns.symbol"),
          name: t("table.columns.name"),
          qty: t("table.columns.qty"),
          price: t("table.columns.price"),
          fee: t("table.columns.fee"),
          tax: t("table.columns.tax"),
          eur: t("table.columns.eur"),
          tradeValue: t("table.columns.tradeValue"),
          valuePnl: t("table.columns.valuePnl"),
          realizedPnl: t("table.columns.realizedPnl"),
          exchange: t("table.columns.exchange"),
          account: t("table.columns.account"),
        },
        hasNotes: t("table.hasNotes"),
        imported: t("table.imported"),
        manual: t("table.manual"),
        aria: {
          editTransaction: (symbol: string) =>
            formatMessage(t.raw("table.aria.editTransaction"), { symbol }),
          selectTransaction: (symbol: string) =>
            formatMessage(t.raw("table.aria.selectTransaction"), { symbol }),
          selectAllOnPage: t("table.aria.selectAllOnPage"),
          transactionsList: t("table.aria.transactionsList"),
        },
        emptyNoMatch: t("table.emptyNoMatch"),
        total: (count: number, formatLocale: string) =>
          formatMessage(t.raw("table.total"), {
            count: formatCount(count, formatLocale),
          }),
      },
      pagination: {
        showing: (
          rangeStart: number,
          rangeEnd: number,
          total: number,
          formatLocale: string,
        ) =>
          formatMessage(t.raw("pagination.showing"), {
            rangeStart: formatCount(rangeStart, formatLocale),
            rangeEnd: formatCount(rangeEnd, formatLocale),
            total: formatCount(total, formatLocale),
          }),
        rows: t("pagination.rows"),
        rowsPerPageAria: t("pagination.rowsPerPageAria"),
        navAria: t("pagination.navAria"),
        firstPage: t("pagination.firstPage"),
        previousPage: t("pagination.previousPage"),
        nextPage: t("pagination.nextPage"),
        lastPage: t("pagination.lastPage"),
      },
      bulkBar: {
        selected: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulkBar.selected"), {
            count: formatCount(count, formatLocale),
          }),
        editIdentifiers: t("bulkBar.editIdentifiers"),
        clear: t("bulkBar.clear"),
        deleteSelected: t("bulkBar.deleteSelected"),
      },
      summaryStrip: {
        ariaLabel: t("summaryStrip.ariaLabel"),
        invested: t("summaryStrip.invested"),
        proceeds: t("summaryStrip.proceeds"),
        dividends: t("summaryStrip.dividends"),
        incompleteHint: t("summaryStrip.incompleteHint"),
        typeKpi: (count: number, type: string, formatLocale: string) =>
          formatMessage(t.raw("summaryStrip.typeKpi"), {
            count: formatCount(count, formatLocale),
            type: typeFilterLabel(type),
          }),
        events: (count: number, formatLocale: string) =>
          formatMessage(t.raw("summaryStrip.events"), {
            count: formatCount(count, formatLocale),
          }),
        loading: t("summaryStrip.loading"),
      },
      grouped: {
        continued: t("grouped.continued"),
        netSubtotal: (symbol: string, count: number, formatLocale: string) =>
          formatMessage(t.raw("grouped.netSubtotal"), {
            symbol,
            count: formatCount(count, formatLocale),
          }),
        typeSubtotalAria: (
          symbol: string,
          type: string,
          count: number,
          formatLocale: string,
        ) =>
          formatMessage(t.raw("grouped.typeSubtotalAria"), {
            symbol,
            type,
            count: formatCount(count, formatLocale),
          }),
        netSubtotalAria: (symbol: string) =>
          formatMessage(t.raw("grouped.netSubtotalAria"), { symbol }),
      },
      formatYearRangeLabel,
      formatAccountSelectionLabel,
      accountDisplayName,
      empty: {
        noTransactionsYet: t("empty.noTransactionsYet"),
        description: t("empty.description"),
        logTrade: t("empty.logTrade"),
        importFromBroker: t("empty.importFromBroker"),
        manageAccounts: t("empty.manageAccounts"),
        groupedByTicker: t("empty.groupedByTicker"),
        addAccountBeforeLoggingLead: t("empty.addAccountBeforeLoggingLead"),
        accountsLink: t("empty.accountsLink"),
        addAccountBeforeLoggingTail: t("empty.addAccountBeforeLoggingTail"),
        accountEmptyTitle: t.raw("empty.accountEmptyTitle") as string,
        accountEmptyDescription: t("empty.accountEmptyDescription"),
        viewFleetPositions: t("empty.viewFleetPositions"),
        filteredEmptyTitle: t("empty.filteredEmptyTitle"),
        filteredEmptyClear: t("empty.filteredEmptyClear"),
      },
      bulkDelete: {
        title: t("bulkDelete.title"),
        description: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulkDelete.description"), {
            count: formatCount(count, formatLocale),
          }),
        confirm: (count: number, formatLocale: string) =>
          formatMessage(t.raw("bulkDelete.confirm"), {
            count: formatCount(count, formatLocale),
          }),
      },
      toasts: {
        couldNotLoadPage: t("toasts.couldNotLoadPage"),
        exporting: t("toasts.exporting"),
        exported: t("toasts.exported"),
        exportedDescription: (count: number, formatLocale: string) =>
          formatMessage(t.raw("toasts.exportedDescription"), {
            count: formatCount(count, formatLocale),
          }),
        exportedBackupDescription: (count: number, formatLocale: string) =>
          formatMessage(t.raw("toasts.exportedBackupDescription"), {
            count: formatCount(count, formatLocale),
          }),
        exportedTruncatedDescription: (
          count: number,
          total: number,
          formatLocale: string,
        ) =>
          formatMessage(t.raw("toasts.exportedTruncatedDescription"), {
            count: formatCount(count, formatLocale),
            total: formatCount(total, formatLocale),
          }),
        exportEmpty: t("toasts.exportEmpty"),
        fullDataExportAction: t("toasts.fullDataExportAction"),
        couldNotExportCsv: t("toasts.couldNotExportCsv"),
        couldNotExport: t("toasts.couldNotExport"),
        couldNotRestore: t("toasts.couldNotRestore"),
        restored: t("toasts.restored"),
        restoredDescription: (
          imported: number,
          accountsCreated: number,
          skipped: number,
          formatLocale: string,
        ) =>
          formatMessage(t.raw("toasts.restoredDescription"), {
            imported: formatCount(imported, formatLocale),
            accounts: formatCount(accountsCreated, formatLocale),
            skipped: formatCount(skipped, formatLocale),
          }),
        transactionsRemoved: t("toasts.transactionsRemoved"),
        deletedDescription: (count: number, formatLocale: string) =>
          formatMessage(t.raw("toasts.deletedDescription"), {
            count: formatCount(count, formatLocale),
          }),
        couldNotDeleteTransactions: t("toasts.couldNotDeleteTransactions"),
        unknownError: t("toasts.unknownError"),
      },
      restore: {
        title: t("restore.title"),
        descriptionFallback: t("restore.descriptionFallback"),
        description: (
          importable: number,
          accountsMissing: number,
          skipDuplicate: number,
          skipInvalid: number,
          formatLocale: string,
        ) =>
          formatMessage(t.raw("restore.description"), {
            importable: formatCount(importable, formatLocale),
            accountsMissing: formatCount(accountsMissing, formatLocale),
            skipDuplicate: formatCount(skipDuplicate, formatLocale),
            skipInvalid: formatCount(skipInvalid, formatLocale),
          }),
        confirm: t("restore.confirm"),
      },
    }),
    [
      t,
      typeFilterOptions,
      typeFilterLabel,
      ledgerTypeLabel,
      allTypesLabel,
      formTitle,
      formDescription,
      ledgerEditTitle,
      ledgerCreateBreadcrumb,
      ledgerBaseValueLabel,
      ledgerBaseValueHint,
      ledgerPricePerBtcLabel,
      ledgerQuantityFieldLabel,
      exchangePlaceholder,
      bulkValidationMessage,
      formatBulkSummarizedValue,
      formatCount,
      bulkDescription,
      formatYearRangeLabel,
      formatAccountSelectionLabel,
      accountDisplayName,
    ],
  );
}
