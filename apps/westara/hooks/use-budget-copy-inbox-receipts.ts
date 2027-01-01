import type { useTranslations } from "next-intl";

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCounterpartFieldLabel } from "@/lib/captain/budget/budget-counterpart-copy-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type BudgetTranslator = ReturnType<typeof useTranslations<"budget">>;

type BudgetInboxReceiptsCopyDeps = {
  t: BudgetTranslator;
  formatLocale: string;
};

export function buildBudgetInboxReceiptsCopy({
  t,
  formatLocale,
}: BudgetInboxReceiptsCopyDeps) {
  return {
    inbox: {
      toastQueuedRemoval: t("inbox.toastQueuedRemoval"),
      toastRemoved: t("inbox.toastRemoved"),
      toastCouldNotRemove: t("inbox.toastCouldNotRemove"),
      toastRemovedUnlinked: t("inbox.toastRemovedUnlinked"),
      listAria: t("inbox.listAria"),
      swipeCategorize: t("inbox.swipeCategorize"),
      swipeMarkContract: t("inbox.swipeMarkContract"),
      swipeOpenContract: t("inbox.swipeOpenContract"),
      deleteTitle: t("inbox.deleteTitle"),
      deleteDescription: (name: string, amount: string) =>
        formatMessage(t.raw("inbox.deleteDescription"), { name, amount }),
      deleteUndoHint: t("inbox.deleteUndoHint"),
      deleteConfirm: t("inbox.deleteConfirm"),
      bankDetailsAria: (name: string) =>
        formatMessage(t.raw("inbox.bankDetailsAria"), { name }),
      editRowAria: (name: string) =>
        formatMessage(t.raw("inbox.editRowAria"), { name }),
      recategorizeHint: t("inbox.recategorizeHint"),
      deleteRowAria: (name: string) =>
        formatMessage(t.raw("inbox.deleteRowAria"), { name }),
      undoDeleteLabel: (name: string) =>
        formatMessage(t.raw("inbox.undoDeleteLabel"), { name }),
      partsWhisper: (count: number) =>
        formatMessage(t.raw("inbox.partsWhisper"), {
          count: String(count),
        }),
    },
    miniSheet: {
      createTitle: t("miniSheet.createTitle"),
      editTitle: t("miniSheet.editTitle"),
      description: t("miniSheet.description"),
      amountLabel: t("miniSheet.amountLabel"),
      amountAria: t("miniSheet.amountAria"),
      payeeLabel: (flow?: BudgetFlow) =>
        budgetCounterpartFieldLabel(flow, {
          payee: t("miniSheet.payeeLabel"),
          payer: t("miniSheet.payerLabel"),
        }),
      payeePlaceholder: t("miniSheet.payeePlaceholder"),
      bankMemoLabel: t("miniSheet.bankMemoLabel"),
      originalPayeeLabel: t("miniSheet.originalPayeeLabel"),
      viaProcessorHint: (processor: string) =>
        formatMessage(t.raw("miniSheet.viaProcessorHint"), { processor }),
      categoryLabel: t("miniSheet.categoryLabel"),
      dateLabel: t("miniSheet.dateLabel"),
      accountLabel: t("miniSheet.accountLabel"),
      accountAria: t("miniSheet.accountAria"),
      accountRequired: t("miniSheet.accountRequired"),
      emptyAccountsDescription: t("miniSheet.emptyAccountsDescription"),
      emptyAccountsCta: t("miniSheet.emptyAccountsCta"),
      toastAccountRequired: t("miniSheet.toastAccountRequired"),
      unlinkedHint: t("miniSheet.unlinkedHint"),
      connectedAccountHint: t("miniSheet.connectedAccountHint"),
      accountMoveHint: t("miniSheet.accountMoveHint"),
      importNoteLabel: t("miniSheet.importNoteLabel"),
      bookingNoteLabel: t("miniSheet.bookingNoteLabel"),
      bookingNotePlaceholder: t("miniSheet.bookingNotePlaceholder"),
      bookingNoteTooLong: t("miniSheet.bookingNoteTooLong"),
      advanced: t("miniSheet.advanced"),
      save: t("miniSheet.save"),
      update: t("miniSheet.update"),
      duplicateAction: t("miniSheet.duplicateAction"),
      duplicateTitle: t("miniSheet.duplicateTitle"),
      duplicateAria: t("miniSheet.duplicateAria"),
      duplicateAnnounce: t("miniSheet.duplicateAnnounce"),
      deleteAction: t("miniSheet.deleteAction"),
      undoCreateLabel: (flow: string, name: string) =>
        formatMessage(t.raw("miniSheet.undoCreateLabel"), { flow, name }),
      undoEditLabel: (name: string) =>
        formatMessage(t.raw("miniSheet.undoEditLabel"), { name }),
      toastInvalidAmount: t("miniSheet.toastInvalidAmount"),
      toastInvalidDate: t("miniSheet.toastInvalidDate"),
      toastQueued: t("miniSheet.toastQueued"),
      toastLogged: t("miniSheet.toastLogged"),
      toastQueuedUpdate: t("miniSheet.toastQueuedUpdate"),
      toastUpdated: t("miniSheet.toastUpdated"),
      pooledCategoryNote: t("miniSheet.pooledCategoryNote"),
      splitAction: t("miniSheet.splitAction"),
      splitSection: t("miniSheet.splitSection"),
      splitLeave: t("miniSheet.splitLeave"),
      splitAddPart: t("miniSheet.splitAddPart"),
      splitRemovePart: t("miniSheet.splitRemovePart"),
      splitEqual: t("miniSheet.splitEqual"),
      splitRemainder: t("miniSheet.splitRemainder"),
      splitUnsplit: t("miniSheet.splitUnsplit"),
      splitRemainderNegative: t("miniSheet.splitRemainderNegative"),
      splitNeedTwoParts: t("miniSheet.splitNeedTwoParts"),
      splitNoTransfer: t("miniSheet.splitNoTransfer"),
      splitCashHint: t("miniSheet.splitCashHint"),
      splitHelpAria: t("miniSheet.splitHelpAria"),
      splitFrozenHint: t("miniSheet.splitFrozenHint"),
      receiptAction: t("miniSheet.receiptAction"),
      receiptMatched: t("miniSheet.receiptMatched"),
      receiptSingleCategory: t("miniSheet.receiptSingleCategory"),
    },
    receiptSheet: {
      title: t("receiptSheet.title"),
      description: t("receiptSheet.description"),
      dropTitle: t("receiptSheet.dropTitle"),
      dropSubtitle: t("receiptSheet.dropSubtitle"),
      formatLine: t("receiptSheet.formatLine"),
      chooseFile: t("receiptSheet.chooseFile"),
      tryAnotherFile: t("receiptSheet.tryAnotherFile"),
      readingFile: t("receiptSheet.readingFile"),
      couldNotMatch: t("receiptSheet.couldNotMatch"),
      noMatchDetail: t("receiptSheet.noMatchDetail"),
      wrongFileDetail: t("receiptSheet.wrongFileDetail"),
      emptyFileDetail: t("receiptSheet.emptyFileDetail"),
      confirm: t("receiptSheet.confirm"),
      close: t("receiptSheet.close"),
      parts: t("receiptSheet.parts"),
      matchesCount: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("receiptSheet.matchesCount")
            : t.raw("receiptSheet.matchesCountPlural"),
          { count: String(count) },
        ),
      reviewHint: t("receiptSheet.reviewHint"),
      selectAll: t("receiptSheet.selectAll"),
      selectMatchAria: t("receiptSheet.selectMatchAria"),
      selectedCount: (count: number) =>
        formatMessage(t.raw("receiptSheet.selectedCount"), {
          count: String(count),
        }),
      confirmSelected: (count: number) =>
        formatMessage(t.raw("receiptSheet.confirmSelected"), {
          count: String(count),
        }),
      categoryAria: t("receiptSheet.categoryAria"),
      periodLabel: (year: number, month: number | "all") => {
        const period =
          month === "all"
            ? String(year)
            : `${new Date(year, month - 1, 1).toLocaleString(formatLocale, {
                month: "long",
              })} ${year}`;
        return formatMessage(t.raw("receiptSheet.periodLead"), { period });
      },
      filterHint: t("receiptSheet.filterHint"),
      leftover: t("receiptSheet.leftover"),
      moreProducts: (count: number) =>
        formatMessage(t.raw("receiptSheet.moreProducts"), {
          count: String(count),
        }),
      helpAria: t("receiptSheet.helpAria"),
      dropAria: t("receiptSheet.dropAria"),
      howToGetFile: t("receiptSheet.howToGetFile"),
      howToWorthIt: t("receiptSheet.howToWorthIt"),
      howToSteps: (() => {
        const steps = t.raw("receiptSheet.howToSteps");
        return Array.isArray(steps)
          ? steps.filter((step): step is string => typeof step === "string")
          : [];
      })(),
    },
    reconcileSheet: {
      title: t("reconcileSheet.title"),
      pairsDescription: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("reconcileSheet.pairsDescription")
            : t.raw("reconcileSheet.pairsDescriptionPlural"),
          { count: String(count) },
        ),
      unclearedDescription: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("reconcileSheet.unclearedDescription")
            : t.raw("reconcileSheet.unclearedDescriptionPlural"),
          { count: String(count) },
        ),
      emptyWaiting: t("reconcileSheet.emptyWaiting"),
      emptyTitle: t("reconcileSheet.emptyTitle"),
      emptyUncleared: t("reconcileSheet.emptyUncleared"),
      emptyClear: t("reconcileSheet.emptyClear"),
      likelyMatch: (confidence: number) =>
        formatMessage(t.raw("reconcileSheet.likelyMatch"), {
          confidence: String(confidence),
        }),
      fromBankCsv: t("reconcileSheet.fromBankCsv"),
      fromOpenBanking: t("reconcileSheet.fromOpenBanking"),
      fromCsvFile: t("reconcileSheet.fromCsvFile"),
      keepLine: t("reconcileSheet.keepLine"),
      dropLine: t("reconcileSheet.dropLine"),
      keepThis: t("reconcileSheet.keepThis"),
      keepThisAria: (name: string) =>
        formatMessage(t.raw("reconcileSheet.keepThisAria"), { name }),
      keepBoth: t("reconcileSheet.keepBoth"),
      keepBothAria: t("reconcileSheet.keepBothAria"),
      toastKeepBoth: t("reconcileSheet.toastKeepBoth"),
      keepAllFrom: (account: string) =>
        formatMessage(t.raw("reconcileSheet.keepAllFrom"), { account }),
      likelyImportTwin: (confidence: number) =>
        formatMessage(t.raw("reconcileSheet.likelyImportTwin"), {
          confidence: String(confidence),
        }),
      youLogged: t("reconcileSheet.youLogged"),
      noAccount: t("reconcileSheet.noAccount"),
      selectAll: t("reconcileSheet.selectAll"),
      selectPairAria: t("reconcileSheet.selectPairAria"),
      selectedCount: (count: number) =>
        formatMessage(t.raw("reconcileSheet.selectedCount"), {
          count: String(count),
        }),
      acceptSelected: (count: number) =>
        formatMessage(t.raw("reconcileSheet.acceptSelected"), {
          count: String(count),
        }),
      acceptAll: t("reconcileSheet.acceptAll"),
      wipeHint: t("reconcileSheet.wipeHint"),
      deleteSelected: t("reconcileSheet.deleteSelected"),
      wipeConfirmTitle: t("reconcileSheet.wipeConfirmTitle"),
      wipeConfirmDescription: (count: number, lines: number) =>
        formatMessage(t.raw("reconcileSheet.wipeConfirmDescription"), {
          count: String(count),
          lines: String(lines),
        }),
      wipeConfirm: (count: number) =>
        formatMessage(t.raw("reconcileSheet.wipeConfirm"), {
          count: String(count),
        }),
      toastWiped: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("reconcileSheet.toastWiped")
            : t.raw("reconcileSheet.toastWipedPlural"),
          { count: String(count) },
        ),
      toastWipeFailed: t("reconcileSheet.toastWipeFailed"),
      reviewInbox: t("reconcileSheet.reviewInbox"),
      toastMatched: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("reconcileSheet.toastMatched")
            : t.raw("reconcileSheet.toastMatchedPlural"),
          { count: String(count) },
        ),
      toastMatchedDescription: t("reconcileSheet.toastMatchedDescription"),
      toastFailed: t("reconcileSheet.toastFailed"),
      undoFailed: t("reconcileSheet.undoFailed"),
      importTwinsTitle: t("reconcileSheet.importTwinsTitle"),
      importTwinsDescription: (count: number, scanned: number) =>
        formatMessage(t.raw("reconcileSheet.importTwinsDescription"), {
          count: String(count),
          scanned: String(scanned),
        }),
      rangePeriod: t("reconcileSheet.rangePeriod"),
      rangeYear: t("reconcileSheet.rangeYear"),
      kindSameAccount: t("reconcileSheet.kindSameAccount"),
      kindCrossAccount: t("reconcileSheet.kindCrossAccount"),
      importTwinsCheckHint: t("reconcileSheet.importTwinsCheckHint"),
      moveToOther: t("reconcileSheet.moveToOther"),
      moveToAccount: (account: string) =>
        formatMessage(t.raw("reconcileSheet.moveToAccount"), { account }),
      moveConfirmTitle: t("reconcileSheet.moveConfirmTitle"),
      moveConfirmDescription: (count: number, account: string) =>
        formatMessage(
          count === 1
            ? t.raw("reconcileSheet.moveConfirmDescriptionOne")
            : t.raw("reconcileSheet.moveConfirmDescription"),
          {
            count: String(count),
            account,
          },
        ),
      moveConfirm: t("reconcileSheet.moveConfirm"),
      toastMoved: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("reconcileSheet.toastMoved")
            : t.raw("reconcileSheet.toastMovedPlural"),
          { count: String(count) },
        ),
      toastMoveFailed: t("reconcileSheet.toastMoveFailed"),
      hashConflict: t("reconcileSheet.hashConflict"),
      importTwinsEmpty: t("reconcileSheet.importTwinsEmpty"),
      deleteDrop: t("reconcileSheet.deleteDrop"),
      applySelected: t("reconcileSheet.applySelected"),
      applyConfirmTitle: t("reconcileSheet.applyConfirmTitle"),
      applyConfirmDelete: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("reconcileSheet.applyConfirmDeleteOne")
            : t.raw("reconcileSheet.applyConfirmDelete"),
          {
            count: String(count),
          },
        ),
      applyConfirmMove: (count: number) =>
        formatMessage(t.raw("reconcileSheet.applyConfirmMove"), {
          count: String(count),
        }),
      keepSuggested: t("reconcileSheet.keepSuggested"),
    },
    orphansSheet: {
      title: t("orphansSheet.title"),
      titleCount: (count: number) =>
        formatMessage(t.raw("orphansSheet.titleCount"), {
          count: String(count),
        }),
      description: t("orphansSheet.description"),
      empty: t("orphansSheet.empty"),
      loading: t("orphansSheet.loading"),
      loadFailed: t("orphansSheet.loadFailed"),
      retry: t("orphansSheet.retry"),
      selectAll: t("orphansSheet.selectAll"),
      selectRowAria: (name: string) =>
        formatMessage(t.raw("orphansSheet.selectRowAria"), { name }),
      selectedCount: (count: number) =>
        formatMessage(t.raw("orphansSheet.selectedCount"), {
          count: String(count),
        }),
      accountLabel: t("orphansSheet.accountLabel"),
      accountPlaceholder: t("orphansSheet.accountPlaceholder"),
      assignSelected: t("orphansSheet.assignSelected"),
      emptyAccounts: t("orphansSheet.emptyAccounts"),
      emptyAccountsCta: t("orphansSheet.emptyAccountsCta"),
      deleteSelected: t("orphansSheet.deleteSelected"),
      confirmTitle: t("orphansSheet.confirmTitle"),
      confirmDescription: (count: number) =>
        formatMessage(t.raw("orphansSheet.confirmDescription"), {
          count: String(count),
        }),
      confirm: (count: number) =>
        formatMessage(t.raw("orphansSheet.confirm"), {
          count: String(count),
        }),
      toastDeleted: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("orphansSheet.toastDeleted")
            : t.raw("orphansSheet.toastDeletedPlural"),
          { count: String(count) },
        ),
      toastFailed: t("orphansSheet.toastFailed"),
      toastAssigned: (count: number) =>
        formatMessage(
          count === 1
            ? t.raw("orphansSheet.toastAssigned")
            : t.raw("orphansSheet.toastAssignedPlural"),
          { count: String(count) },
        ),
      toastAssignFailed: t("orphansSheet.toastAssignFailed"),
      close: t("orphansSheet.close"),
    },
    outbox: {
      conflict: {
        title: t("outbox.conflict.title"),
        description: t("outbox.conflict.description"),
        deviceField: (label: string) =>
          formatMessage(t.raw("outbox.conflict.deviceField"), { label }),
        serverField: (label: string) =>
          formatMessage(t.raw("outbox.conflict.serverField"), { label }),
        fields: {
          payee: t("outbox.conflict.fields.payee"),
          amount: t("outbox.conflict.fields.amount"),
          category: t("outbox.conflict.fields.category"),
        },
        keepMine: t("outbox.conflict.keepMine"),
        useServer: t("outbox.conflict.useServer"),
        toast: {
          discarded: t("outbox.conflict.toast.discarded"),
          stillSyncing: t("outbox.conflict.toast.stillSyncing"),
          synced: t("outbox.conflict.toast.synced"),
        },
      },
      settings: {
        enableOfflineEdits: t("outbox.settings.enableOfflineEdits"),
        enableOfflineDescription: t("outbox.settings.enableOfflineDescription"),
        toast: {
          enabledTitle: t("outbox.settings.toast.enabledTitle"),
          enabledDescription: t("outbox.settings.toast.enabledDescription"),
          disabledTitle: t("outbox.settings.toast.disabledTitle"),
          disabledDescription: t("outbox.settings.toast.disabledDescription"),
        },
      },
      status: {
        notSyncedYet: t("outbox.status.notSyncedYet"),
        disabledHint: t("outbox.status.disabledHint"),
        titleSovereign: t("outbox.status.titleSovereign"),
        titleDefault: t("outbox.status.titleDefault"),
        online: t("outbox.status.online"),
        offline: t("outbox.status.offline"),
        statusLine: (connectivity: string, queued: number, lastSync: string) =>
          formatMessage(t.raw("outbox.status.statusLine"), {
            connectivity,
            queued: String(queued),
            lastSync,
          }),
        sovereignBadge: t("outbox.status.sovereignBadge"),
        refresh: t("outbox.status.refresh"),
        explanation: t("outbox.status.explanation"),
      },
    },
  };
}
