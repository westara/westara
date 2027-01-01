"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import {
  type BankAisDepotTapeNoteModel,
  bankAisDepotTapeDisplayNote,
  formatBankAisDepotTapeNote,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import type {
  BankAisConnectionStatus,
  BankAisConnectScope,
  BankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { buildBankAisSyncToastTitle } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type BankAisTranslator = ReturnType<typeof useTranslations<"bankAis">>;

/**
 * Turbopack/HMR can serve a stale messages module. Un-guarded `t()` then
 * throws MISSING_MESSAGE and takes down Accounts (whisper + table) with it.
 */
function safeBankAisT(
  t: BankAisTranslator,
  key: Parameters<BankAisTranslator>[0],
  fallback: string,
): string {
  if (typeof t.has === "function" && !t.has(key)) return fallback;
  try {
    const value = t(key);
    return typeof value === "string" && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

export function useBankAisCopy() {
  const t = useTranslations("bankAis");
  const autopilot = useTranslations("budget.autopilot");
  const locale = useLocale();

  return useMemo(() => {
    const statusLabel = (status: BankAisConnectionStatus): string => {
      switch (status) {
        case "pending":
          return t("statusPending");
        case "linked":
          return t("statusLinked");
        case "expired":
          return t("statusExpired");
        case "error":
          return t("statusError");
        case "revoked":
          return t("statusRevoked");
        default:
          return status;
      }
    };

    return {
      title: t("title"),
      description: t("description"),
      connectTitle: t("connectTitle"),
      connectDescription: t("connectDescription"),
      connectSafetyWhisper: t("connectSafetyWhisper"),
      accessSandboxNote: t("accessSandboxNote"),
      safetyTitle: t("safetyTitle"),
      safetyLines: (aisp: string) => [
        t("safetyMoney"),
        t("safetyLogin"),
        formatMessage(t.raw("safetyLicensed"), { aisp }),
        t("safetyShare"),
        t("safetyStop"),
      ],
      safetyHelpLink: t("safetyHelpLink"),
      mapHelpLink: t("mapHelpLink"),
      disconnectHelpLink: t("disconnectHelpLink"),
      troubleshootHelpLink: t("troubleshootHelpLink"),
      fetchHelpLink: t("fetchHelpLink"),
      addMoreHelpLink: t("addMoreHelpLink"),
      categoriesHelpLink: t("categoriesHelpLink"),
      scopeLegend: t("scopeLegend"),
      bankPickerLegend: t("bankPickerLegend"),
      scopeCashTitle: t("scopeCashTitle"),
      scopeCashMeta: t("scopeCashMeta"),
      scopeDepotTitle: t("scopeDepotTitle"),
      scopeDepotMeta: t("scopeDepotMeta"),
      scopeCardTitle: t("scopeCardTitle"),
      scopeCardMeta: t("scopeCardMeta"),
      scopeBausparenTitle: t("scopeBausparenTitle"),
      scopeBausparenMeta: t("scopeBausparenMeta"),
      scopeLoanTitle: t("scopeLoanTitle"),
      scopeLoanMeta: t("scopeLoanMeta"),
      scopeMembershipTitle: t("scopeMembershipTitle"),
      scopeMembershipMeta: t("scopeMembershipMeta"),
      scopeMoreTitle: t("scopeMoreTitle"),
      scopeMoreAria: t("scopeMoreAria"),
      scopeTitle: (scope: BankAisConnectScope) => {
        if (scope === "depot") return t("scopeDepotTitle");
        if (scope === "card") return t("scopeCardTitle");
        if (scope === "bausparen") return t("scopeBausparenTitle");
        if (scope === "loan") return t("scopeLoanTitle");
        if (scope === "membership") return t("scopeMembershipTitle");
        return t("scopeCashTitle");
      },
      scopeMeta: (scope: BankAisConnectScope) => {
        if (scope === "depot") return t("scopeDepotMeta");
        if (scope === "card") return t("scopeCardMeta");
        if (scope === "bausparen") return t("scopeBausparenMeta");
        if (scope === "loan") return t("scopeLoanMeta");
        if (scope === "membership") return t("scopeMembershipMeta");
        return t("scopeCashMeta");
      },
      continueToType: (type: string) =>
        formatMessage(t.raw("continueToType"), { type }),
      addMore: t("addMore"),
      alreadyLinkedChip: t("alreadyLinkedChip"),
      alreadyLinkedAtBank: t("alreadyLinkedAtBank"),
      alreadyLinkedAtBankBody: t("alreadyLinkedAtBankBody"),
      alreadyLinkedScope: (type: string) =>
        formatMessage(t.raw("alreadyLinkedScope"), { type }),
      connectAnotherLogin: t("connectAnotherLogin"),
      connectAnotherLoginHint: t("connectAnotherLoginHint"),
      toastAddScopeFailed: (type: string) =>
        formatMessage(t.raw("toastAddScopeFailed"), { type }),
      toastAddScopeNeedsSignIn: (type: string) =>
        formatMessage(t.raw("toastAddScopeNeedsSignIn"), { type }),
      toastAddScopeUnavailable: (type: string) =>
        formatMessage(t.raw("toastAddScopeUnavailable"), { type }),
      toastAddScopeConnected: (type: string) =>
        formatMessage(t.raw("toastAddScopeConnected"), { type }),
      addSelected: (types: readonly string[]) =>
        formatMessage(t.raw("addSelected"), { types: types.join(", ") }),
      removeSelected: (types: readonly string[]) =>
        formatMessage(t.raw("removeSelected"), { types: types.join(", ") }),
      removeConfirmTitle: t("removeConfirmTitle"),
      removeConfirmBody: (types: readonly string[]) =>
        formatMessage(t.raw("removeConfirmBody"), { types: types.join(", ") }),
      removeConfirmAction: t("removeConfirmAction"),
      removeLastTypeHint: t("removeLastTypeHint"),
      toastScopesOpened: (types: string) =>
        formatMessage(t.raw("toastScopesOpened"), { types }),
      toastScopesConnected: (types: string) =>
        formatMessage(t.raw("toastScopesConnected"), { types }),
      toastConsentCannotAdd: (types: string) =>
        formatMessage(t.raw("toastConsentCannotAdd"), { types }),
      toastVendorUnavailable: t("toastVendorUnavailable"),
      consentRefreshTitle: t("consentRefreshTitle"),
      consentRefreshBody: (types: string[]) =>
        formatMessage(t.raw("consentRefreshBody"), {
          types: types.join(", "),
        }),
      consentRefreshAction: t("consentRefreshAction"),
      downloadFailedNote: t("downloadFailedNote"),
      toastBankSignIn: t("toastBankSignIn"),
      toastStillImporting: (types: string) =>
        formatMessage(t.raw("toastStillImporting"), { types }),
      toastPendingRemove: t("toastPendingRemove"),
      toastRemoveFailed: (types: string) =>
        formatMessage(t.raw("toastRemoveFailed"), { types }),
      toastRemoveDone: (types: string) =>
        formatMessage(t.raw("toastRemoveDone"), { types }),
      toastRemovePartial: t("toastRemovePartial"),
      toastRemoveLastType: t("toastRemoveLastType"),
      toastRemoveUnsupported: t("toastRemoveUnsupported"),
      syncAccountWaiting: t("syncAccountWaiting"),
      syncAccountSyncing: t("syncAccountSyncing"),
      syncAccountDone: t("syncAccountDone"),
      syncAccountFailed: t("syncAccountFailed"),
      syncProgressTitle: t("syncProgressTitle"),
      progressReopen: safeBankAisT(t, "progressReopen", "Show progress"),
      syncProgressBody: t("syncProgressBody"),
      syncElapsed: (minutes: number) =>
        formatMessage(t.raw("syncElapsed"), { minutes: String(minutes) }),
      mapProgressTitle: t("mapProgressTitle"),
      mapProgressBody: t("mapProgressBody"),
      mapAccountReady: t("mapAccountReady"),
      syncAccountDownloadFailed: t("syncAccountDownloadFailed"),
      toastDownloadFailed: (accounts: string) =>
        formatMessage(t.raw("toastDownloadFailed"), { accounts }),
      searchPlaceholder: t("searchPlaceholder"),
      searchClearAria: t("searchClearAria"),
      searchNoMatch: t("searchNoMatch"),
      continueToBank: t("continueToBank"),
      continueWithBroker: (broker: string) =>
        formatMessage(
          safeBankAisT(t, "continueWithBroker", "Continue with {broker}"),
          { broker },
        ),
      banksapiDirectHint: safeBankAisT(
        t,
        "banksapiDirectHint",
        "You choose the bank on the next page.",
      ),
      countryMore: t("countryMore"),
      noBanks: t("noBanks"),
      varietyMore: t("varietyMore"),
      loadingBanks: t("loadingBanks"),
      sectionTitle: t("sectionTitle"),
      overflowSection: t("overflowSection"),
      connectCta: t("connectCta"),
      addBank: t("addBank"),
      lastSynced: t("lastSynced"),
      neverSynced: t("neverSynced"),
      whisperAria: t("whisperAria"),
      whisperLine: (input: {
        bankLabel: string | null;
        bankCount: number;
        when: string | null;
        surface?: "actuals" | "logbook" | "accounts";
      }) => {
        const depot = input.surface === "logbook";
        if (input.when) {
          if (input.bankCount > 1) {
            return formatMessage(
              t.raw(depot ? "whisperDepotMany" : "whisperMany"),
              {
                count: input.bankCount,
                when: input.when,
              },
            );
          }
          return formatMessage(
            t.raw(depot ? "whisperDepotOne" : "whisperOne"),
            {
              bank: input.bankLabel ?? t("title"),
              when: input.when,
            },
          );
        }
        if (input.bankCount > 1) {
          return formatMessage(
            t.raw(depot ? "whisperDepotNeverMany" : "whisperNeverMany"),
            {
              count: input.bankCount,
            },
          );
        }
        return formatMessage(
          t.raw(depot ? "whisperDepotNever" : "whisperNever"),
          {
            bank: input.bankLabel ?? t("title"),
          },
        );
      },
      whisperChrome: (input: {
        bankLabel: string | null;
        bankCount: number;
      }) => {
        if (input.bankCount > 1) {
          return formatMessage(t.raw("whisperChromeMany"), {
            count: input.bankCount,
          });
        }
        return input.bankLabel ?? t("title");
      },
      renewAccess: t("renewAccess"),
      disconnectTitle: t("disconnectTitle"),
      disconnectDescription: t("disconnectDescription"),
      unlink: t("unlink"),
      unlinkTitle: t("unlinkTitle"),
      unlinkDescription: t("unlinkDescription"),
      disconnectAccounts: (count: number) =>
        formatMessage(t.raw("disconnectAccounts"), { count }),
      disconnectUndo: t("disconnectUndo"),
      disconnectUndoHint: t("disconnectUndoHint"),
      disconnectPendingHint: t("disconnectPendingHint"),
      wipeTitle: t("wipeTitle"),
      wipeDescription: t("wipeDescription"),
      wipeConfirmLabel: (name: string) =>
        formatMessage(t.raw("wipeConfirmLabel"), { name }),
      wipeCta: t("wipeCta"),
      wipeCounts: (cash: number, logbook: number) =>
        formatMessage(t.raw("wipeCounts"), {
          cash: String(cash),
          logbook: String(logbook),
        }),
      restoreWipe: t("restoreWipe"),
      toastUnlinked: t("toastUnlinked"),
      toastDisconnectScheduled: t("toastDisconnectScheduled"),
      toastDisconnectUndone: t("toastDisconnectUndone"),
      toastWiped: t("toastWiped"),
      toastWipeRestored: t("toastWipeRestored"),
      cancel: t("cancel"),
      returnTitle: t("returnTitle"),
      returnOkTitle: t("returnOkTitle"),
      returnOkBody: t("returnOkBody"),
      returnPendingTitle: t("returnPendingTitle"),
      returnConnecting: t("returnConnecting"),
      returnConnectingBody: t("returnConnectingBody"),
      returnErrorTitle: t("returnErrorTitle"),
      returnSigninTitle: t("returnSigninTitle"),
      returnLinkedBody: t("returnLinkedBody"),
      returnLinkedBodyDepot: t("returnLinkedBodyDepot"),
      returnPendingBody: t("returnPendingBody"),
      returnErrorBody: t("returnErrorBody"),
      returnSigninBody: t("returnSigninBody"),
      returnAccounts: (count: number) =>
        formatMessage(t.raw("returnAccounts"), { count }),
      returnSynced: (count: number) =>
        formatMessage(t.raw("returnSynced"), { count }),
      returnViewActuals: t("returnViewActuals"),
      returnViewAccounts: t("returnViewAccounts"),
      returnViewLogbook: t("returnViewLogbook"),
      returnDone: t("returnDone"),
      returnRetry: t("returnRetry"),
      mapTitle: t("mapTitle"),
      mapDescription: t("mapDescription"),
      mapHolderOwn: t("mapHolderOwn"),
      mapHolderUnknown: t("mapHolderUnknown"),
      mapHolderOtherHint: t("mapHolderOtherHint"),
      mapHolderJointHint: t("mapHolderJointHint"),
      mapHolderCreateFor: (name: string) =>
        formatMessage(t.raw("mapHolderCreateFor"), { name }),
      mapGrokHint: t("mapGrokHint"),
      mapTypedLinked: t("mapTypedLinked"),
      mapTypedAsk: t("mapTypedAsk"),
      lookbackLine: t("lookbackLine"),
      lookbackImport: t("lookbackImport"),
      returnSyncTitle: t("returnSyncTitle"),
      returnSyncBody: t("returnSyncBody"),
      returnSyncDepotTitle: t("returnSyncDepotTitle"),
      returnSyncDepotBody: t("returnSyncDepotBody"),
      addAnotherBank: t("addAnotherBank"),
      relinkCta: t("relinkCta"),
      relinkAddMoreTitle: safeBankAisT(t, "relinkAddMoreTitle", t("addMore")),
      relinkAddMoreBody: safeBankAisT(
        t,
        "relinkAddMoreBody",
        t("alreadyLinkedAtBankBody"),
      ),
      mapActionLink: t("mapActionLink"),
      mapActionCreate: t("mapActionCreate"),
      mapActionSkip: t("mapActionSkip"),
      mapAssignLabel: t("mapAssignLabel"),
      mapImport: t("mapImport"),
      mapPickAccount: t("mapPickAccount"),
      mapNoMatch: safeBankAisT(
        t,
        "mapNoMatch",
        "No matching Westara account · Create new or skip",
      ),
      mapAlreadyAssigned: (iban: string) =>
        formatMessage(t.raw("mapAlreadyAssigned"), { iban }),
      mapAlreadyLinked: t("mapAlreadyLinked"),
      mapAlreadyLinkedTo: (name: string) =>
        formatMessage(t.raw("mapAlreadyLinkedTo"), { name }),
      mapTwinHint: (count: number) =>
        formatMessage(t.raw("mapTwinHint"), { count: String(count) }),
      mapTwinHintLink: t("mapTwinHintLink"),
      kindLabel: (kind: BankAisRemoteKind | null | undefined) => {
        if (kind === "savings") return t("kindSavings");
        if (kind === "bausparen") return t("kindBausparen");
        if (kind === "card") return t("kindCard");
        if (kind === "depot") return t("kindDepot");
        if (kind === "loan") return t("kindLoan");
        if (kind === "membership") return t("kindMembership");
        if (kind === "cash") return t("kindCash");
        if (kind === "unknown") {
          return safeBankAisT(t, "kindUnknown", "Unclassified");
        }
        return null;
      },
      mapUnclear: safeBankAisT(
        t,
        "mapUnclear",
        "The bank did not name this type",
      ),
      mapChange: safeBankAisT(t, "mapChange", "Change"),
      mapSentenceCreate: (name: string) => {
        if (typeof t.has === "function" && !t.has("mapSentenceCreate")) {
          return `New account · ${name}`;
        }
        try {
          return t("mapSentenceCreate", { name });
        } catch {
          return `New account · ${name}`;
        }
      },
      mapSentenceLink: (name: string) => {
        if (typeof t.has === "function" && !t.has("mapSentenceLink")) {
          return `Linked with ${name}`;
        }
        try {
          return t("mapSentenceLink", { name });
        } catch {
          return `Linked with ${name}`;
        }
      },
      mapSentenceSkip: safeBankAisT(t, "mapSentenceSkip", "Skipped"),
      mapRecap: (accounts: number, skipped: number) => {
        if (typeof t.has === "function" && !t.has("mapRecap")) {
          return `${accounts} · ${skipped}`;
        }
        try {
          return t("mapRecap", { accounts, skipped });
        } catch {
          return `${accounts} · ${skipped}`;
        }
      },
      toastMapFailed: t("toastMapFailed"),
      toastMapLoadFailed: t("toastMapLoadFailed"),
      mapChooseAccounts: t("mapChooseAccounts"),
      mapChooseAccountsShort: t("mapChooseAccountsShort"),
      mapChooseAccountsOpen: (count: number) =>
        formatMessage(t.raw("mapChooseAccountsOpen"), {
          count: String(count),
        }),
      flowStepConnect: t("flowStepConnect"),
      flowStepMap: t("flowStepMap"),
      flowStepSync: t("flowStepSync"),
      flowStepperAria: t("flowStepperAria"),
      notAvailable: t("notAvailable"),
      refresh: t("refresh"),
      loading: t("loading"),
      notConfigured: t("notConfigured"),
      notEntitled: t("notEntitled"),
      country: t("country"),
      loadBanks: t("loadBanks"),
      sandboxHint: t("sandboxHint"),
      sandboxName: t("sandboxName"),
      syncNow: t("syncNow"),
      earlierBookingsCard: t("earlierBookingsCard"),
      earlierBookingsYear: t("earlierBookingsYear"),
      earlierBookingsHint: t("earlierBookingsHint"),
      toastEarlierLoaded: t("toastEarlierLoaded"),
      toastEarlierAlready: t("toastEarlierAlready"),
      toastEarlierNone: t("toastEarlierNone"),
      syncDepotNow: t("syncDepotNow"),
      syncBankNow: t("syncBankNow"),
      syncWait: t("syncWait"),
      syncDepotWait: t("syncDepotWait"),
      syncBankWait: t("syncBankWait"),
      refreshIdentity: t("refreshIdentity"),
      disconnect: t("disconnect"),
      linkAccount: t("linkAccount"),
      linkNone: t("linkNone"),
      linkSaved: t("linkSaved"),
      toastIdentityUpdated: t("toastIdentityUpdated"),
      toastIdentityUnchanged: t("toastIdentityUnchanged"),
      toastIdentityFailed: t("toastIdentityFailed"),
      toastIdentityNoAccount: t("toastIdentityNoAccount"),
      statusLabel,
      consentExpired: t("consentExpired"),
      reauthSoon: t("reauthSoon"),
      syncJustNow: t("syncJustNow"),
      peopleCount: (count: number) =>
        count === 1
          ? t("peopleCountOne")
          : formatMessage(t.raw("peopleCount"), { count }),
      manageBankAria: (bank: string) =>
        formatMessage(t.raw("manageBankAria"), { bank }),
      syncedAt: (when: string) => formatMessage(t.raw("syncedAt"), { when }),
      toastSync: (input: {
        created?: number;
        createdActuals?: number;
        createdLogbook?: number;
        accounts: number;
        failed: number;
        alreadyOnAccountName?: string | null;
        hostAccountName?: string | null;
      }) =>
        buildBankAisSyncToastTitle(input, {
          actuals: (count) =>
            formatMessage(t.raw("toastSyncActuals"), {
              created: String(count),
            }),
          actualsAccount: (count, account) =>
            formatMessage(t.raw("toastSyncActualsAccount"), {
              created: String(count),
              account,
            }),
          logbook: (count) =>
            formatMessage(t.raw("toastSyncLogbook"), {
              created: String(count),
            }),
          logbookAccount: (count, account) =>
            formatMessage(t.raw("toastSyncLogbookAccount"), {
              created: String(count),
              account,
            }),
          mixed: (actuals, logbook) =>
            formatMessage(t.raw("toastSyncMixed"), {
              actuals: String(actuals),
              logbook: String(logbook),
            }),
          current: t("toastSyncCurrent"),
          currentAccounts: (accounts) =>
            formatMessage(t.raw("toastSyncCurrentAccounts"), {
              accounts: String(accounts),
            }),
          failedSuffix: (failed) =>
            formatMessage(t.raw("toastSyncFailedSuffix"), {
              failed: String(failed),
            }),
          failedOnly: (failed) =>
            formatMessage(t.raw("toastSyncFailedCount"), {
              failed: String(failed),
            }),
          alreadyOn: (account) =>
            formatMessage(t.raw("toastSyncAlreadyOn"), { account }),
        }),
      toastSyncFirst: (created: number, account: string) =>
        formatMessage(t.raw("toastSyncFirst"), {
          created: String(created),
          account,
        }),
      toastSyncDepotFirst: (created: number, account: string) =>
        formatMessage(t.raw("toastSyncDepotFirst"), {
          created: String(created),
          account,
        }),
      toastSyncDepotHostFallback: t("toastSyncDepotHostFallback"),
      toastSyncDepotPositions: (hosts: string, many: boolean) =>
        formatMessage(
          String(
            t.raw(
              many ? "toastSyncDepotPositionsMany" : "toastSyncDepotPositions",
            ),
          ),
          { hosts },
        ),
      toastSyncDepotTapeEmpty: (hosts: string, many: boolean) =>
        formatMessage(
          String(
            t.raw(
              many ? "toastSyncDepotTapeEmptyMany" : "toastSyncDepotTapeEmpty",
            ),
          ),
          { hosts },
        ),
      toastSyncDepotPositionsHint: (many: boolean) =>
        many
          ? t("toastSyncDepotPositionsHintMany")
          : t("toastSyncDepotPositionsHint"),
      depotTapeImport: t("depotTapeImport"),
      depotTapeImportCta: (many: boolean) =>
        many ? t("depotTapeImportMany") : t("depotTapeImport"),
      depotTapeNoteFromModel: (model: BankAisDepotTapeNoteModel) =>
        formatBankAisDepotTapeNote(model, {
          filledOne: String(t.raw("depotTapeNoteFilledOne")),
          filledMany: String(t.raw("depotTapeNoteFilledMany")),
          onlyOne: String(t.raw("depotTapeNoteOnlyOne")),
          onlyMany: String(t.raw("depotTapeNoteOnlyMany")),
          emptyOne: String(t.raw("depotTapeNoteEmptyOne")),
          emptyMany: String(t.raw("depotTapeNoteEmptyMany")),
          othersOk: t("depotTapeNoteOthersOk"),
          hostsMore: String(t.raw("depotTapeHostsMore")),
          hostFallback: t("toastSyncDepotHostFallback"),
        }),
      toastSyncAlreadyOn: (account: string) =>
        formatMessage(t.raw("toastSyncAlreadyOn"), { account }),
      mergeUseThis: t("mergeUseThis"),
      mergeUseThese: (count: number) =>
        formatMessage(t.raw("mergeUseThese"), { count: String(count) }),
      mergeDuplicateHint: (name: string) =>
        formatMessage(t.raw("mergeDuplicateHint"), { name }),
      mergeDuplicateHintMany: (count: number) =>
        formatMessage(t.raw("mergeDuplicateHintMany"), {
          count: String(count),
        }),
      mergeTitle: (account: string) =>
        formatMessage(t.raw("mergeTitle"), { account }),
      mergeTitleMany: (count: number) =>
        formatMessage(t.raw("mergeTitleMany"), { count: String(count) }),
      mergeThisAccount: t("mergeThisAccount"),
      mergeLead: (other: string) =>
        formatMessage(t.raw("mergeLead"), { other }),
      mergeLeadMany: t("mergeLeadMany"),
      mergePickKeep: t("mergePickKeep"),
      mergeRowThis: t("mergeRowThis"),
      mergeRowBank: t("mergeRowBank"),
      mergeRowActuals: (count: number) =>
        formatMessage(t.raw("mergeRowActuals"), { count: String(count) }),
      mergeRowActivity: (count: number) =>
        formatMessage(t.raw("mergeRowActivity"), { count: String(count) }),
      mergeRowEmpty: t("mergeRowEmpty"),
      mergeKept: (account: string) =>
        formatMessage(t.raw("mergeKept"), { account }),
      mergeMoved: t("mergeMoved"),
      mergeMovedMany: t("mergeMovedMany"),
      mergeRemoved: (other: string) =>
        formatMessage(t.raw("mergeRemoved"), { other }),
      mergeRemovedMany: t("mergeRemovedMany"),
      mergeConfirm: t("mergeConfirm"),
      toastMerged: (account: string) =>
        formatMessage(t.raw("toastMerged"), { account }),
      toastMergedDropped: (other: string) =>
        formatMessage(t.raw("toastMergedDropped"), { other }),
      toastMergedDroppedMany: (count: number) =>
        formatMessage(t.raw("toastMergedDroppedMany"), {
          count: String(count),
        }),
      toastMergedKept: (other: string) =>
        formatMessage(t.raw("toastMergedKept"), { other }),
      toastMergedKeptMany: (count: number) =>
        formatMessage(t.raw("toastMergedKeptMany"), {
          count: String(count),
        }),
      toastSyncGrok: t("toastSyncGrok"),
      toastIntegrityBalanced: t("toastIntegrityBalanced"),
      toastIntegrityGap: t("toastIntegrityGap"),
      toastDisconnected: t("toastDisconnected"),
      toastLoadFailed: t("toastLoadFailed"),
      toastBanksFailed: t("toastBanksFailed"),
      toastConnectFailed: t("toastConnectFailed"),

      toastStarterRules: {
        addedOne: autopilot("toast.starterAddedOne"),
        addedMany: String(autopilot.raw("toast.starterAddedMany")),
        description: autopilot("toast.starterAddedDescription"),
        openRules: autopilot("toast.starterAddedAction"),
      },
      toastSyncFailed: t("toastSyncFailed"),
      toastDisconnectFailed: t("toastDisconnectFailed"),
      toastNoLink: t("toastNoLink"),
      toastRenewFailed: t("toastRenewFailed"),
      depotTapeNote: (lastError: string | null | undefined) =>
        bankAisDepotTapeDisplayNote(lastError, locale),
      countryLabel: (code: string) => {
        try {
          return t(`countries.${code}` as "countries.DE");
        } catch {
          return code;
        }
      },
    };
  }, [autopilot, locale, t]);
}

export type BankAisCopy = ReturnType<typeof useBankAisCopy>;
