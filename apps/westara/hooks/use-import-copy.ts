"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import type {
  ImportPreviewSummary,
  ImportRowFlag,
  ImportSheetKey,
} from "@/lib/captain/core/types";
import type {
  ImportGateReasonKey,
  ImportPrepNotice,
  ImportValidationErrorKey,
} from "@/lib/captain/import/import-copy-keys";
import {
  buildImportSheetSpecs,
  buildImportWizardModeOptions,
  buildImportWizardScopeOptions,
  buildImportWizardSteps,
  createImportTranslator,
  formatImportGateReason,
  formatImportPrepNotice,
  formatImportRowFlag,
  formatImportValidationError,
  formatLastImportAge,
  formatLogbookImportPreviewSummary,
  type ImportGateReason,
  importBrokerExportSteps,
  importBrokerHint,
  importBrokerLabel,
  importBrokerShortLabel,
  importCommitLabel,
  importHealthLabel,
  importPluralize,
  importSheetLabel,
  importSheetShortLabel,
  importStepLabel,
  transactionAccountKeyLabel,
} from "@/lib/captain/import/import-copy-loader";
import { isLogbookOnlyImport } from "@/lib/captain/import/import-preview-shared";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import type { CsvColumnRole } from "@/lib/captain/import/parsers/generic-csv-mapper";
import { numberFormatLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

const COLUMN_ROLES: CsvColumnRole[] = [
  "date",
  "type",
  "symbol",
  "name",
  "isin",
  "wkn",
  "qty",
  "price",
  "amount",
  "fee",
  "account",
];

const ISSUE_FILTERS = ["all", "blocking", "warning"] as const;
const ROW_FILTERS = [
  "all",
  "issues",
  "suspicious",
  "duplicates",
  "skipped",
] as const;

export function useImportCopy() {
  const t = useTranslations("import");
  const formatLocale = useFormatLocale();

  const translate = useMemo(() => createImportTranslator(t), [t]);

  const formatCount = useCallback(
    (count: number) => count.toLocaleString(numberFormatLocale(formatLocale)),
    [formatLocale],
  );

  const gateReason = useCallback(
    (reason: ImportGateReason) => formatImportGateReason(translate, reason),
    [translate],
  );

  const validationError = useCallback(
    (key: ImportValidationErrorKey) =>
      formatImportValidationError(translate, key),
    [translate],
  );

  const sheetLabel = useCallback(
    (sheet: ImportSheetKey) => importSheetLabel(translate, sheet),
    [translate],
  );

  const sheetShortLabel = useCallback(
    (sheet: ImportSheetKey) => importSheetShortLabel(translate, sheet),
    [translate],
  );

  const healthLabel = useCallback(
    (health: ImportPreviewSummary["health"]) =>
      importHealthLabel(translate, health),
    [translate],
  );

  const commitLabel = useCallback(
    (selectedSheets: ImportSheetKey[]) =>
      importCommitLabel(translate, isLogbookOnlyImport(selectedSheets)),
    [translate],
  );

  const brokerLabel = useCallback(
    (broker: BrokerPresetId) => importBrokerLabel(translate, broker),
    [translate],
  );

  const brokerShortLabel = useCallback(
    (broker: BrokerPresetId) => importBrokerShortLabel(translate, broker),
    [translate],
  );

  const brokerHint = useCallback(
    (broker: BrokerPresetId) => importBrokerHint(translate, broker),
    [translate],
  );

  const brokerExportSteps = useCallback(
    (broker: BrokerPresetId) => importBrokerExportSteps(translate, broker),
    [translate],
  );

  const logbookPreviewSummary = useCallback(
    (
      total: number,
      importable: number,
      duplicates: number,
      mappedAccounts: number,
      manual = 0,
    ) =>
      formatLogbookImportPreviewSummary(
        translate,
        total,
        importable,
        duplicates,
        mappedAccounts,
        formatLocale,
        manual,
      ),
    [formatLocale, translate],
  );

  const lastImportAge = useCallback(
    (at: string) => formatLastImportAge(translate, at),
    [translate],
  );

  const txAccountKeyLabel = useCallback(
    (key: string) => transactionAccountKeyLabel(translate, key),
    [translate],
  );

  const prepNotice = useCallback(
    (notice: ImportPrepNotice, broker?: BrokerPresetId) =>
      formatImportPrepNotice(translate, notice, broker),
    [translate],
  );

  const rowFlag = useCallback(
    (flag: ImportRowFlag) => formatImportRowFlag(translate, flag),
    [translate],
  );

  const pluralize = useCallback(
    (
      count: number,
      oneKey: string,
      manyKey: string,
      values?: Record<string, string | number>,
    ) => importPluralize(translate, count, oneKey, manyKey, values),
    [translate],
  );

  return useMemo(
    () => ({
      translate,
      formatCount,
      gateReason,
      validationError,
      sheetLabel,
      sheetShortLabel,
      healthLabel,
      commitLabel,
      brokerLabel,
      brokerShortLabel,
      brokerHint,
      brokerExportSteps,
      logbookPreviewSummary,
      lastImportAge,
      txAccountKeyLabel,
      prepNotice,
      rowFlag,
      pluralize,
      steps: buildImportWizardSteps(translate),
      modeOptions: buildImportWizardModeOptions(translate),
      scopeOptions: buildImportWizardScopeOptions(translate),
      sheetSpecs: buildImportSheetSpecs(translate),
      stepLabel: (step: Parameters<typeof importStepLabel>[1]) =>
        importStepLabel(translate, step),
      notices: {
        logbookScope: t("notices.logbookScope"),
        logbookPrimary: t("notices.logbookPrimary"),
        contentDriven: t("notices.contentDriven"),
        holdingsSync: t("notices.holdingsSync"),
        dropzone: t("notices.dropzone"),
        formatLabel: t("notices.formatLabel"),
        csvHint: t("notices.csvHint"),
        workbookLabel: t("notices.workbookLabel"),
        emptyFleetDescription: t("notices.emptyFleetDescription"),
      },
      sheetStatus: {
        found: t("sheetStatus.found"),
        empty: t("sheetStatus.empty"),
        missing: t("sheetStatus.missing"),
      },
      sheetBadges: {
        primary: t("sheetBadges.primary"),
        openingBalances: t("sheetBadges.openingBalances"),
        forecastPlan: t("sheetBadges.forecastPlan"),
        required: t("sheetBadges.required"),
      },
      sheetMap: {
        logbookImport: t("sheetMap.logbookImport"),
        advancedTabs: t("sheetMap.advancedTabs"),
        advancedTabsHint: t("sheetMap.advancedTabsHint"),
        selectedCount: (count: number) =>
          formatMessage(t.raw("sheetMap.selectedCount"), {
            count: formatCount(count),
          }),
        tabDetected: (name: string) =>
          formatMessage(t.raw("sheetMap.tabDetected"), { name }),
        tabNotDetected: t("sheetMap.tabNotDetected"),
        importSheetAria: (sheet: string) =>
          formatMessage(t.raw("sheetMap.importSheetAria"), { sheet }),
        rows: (count: number) =>
          formatMessage(t.raw("sheetMap.rows"), { count: formatCount(count) }),
      },
      brokerSelector: {
        label: t("brokerSelector.label"),
        accepts: (extensions: string) =>
          formatMessage(t.raw("brokerSelector.accepts"), { extensions }),
      },
      brokerExportGuide: {
        autoDetectLead: t("brokers.auto.autoDetectLead"),
        howToExport: (broker: string) =>
          formatMessage(t.raw("brokerExportGuide.howToExport"), { broker }),
        downloadExample: (broker: string) =>
          formatMessage(t.raw("brokerExportGuide.downloadExample"), { broker }),
      },
      wizard: {
        stepIndicatorAria: t("wizard.stepIndicatorAria"),
        modeSelectAria: t("wizard.modeSelectAria"),
        lastImport: t("wizard.lastImport"),
        lastImportMeta: (file: string, age: string) =>
          formatMessage(t.raw("wizard.lastImportMeta"), { file, age }),
        lastImportMetaRows: (file: string, age: string, count: number) =>
          formatMessage(t.raw("wizard.lastImportMetaRows"), {
            file,
            age,
            count: formatCount(count),
          }),
        householdRedirect: {
          title: t("wizard.householdRedirect.title"),
          description: t("wizard.householdRedirect.description"),
          formatHint: t("wizard.householdRedirect.formatHint"),
          regionAria: t("wizard.householdRedirect.regionAria"),
          fileInputAria: t("wizard.householdRedirect.fileInputAria"),
          cashBalanceToggle: t("wizard.householdRedirect.cashBalanceToggle"),
          cashBalanceToggleOpen: t(
            "wizard.householdRedirect.cashBalanceToggleOpen",
          ),
        },
        dropzoneAria: t("wizard.dropzoneAria"),
        importFromBroker: t("wizard.importFromBroker"),
        dropPrimary: t("wizard.dropPrimary"),
        unifiedDropTitle: t("wizard.unifiedDropTitle"),
        unifiedDropSubtitle: t("wizard.unifiedDropSubtitle"),
        unifiedFormatLine: t("wizard.unifiedFormatLine"),
        brokerDropHint: t("wizard.brokerDropHint"),
        bankDropHint: t("wizard.bankDropHint"),
        autoRoute: {
          ambiguousTitle: t("wizard.autoRoute.ambiguousTitle"),
          ambiguousDetail: (fileName: string) =>
            formatMessage(t.raw("wizard.autoRoute.ambiguousDetail"), {
              fileName,
            }),
          openAsBroker: t("wizard.autoRoute.openAsBroker"),
          openAsBank: t("wizard.autoRoute.openAsBank"),
          unsupportedPdfTitle: t("wizard.autoRoute.unsupportedPdfTitle"),
          unsupportedPdfDetail: t("wizard.autoRoute.unsupportedPdfDetail"),
          unsupportedSheetTitle: t("wizard.autoRoute.unsupportedSheetTitle"),
          unsupportedSheetDetail: (fileName: string) =>
            formatMessage(t.raw("wizard.autoRoute.unsupportedSheetDetail"), {
              fileName,
            }),
          unsupportedOtherTitle: t("wizard.autoRoute.unsupportedOtherTitle"),
          unsupportedOtherDetail: t("wizard.autoRoute.unsupportedOtherDetail"),
          showExportSteps: t("wizard.autoRoute.showExportSteps"),
          dismiss: t("wizard.autoRoute.dismiss"),
        },
        laneMismatch: {
          bankFile: t("wizard.laneMismatch.bankFile"),
          brokerFile: t("wizard.laneMismatch.brokerFile"),
          bankDetail: t("wizard.laneMismatch.bankDetail"),
          brokerDetail: t("wizard.laneMismatch.brokerDetail"),
          useBank: t("wizard.laneMismatch.useBank"),
          useBroker: t("wizard.laneMismatch.useBroker"),
        },
        brokerExportFileAria: t("wizard.brokerExportFileAria"),
        analyzingFile: t("wizard.analyzingFile"),
        chooseFile: t("wizard.chooseFile"),
        pasteTable: t("wizard.pasteTable"),
        formatHint: (format: string, maxSize: string) =>
          formatMessage(t.raw("wizard.formatHint"), {
            format,
            maxSize,
          }),
        downloadTemplate: (broker: string) =>
          formatMessage(t.raw("wizard.downloadTemplate"), { broker }),
        downloadExample: t("wizard.downloadExample"),
        oneClickTemplate: t("wizard.oneClickTemplate"),
        exportGuide: t("wizard.exportGuide"),
        hideExportGuide: t("wizard.hideExportGuide"),
        statementExport: {
          helpLink: t("wizard.statementExport.helpLink"),
          helpLinkAria: t("wizard.statementExport.helpLinkAria"),
          steps: [
            {
              label: t("wizard.statementExport.steps.0.label"),
              detail: t("wizard.statementExport.steps.0.detail"),
            },
            {
              label: t("wizard.statementExport.steps.1.label"),
              detail: t("wizard.statementExport.steps.1.detail"),
            },
            {
              label: t("wizard.statementExport.steps.2.label"),
              detail: t("wizard.statementExport.steps.2.detail"),
            },
          ],
        },
        starterTemplate: t("wizard.starterTemplate"),
        starterTemplateDescription: t("wizard.starterTemplateDescription"),
        templateLink: t("wizard.templateLink"),
        optionsToggle: t("wizard.optionsToggle"),
        optionsToggleOpen: t("wizard.optionsToggleOpen"),
        logbookMapping: t("wizard.logbookMapping"),
        mappingDescription: (params: {
          fileName: string;
          brokerMessage?: string;
          tabCount: number;
          selectedCount: number;
        }) =>
          formatMessage(t.raw("wizard.mappingDescription"), {
            fileName: params.fileName,
            brokerMessage: params.brokerMessage ?? "",
            tabCount: formatCount(params.tabCount),
            selectedCount: formatCount(params.selectedCount),
          }),
        selectionActivityOnly: t("wizard.selectionActivityOnly"),
        selectionWithExtras: t("wizard.selectionWithExtras"),
        estAum: (amount: string) =>
          formatMessage(t.raw("wizard.estAum"), { amount }),
        reparseWithMapping: t("wizard.reparseWithMapping"),
        chooseAnotherFile: t("wizard.chooseAnotherFile"),
        alreadyInLogbook: (count: number) =>
          t("wizard.alreadyInLogbook", { count }),
        nothingNew: t("wizard.nothingNew"),
        continueToConfirm: t("wizard.continueToConfirm"),
        backToMapping: t("wizard.backToMapping"),
        defaultWorkbookFilename: t("wizard.defaultWorkbookFilename"),
        defaultImportFilename: t("wizard.defaultImportFilename"),
        yearEndImporting: t("wizard.yearEndImporting"),
      },
      cash: {
        emptyTitle: t("cash.emptyTitle"),
        emptyDescription: t("cash.emptyDescription"),
        addAccountCta: t("cash.addAccountCta"),
        title: t("cash.title"),
        description: t("cash.description"),
        accountLabel: t("cash.accountLabel"),
        balanceLabel: t("cash.balanceLabel"),
        dateLabel: t("cash.dateLabel"),
        saving: t("cash.saving"),
        saveBalance: t("cash.saveBalance"),
        savedMessage: t("cash.savedMessage"),
        savedTitle: t("cash.savedTitle"),
        pickAccount: t("cash.pickAccount"),
        staleConfirm: t("cash.staleConfirm"),
        staleTitle: t("cash.staleTitle"),
        staleCancel: t("cash.staleCancel"),
        staleForce: t("cash.staleForce"),
        invalidBalance: t("cash.invalidBalance"),
        saveFailed: t("cash.saveFailed"),
        defaultAccountName: t("cash.defaultAccountName"),
      },
      confirm: {
        impactTitle: t("confirm.impactTitle"),
        impactDescription: (fileName: string, tabCount: number) =>
          tabCount === 1
            ? formatMessage(t.raw("confirm.impactDescriptionOne"), { fileName })
            : formatMessage(t.raw("confirm.impactDescriptionMany"), {
                fileName,
                tabCount: formatCount(tabCount),
              }),
        estAum: (amount: string) =>
          formatMessage(t.raw("confirm.estAum"), { amount }),
        counts: {
          accounts: t("confirm.counts.accounts"),
          holdings: t("confirm.counts.holdings"),
          transactions: t("confirm.counts.transactions"),
          closed: t("confirm.counts.closed"),
          dividends: t("confirm.counts.dividends"),
          budget: t("confirm.counts.budget"),
          aum: t("confirm.counts.aum"),
          momentum: t("confirm.counts.momentum"),
        },
        duplicatesTitle: t("confirm.duplicatesTitle"),
        duplicatesWorkbook: (count: number) =>
          pluralize(
            count,
            "confirm.duplicatesWorkbookOne",
            "confirm.duplicatesWorkbookMany",
            { count: formatCount(count) },
          ),
        duplicatesExisting: (count: number) =>
          formatMessage(t.raw("confirm.duplicatesExisting"), {
            count: formatCount(count),
          }),
        duplicatesSuffix: t("confirm.duplicatesSuffix"),
        duplicatesSummary: (existing: number, importable: number) =>
          importable === 0 && existing > 0
            ? formatMessage(t.raw("confirm.duplicatesSummaryAllExisting"), {
                existing: formatCount(existing),
              })
            : formatMessage(t.raw("confirm.duplicatesSummary"), {
                existing: formatCount(existing),
                importable: formatCount(importable),
              }),
        manualDuplicatesTitle: t("confirm.manualDuplicatesTitle"),
        manualDuplicates: (count: number) =>
          pluralize(
            count,
            "confirm.manualDuplicatesOne",
            "confirm.manualDuplicatesMany",
            { count: formatCount(count) },
          ),
        manualDuplicatesSuffix: t("confirm.manualDuplicatesSuffix"),
        rowReviewTitle: t("confirm.rowReviewTitle"),
        rowReviewDescription: t("confirm.rowReviewDescription"),
        suspiciousRows: (count: number) =>
          pluralize(
            count,
            "confirm.suspiciousRowsOne",
            "confirm.suspiciousRowsMany",
            { count: formatCount(count) },
          ),
        holdingsSyncTitle: t("confirm.holdingsSyncTitle"),
        holdingsAck: t("confirm.holdingsAck"),
        warningsAck: (count: number) =>
          pluralize(
            count,
            "confirm.warningsAckOne",
            "confirm.warningsAckMany",
            { count: formatCount(count) },
          ),
      },
      success: {
        importComplete: t("success.importComplete"),
        logbookImported: t("success.logbookImported"),
        combinedMessage: t("success.combinedMessage"),
        logbookMessage: t("success.logbookMessage"),
        aumUpdated: (amount: string) =>
          formatMessage(t.raw("success.aumUpdated"), { amount }),
        stats: {
          transactionsImported: t("success.stats.transactionsImported"),
          duplicatesSkipped: t("success.stats.duplicatesSkipped"),
          accounts: t("success.stats.accounts"),
          holdingsTab: t("success.stats.holdingsTab"),
        },
        stalePositionsRemoved: (count: number) =>
          pluralize(
            count,
            "success.stalePositionsRemovedOne",
            "success.stalePositionsRemovedMany",
            { count: formatCount(count) },
          ),
        yearEndTitle: t("success.yearEndTitle"),
        yearEndSummary: (imported: number, updated: number, skipped: number) =>
          formatMessage(t.raw("success.yearEndSummary"), {
            imported: formatCount(imported),
            updated: formatCount(updated),
            skipped: formatCount(skipped),
          }),
        openBridge: t("success.openBridge"),
        viewFleet: t("success.viewFleet"),
        viewLogbook: t("success.viewLogbook"),
        yearEndAum: t("success.yearEndAum"),
        refreshPrices: t("success.refreshPrices"),
        footer: (fileName: string) =>
          formatMessage(t.raw("success.footer"), { fileName }),
        defaultFilename: t("success.defaultFilename"),
      },
      progress: {
        parsing: t("progress.parsing"),
        validating: t("progress.validating"),
        importing: t("progress.importing"),
        completed: t("progress.completed"),
        failed: t("progress.failed"),
        step: (step: string) => formatMessage(t.raw("progress.step"), { step }),
        rowsProcessed: (imported: number, total: number) =>
          formatMessage(t.raw("progress.rowsProcessed"), {
            imported: formatCount(imported),
            total: formatCount(total),
          }),
        largeWorkbookHint: t("progress.largeWorkbookHint"),
        phaseLabel: (phase: string) => {
          const key = `progress.${phase}` as
            | "progress.parsing"
            | "progress.validating"
            | "progress.importing"
            | "progress.completed"
            | "progress.failed";
          return t(key);
        },
      },
      issues: {
        clean: t("issues.clean"),
        filterOptions: ISSUE_FILTERS.map((value) => ({
          value,
          label: t(`issues.filters.${value}`),
        })),
        severity: {
          blocking: t("issues.severity.blocking"),
          warning: t("issues.severity.warning"),
          info: t("issues.severity.info"),
        },
        emptyFilter: t("issues.emptyFilter"),
        fixPrefix: (fix: string) =>
          formatMessage(t.raw("issues.fixPrefix"), { fix }),
        workbookTab: t("issues.workbookTab"),
        table: {
          severity: t("issues.table.severity"),
          sheet: t("issues.table.sheet"),
          row: t("issues.table.row"),
          issue: t("issues.table.issue"),
        },
      },
      rowReview: {
        empty: t("rowReview.empty"),
        stats: {
          clean: (count: number) =>
            formatMessage(t.raw("rowReview.stats.clean"), {
              count: formatCount(count),
            }),
          info: (count: number) =>
            formatMessage(t.raw("rowReview.stats.info"), {
              count: formatCount(count),
            }),
          excluded: (count: number) =>
            formatMessage(t.raw("rowReview.stats.excluded"), {
              count: formatCount(count),
            }),
          skipped: (count: number) =>
            formatMessage(t.raw("rowReview.stats.skipped"), {
              count: formatCount(count),
            }),
          importing: (count: number) =>
            formatMessage(t.raw("rowReview.stats.importing"), {
              count: formatCount(count),
            }),
          allReady: (count: number) =>
            formatMessage(t.raw("rowReview.stats.allReady"), {
              count: formatCount(count),
            }),
          readyWithSkips: (importing: number, skipped: number) =>
            formatMessage(t.raw("rowReview.stats.readyWithSkips"), {
              importing: formatCount(importing),
              skipped: formatCount(skipped),
            }),
        },
        filterOptions: ROW_FILTERS.map((value) => ({
          value,
          label:
            value === "issues"
              ? t("rowReview.filters.nonClean")
              : value === "suspicious"
                ? t("rowReview.filters.excluded")
                : value === "duplicates"
                  ? t("rowReview.filters.duplicates")
                  : t(`rowReview.filters.${value}`),
        })),
        filterBySheetAria: t("rowReview.filterBySheetAria"),
        allSheets: t("rowReview.allSheets"),
        showingRows: (shown: number, filtered: number, total?: number) => {
          const base = formatMessage(t.raw("rowReview.showingRows"), {
            shown: formatCount(shown),
            filtered: formatCount(filtered),
          });
          if (total != null && filtered !== total) {
            return `${base}${formatMessage(
              t.raw("rowReview.showingRowsTotal"),
              {
                total: formatCount(total),
              },
            )}`;
          }
          return base;
        },
        emptyFilter: t("rowReview.emptyFilter"),
        status: {
          clean: t("rowReview.status.clean"),
          info: t("rowReview.status.info"),
          excluded: t("rowReview.status.excluded"),
          skipped: t("rowReview.status.skipped"),
        },
        table: {
          status: t("rowReview.table.status"),
          sheet: t("rowReview.table.sheet"),
          row: t("rowReview.table.row"),
          summary: t("rowReview.table.summary"),
          ticker: t("rowReview.table.ticker"),
          wkn: t("rowReview.table.wkn"),
          isin: t("rowReview.table.isin"),
          flags: t("rowReview.table.flags"),
        },
        previous: t("rowReview.previous"),
        next: t("rowReview.next"),
        page: (current: number, total: number) =>
          formatMessage(t.raw("rowReview.page"), {
            current: formatCount(current),
            total: formatCount(total),
          }),
      },
      columnMapper: {
        title: t("columnMapper.title"),
        description: t("columnMapper.description"),
        notMapped: t("columnMapper.notMapped"),
        roles: COLUMN_ROLES.map((role) => ({
          role,
          label: t(`columnMapper.roles.${role}`),
        })),
      },
      transactionAccounts: {
        title: t("transactionAccounts.title"),
        description: t("transactionAccounts.description"),
        multiDepotHint: t("transactionAccounts.multiDepotHint"),
        createAccountFirst: t("transactionAccounts.createAccountFirst"),
        transactionCount: (count: number) =>
          pluralize(
            count,
            "transactionAccounts.transactionCountOne",
            "transactionAccounts.transactionCountMany",
            { count: formatCount(count) },
          ),
        workbookAccountColumn: t("transactionAccounts.workbookAccountColumn"),
        rowsMissingAccount: t("transactionAccounts.rowsMissingAccount"),
        candidateAccounts: (names: string) =>
          formatMessage(t.raw("transactionAccounts.candidateAccounts"), {
            names,
          }),
        selectAccount: t("transactionAccounts.selectAccount"),
        selectDepot: t("transactionAccounts.selectDepot"),
        fleetAccountAria: (account: string) =>
          formatMessage(t.raw("transactionAccounts.fleetAccountAria"), {
            account,
          }),
        sourceDepot: (number: string) =>
          formatMessage(t.raw("transactionAccounts.sourceDepot"), { number }),
        sourceCaption: t("transactionAccounts.sourceCaption"),
        confirmTarget: (count: number, account: string) =>
          formatMessage(t.raw("transactionAccounts.confirmTarget"), {
            count: formatCount(count),
            account,
          }),
        confirmTargetOne: (account: string) =>
          formatMessage(t.raw("transactionAccounts.confirmTargetOne"), {
            account,
          }),
        confirmNoNew: (account: string) =>
          formatMessage(t.raw("transactionAccounts.confirmNoNew"), { account }),
        confirmChooseDepot: t("transactionAccounts.confirmChooseDepot"),
        showFileRows: t("transactionAccounts.showFileRows"),
        hideFileRows: t("transactionAccounts.hideFileRows"),
      },
      instrumentMap: {
        title: t("instrumentMap.title"),
        description: t("instrumentMap.description"),
        yourTicker: t("instrumentMap.yourTicker"),
        bankLabel: (symbol: string) =>
          formatMessage(t.raw("instrumentMap.bankLabel"), { symbol }),
        tradeCount: (count: number) =>
          pluralize(
            count,
            "instrumentMap.tradeCountOne",
            "instrumentMap.tradeCountMany",
            { count: formatCount(count) },
          ),
        remappedHint: t("instrumentMap.remappedHint"),
        priceListingSeed: (listing: string) =>
          formatMessage(t.raw("instrumentMap.priceListingSeed"), { listing }),
        matchKind: {
          existing: t("instrumentMap.matchKind.existing"),
          new: t("instrumentMap.matchKind.new"),
          provisional_id: t("instrumentMap.matchKind.provisional_id"),
          ambiguous: t("instrumentMap.matchKind.ambiguous"),
        },
      },
      yearEndAum: {
        title: t("yearEndAum.title"),
        advanced: t("yearEndAum.advanced"),
        snapshots: (count: number) =>
          pluralize(
            count,
            "yearEndAum.snapshotsOne",
            "yearEndAum.snapshotsMany",
            { count: formatCount(count) },
          ),
        description: t("yearEndAum.description"),
        included: t("yearEndAum.included"),
        snapshotPreview: t("yearEndAum.snapshotPreview"),
        confirmSummary: (newCount: number, updateCount: number) =>
          updateCount === 1
            ? formatMessage(t.raw("yearEndAum.confirmSummaryOneUpdate"), {
                newCount: formatCount(newCount),
              })
            : formatMessage(t.raw("yearEndAum.confirmSummaryManyUpdates"), {
                newCount: formatCount(newCount),
                updateCount: formatCount(updateCount),
              }),
        helpLink: t("yearEndAum.helpLink"),
        helpLinkAria: t("yearEndAum.helpLinkAria"),
      },
      quickImport: {
        fabLabel: t("quickImport.fabLabel"),
        fabAria: t("quickImport.fabAria"),
        shortcut: t("quickImport.shortcut"),
        title: t("quickImport.title"),
        defaultDescription: t("quickImport.defaultDescription"),
        analyzingFile: t("quickImport.analyzingFile"),
        back: t("quickImport.back"),
        importToLogbook: t("quickImport.importToLogbook"),
        importCommitAccountLabel: (count: number, account: string) =>
          count === 0
            ? t("quickImport.importNoNew")
            : count === 1
              ? formatMessage(t.raw("quickImport.importToAccountOne"), {
                  account,
                })
              : formatMessage(t.raw("quickImport.importToAccount"), {
                  count: formatCount(count),
                  account,
                }),
        logbookUpdated: t("quickImport.logbookUpdated"),
        logbookUpdatedDescription: t("quickImport.logbookUpdatedDescription"),
        done: t("quickImport.done"),
        helpLink: t("quickImport.helpLink"),
        helpLinkAria: t("quickImport.helpLinkAria"),
      },
      toasts: {
        yearEndFailedTitle: t("toasts.yearEndFailedTitle"),
        yearEndFailedDescription: t("toasts.yearEndFailedDescription"),
        yearEndSummary: (summary: string) =>
          formatMessage(t.raw("toasts.yearEndSummary"), { summary }),
        importComplete: t("toasts.importComplete"),
        importFailed: t("toasts.importFailed"),
        importFailedDescription: t("toasts.importFailedDescription"),
        importFailedFileDescription: t("toasts.importFailedFileDescription"),
        fileTooLarge: (maxSize: string) =>
          formatMessage(t.raw("toasts.fileTooLarge"), { maxSize }),
        brokerDetected: (broker: string) =>
          formatMessage(t.raw("toasts.brokerDetected"), { broker }),
        fileConverted: t("toasts.fileConverted"),
        previewFailed: t("toasts.previewFailed"),
        clipboardEmpty: t("toasts.clipboardEmpty"),
        clipboardFailed: t("toasts.clipboardFailed"),
        cannotImportTitle: t("toasts.cannotImportTitle"),
        noNewRowsTitle: t("toasts.noNewRowsTitle"),
        noNewRowsDescription: t("toasts.noNewRowsDescription"),
      },
      portfolioResult: {
        title: t("toasts.importComplete"),
        nothingTitle: t("toasts.resultNothingTitle"),
        addedLabel: (count: number) => t("toasts.resultAdded", { count }),
        skippedLabel: (count: number) => t("toasts.resultSkipped", { count }),
        removedLabel: (count: number) => t("toasts.resultRemoved", { count }),
        unknownAccountLabel: (count: number) =>
          t("toasts.resultUnknownAccount", { count }),
        missingFxLabel: (count: number) =>
          t("toasts.resultMissingFx", { count }),
        errorsLabel: (count: number) => t("toasts.resultErrors", { count }),
        yearNew: t("toasts.resultYearNew"),
        yearUpdated: t("toasts.resultYearUpdated"),
        yearSkipped: t("toasts.resultYearSkipped"),
      },
    }),
    [
      t,
      translate,
      formatCount,
      gateReason,
      validationError,
      sheetLabel,
      sheetShortLabel,
      healthLabel,
      commitLabel,
      brokerLabel,
      brokerShortLabel,
      brokerHint,
      brokerExportSteps,
      logbookPreviewSummary,
      lastImportAge,
      txAccountKeyLabel,
      prepNotice,
      rowFlag,
      pluralize,
    ],
  );
}

export type ImportCopy = ReturnType<typeof useImportCopy>;

export type { ImportGateReason, ImportGateReasonKey };
