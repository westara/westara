"use client";

/**
 * Pre-save duplicate impact and the commit: budget rows plus optional Fleet cash.
 */

import { useEffect, useMemo, useRef, useState } from "react";

import type { BankCsvCopy } from "@/hooks/use-bank-csv-copy";
import type { BankCsvImportAccountModel } from "@/hooks/use-bank-csv-import-account";
import type { BankCsvImportReviewModel } from "@/hooks/use-bank-csv-import-review";
import {
  bankImportSaveDisabledTitle,
  buildBankImportStatementEnvelope,
  buildSavedBankImport,
  confirmCardFleetCash,
  crossAccountWarningForImport,
  fetchExistingForImpactPeriods,
  latestLedgerBookingDateForAccount,
  lookForContractsAfterSave,
  patchBankImportAccountIdentity,
} from "@/hooks/use-bank-csv-import-save-helpers";
import type { BankCsvImportState } from "@/hooks/use-bank-csv-import-state";
import { useBankImportFullIbanMatch } from "@/hooks/use-bank-import-full-iban-match";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { isValidIbanFormat } from "@/lib/captain/accounts/account-iban-shared";
import { readAccountSettingsRow } from "@/lib/captain/accounts/accounts-client-shared";
import { invalidateAccountsPickerCache } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { buildBankCsvImpactInputKey } from "@/lib/captain/ai/bank-csv-import-session-shared";
import {
  bankFormatLabel,
  isCamtFormat,
} from "@/lib/captain/ai/bank-csv-parsers";
import { persistBankCsvToBudget } from "@/lib/captain/ai/bank-csv-persist-shared";
import {
  analyzeBankCsvDupImpact,
  type BankCsvImportRowMark,
  type BankCsvImportRowSkipMatch,
  type BankCsvSaveMergeMode,
  bankCsvImportSaveIsNoop,
  bankCsvSpendHref,
  buildBankCsvSavePlan,
  listBankCsvRowPeriods,
  listBankCsvSavePeriods,
  markBankCsvImportRowsWithMatches,
} from "@/lib/captain/ai/bank-csv-shared";
import {
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";
import { runBankImportAutoStichtag } from "@/lib/captain/budget/bank-import-auto-stichtag-client";
import {
  bankImportFleetCashSwitchIntentionallyOff,
  bankImportShouldRememberFleetCashPref,
  decideBankImportAutoStichtag,
  formatBankImportStatementAmount,
} from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import {
  applyBankImportFleetCashConfirmingStale,
  bankImportFleetCashChangeLine,
  bankImportMayWriteFleetCash,
  bankImportSaveWouldProceed,
  bankImportStatementLooksLikeCardSlips,
  isCashSnapshotStaleRefusal,
  latestBankImportTxDate,
  resolveBankImportFleetCashEligibility,
  resolveBankImportFleetCashToggle,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import {
  bankImportPrintedBalance,
  bankImportSavedBalance,
} from "@/lib/captain/budget/bank-import-saved-shared";
import {
  writeBankImportIbanMemory,
  writeBankImportLast,
  writeBankImportPrefs,
  writeFleetCashPrefForAccount,
} from "@/lib/captain/budget/budget-bank-import-habit-shared";
import type { BankImportModalSaveChrome } from "@/lib/captain/budget/budget-bank-import-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCustomCategoryInsertDefaults } from "@/lib/captain/budget/budget-custom-categories-shared";
import { statementCheckAfterSave } from "@/lib/captain/budget/budget-import-balance-parity-shared";
import { evaluateBankImportIbanGate } from "@/lib/captain/budget/budget-import-iban-gate-shared";
import {
  BANK_IMPORT_CREATE_FROM_FILE_ID,
  resolveBudgetImportRunLabel,
} from "@/lib/captain/budget/budget-import-label-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

export function useBankCsvImportSave(input: {
  state: BankCsvImportState;
  account: BankCsvImportAccountModel;
  review: BankCsvImportReviewModel;
  copy: BankCsvCopy;
  formatLocale: string;
  toastCaptainError: (title: string, err: unknown) => void;
  persistNewCategories: (
    rows: readonly ({
      label: string;
      flow: BudgetFlow;
    } & BudgetCustomCategoryInsertDefaults)[],
  ) => Promise<unknown>;
  inModal: boolean;
  onImportSuccess?: () => void;
  onModalSaveChromeChange?: (chrome: BankImportModalSaveChrome | null) => void;
  /** Sheet AlertDialog for the 409 staleAsOf force (S3-6); false = no force. */
  confirmStaleCash: (message: string) => Promise<boolean>;
  viewerUserId?: string | null;
  /** The module is on for this captain: look for contracts after a save. */
  contractsEnabled?: boolean;
  /** Suggestions are waiting: the page under the sheet shows them. */
  onContractsFound?: () => void;
}) {
  const { copy, formatLocale, toastCaptainError } = input;
  const { persistNewCategories, inModal, onImportSuccess } = input;
  const { onModalSaveChromeChange, confirmStaleCash, viewerUserId } = input;
  const { contractsEnabled, onContractsFound } = input;
  const {
    rows,
    result,
    readProblems,
    fileRef,
    parseSummary,
    manualOpening,
    manualClosing,
    importAccounts,
    setImportAccounts,
    applying,
    setApplying,
    impactRetryToken,
    impactSettled,
    setImpactSettled,
    loadImportRules,
    fleetCashEdited,
    fleetCashDraft,
    setFleetCashEdited,
    setFleetCashDraft,
    setLabelEdited,
    setLabelDraft,
    accountEdited,
    accountDraft,
    setAccountEdited,
    setAccountDraft,
    setPreferExistingAccount,
    savedImport,
    setSavedImport,
    setRuleAppliedRowIds,
    setLastRuleApplySnapshot,
    setRememberedPayees,
  } = input.state;
  const saveToBudgetRef = useRef<() => Promise<void>>(async () => {});
  const {
    importAccountId,
    creatingFromFile,
    createFromFileDraft,
    effectiveIntegrity,
    rememberedFleetCashPref,
    bankImportAccountOptions,
    importLabel,
  } = input.account;
  const {
    includeExpenses,
    includeIncome,
    excludeAccountTransfers,
    mergeMode,
    savePlan,
  } = input.review;

  const buildStatementEnvelope = () =>
    buildBankImportStatementEnvelope({
      parseSummary,
      effectiveIntegrity,
      manualOpening,
      manualClosing,
      importAccountId,
    });

  // Input fingerprint for impact — when it changes, prior analysis is immediately stale.
  const impactInputKey = useMemo(
    () =>
      buildBankCsvImpactInputKey({
        rowIds: rows.map((row) => row.id),
        includeExpenses,
        includeIncome,
        excludeAccountTransfers,
        importAccountId,
        impactRetryToken,
        mergeMode,
      }),
    [
      rows,
      includeExpenses,
      includeIncome,
      excludeAccountTransfers,
      importAccountId,
      impactRetryToken,
      mergeMode,
    ],
  );

  // Pre-save dup + replace-impact: period-scoped, debounced, fail-closed.
  useEffect(() => {
    if (rows.length === 0) return;

    const keyAtSchedule = impactInputKey;
    const controller = new AbortController();
    const options = {
      includeExpenses,
      includeIncome,
      excludeAccountTransfers,
      accountId: importAccountId.trim() || null,
      mergeMode,
    };
    const timer = setTimeout(() => {
      async function runAnalysis() {
        if (controller.signal.aborted) return;
        try {
          const periods = listBankCsvRowPeriods(rows);
          const existing = await fetchExistingForImpactPeriods(
            periods,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          setImpactSettled({
            key: keyAtSchedule,
            analysis: analyzeBankCsvDupImpact(rows, existing, options),
            error: false,
            existing,
          });
        } catch (err) {
          if (controller.signal.aborted) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          // Fail closed: never pretend everything is new.
          setImpactSettled({
            key: keyAtSchedule,
            analysis: null,
            error: true,
            existing: null,
          });
        }
      }
      void runAnalysis();
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    impactInputKey,
    rows,
    includeExpenses,
    includeIncome,
    excludeAccountTransfers,
    importAccountId,
    mergeMode,
    setImpactSettled,
  ]);

  const impactPending = rows.length > 0 && impactSettled.key !== impactInputKey;
  const activeDupAnalysis =
    rows.length === 0 || impactPending ? null : impactSettled.analysis;
  const impactError = rows.length > 0 && !impactPending && impactSettled.error;
  const isAnalyzingDups = impactPending;

  /** Replace only matters when prior file-import lines exist in these months. */
  const effectiveMergeMode: BankCsvSaveMergeMode =
    (activeDupAnalysis?.priorBankImportCount ?? 0) > 0 ? mergeMode : "add";
  const saveWouldChangeNothing = activeDupAnalysis
    ? bankCsvImportSaveIsNoop({
        total: activeDupAnalysis.total,
        newCount: activeDupAnalysis.newCount,
        dupCount: activeDupAnalysis.dupCount,
        aisDupCount: activeDupAnalysis.aisDupCount,
        replaceRemoveCount: activeDupAnalysis.replaceRemoveCount,
        linkCount: activeDupAnalysis.linkCount,
        mode: effectiveMergeMode,
      })
    : false;
  const ledgerExisting =
    impactPending || impactSettled.error ? null : impactSettled.existing;
  const fleetCashAccountRow = creatingFromFile
    ? undefined
    : importAccounts.find((account) => account.id === importAccountId);
  const ledgerDatesKnown = ledgerExisting != null;
  const latestBookingDate = useMemo(
    () =>
      creatingFromFile
        ? null
        : latestLedgerBookingDateForAccount(ledgerExisting, importAccountId),
    [creatingFromFile, ledgerExisting, importAccountId],
  );
  // The bank's own figure stands in for a statement closing, on its own day.
  const printedBalance = bankImportPrintedBalance(
    parseSummary,
    effectiveIntegrity?.closing,
  );
  const { closingFromCamt, accountFullIbanMatched } =
    useBankImportFullIbanMatch({
      parseSummary,
      effectiveIntegrity,
      importAccountId,
      creatingFromFile,
    });
  const fleetCashEligibility = useMemo(
    () =>
      resolveBankImportFleetCashEligibility({
        accountId: creatingFromFile
          ? BANK_IMPORT_CREATE_FROM_FILE_ID
          : importAccountId,
        account:
          creatingFromFile && createFromFileDraft
            ? {
                id: BANK_IMPORT_CREATE_FROM_FILE_ID,
                name: createFromFileDraft.name,
                accountType: createFromFileDraft.accountType,
                nativeCurrency: createFromFileDraft.nativeCurrency,
              }
            : fleetCashAccountRow
              ? {
                  id: fleetCashAccountRow.id,
                  name: fleetCashAccountRow.name,
                  accountType: fleetCashAccountRow.accountType,
                  nativeCurrency: fleetCashAccountRow.nativeCurrency,
                }
              : null,
        closing: effectiveIntegrity?.closing ?? printedBalance?.amount ?? null,
        currency: effectiveIntegrity?.currency ?? null,
        multiStatement:
          parseSummary?.multiStatement === true ||
          effectiveIntegrity?.reason === "multi_statement",
        integrityStatus: effectiveIntegrity?.status ?? null,
        periodEnd: printedBalance?.asOfDate ?? parseSummary?.periodEnd ?? null,
        lastTxDate: latestBankImportTxDate(rows),
        fileAccountName: parseSummary?.accountName ?? null,
        statementCardSlips: bankImportStatementLooksLikeCardSlips(rows),
        fileIban: parseSummary?.iban ?? null,
        fullIbanMatch: accountFullIbanMatched,
        closingFromCamt,
        accountExplicit:
          accountEdited &&
          !creatingFromFile &&
          accountDraft === importAccountId,
        ledgerDatesKnown,
        latestBookingDate,
        storedOpeningAsOf: creatingFromFile
          ? null
          : (fleetCashAccountRow?.cashOpeningAsOf ?? null),
      }),
    [
      creatingFromFile,
      createFromFileDraft,
      importAccountId,
      fleetCashAccountRow,
      effectiveIntegrity,
      printedBalance,
      parseSummary?.multiStatement,
      parseSummary?.periodEnd,
      parseSummary?.accountName,
      parseSummary?.iban,
      accountFullIbanMatched,
      closingFromCamt,
      accountEdited,
      accountDraft,
      rows,
      ledgerDatesKnown,
      latestBookingDate,
    ],
  );
  // Card balance: the captain confirms the new figure before any write.
  const confirmCardCash = () =>
    confirmCardFleetCash({
      ...fleetCashEligibility,
      ibanLast4: fleetCashAccountRow?.ibanLast4,
      formatLocale,
      message: copy.saveSection.fleetCashCardConfirm,
    });
  const fleetCashToggle = resolveBankImportFleetCashToggle({
    eligibility: fleetCashEligibility,
    userEdited: fleetCashEdited,
    userValue: fleetCashDraft,
    rememberedPref: rememberedFleetCashPref,
  });
  // On only because of the CLBD default: not a choice to remember.
  const fleetCashOnByDefault =
    fleetCashToggle && !fleetCashEdited && rememberedFleetCashPref !== true;
  const fleetCashSwitchedOff = bankImportFleetCashSwitchIntentionallyOff({
    edited: fleetCashEdited,
    draft: fleetCashDraft,
    remembered: rememberedFleetCashPref,
  });
  const storedOpeningAsOf = creatingFromFile
    ? null
    : (fleetCashAccountRow?.cashOpeningAsOf ?? null);
  /** The printed balance is stored with the bookings, without a switch. */
  const takesPrintedBalance =
    printedBalance != null &&
    decideBankImportAutoStichtag({
      eligibility: fleetCashEligibility,
      fileStatus: effectiveIntegrity?.status,
      periodEnd: printedBalance.asOfDate,
      storedOpeningAsOf,
      switchIntentionallyOff: fleetCashSwitchedOff,
      statementCardSlips: bankImportStatementLooksLikeCardSlips(rows),
      printedByBank: true,
    }).advance;
  const updateFleetCash = fleetCashToggle || takesPrintedBalance;

  // Reset the switch override when the account or statement signal changes.
  const fleetCashResetKey = `${creatingFromFile ? BANK_IMPORT_CREATE_FROM_FILE_ID : importAccountId}|${fleetCashEligibility.closing ?? ""}|${fleetCashEligibility.asOfDate ?? ""}|${fleetCashEligibility.eligible}`;
  const [prevFleetCashResetKey, setPrevFleetCashResetKey] =
    useState(fleetCashResetKey);
  if (prevFleetCashResetKey !== fleetCashResetKey) {
    setPrevFleetCashResetKey(fleetCashResetKey);
    setFleetCashEdited(false);
    setFleetCashDraft(false);
  }

  const fleetCashChange = bankImportFleetCashChangeLine({
    toggleOn: updateFleetCash && fleetCashEligibility.eligible,
    currentBalance: fleetCashAccountRow?.nativeCashBalance,
    currentAsOf: null,
    nextBalance: fleetCashEligibility.closing,
    nextAsOf: fleetCashEligibility.asOfDate,
  });
  const crossAccountWarning = useMemo(
    () =>
      crossAccountWarningForImport({
        rows,
        ledgerExisting,
        creatingFromFile,
        importAccountId,
        importAccounts,
        viewerUserId,
      }),
    [
      ledgerExisting,
      creatingFromFile,
      importAccountId,
      importAccounts,
      rows,
      viewerUserId,
    ],
  );
  const canSaveWithFleetCash = bankImportSaveWouldProceed({
    hasBudgetSavePlan: savePlan.groups.length > 0,
    saveWouldChangeNothing,
    updateFleetCash,
    fleetCashEligible: fleetCashEligibility.eligible,
    hasAccountId: creatingFromFile || Boolean(importAccountId.trim()),
  });
  // Stable gate object: the footer chrome effect depends on it (S3-18).
  const ibanMultiStatement =
    parseSummary?.multiStatement === true ||
    effectiveIntegrity?.reason === "multi_statement";
  const ibanGate = useMemo(
    () =>
      evaluateBankImportIbanGate({
        fileIban: parseSummary?.iban,
        multiStatement: ibanMultiStatement,
        selected:
          bankImportAccountOptions.find((a) => a.id === importAccountId) ??
          null,
        accounts: bankImportAccountOptions,
        fileAccountName: parseSummary?.accountName,
      }),
    [
      parseSummary?.iban,
      ibanMultiStatement,
      bankImportAccountOptions,
      importAccountId,
      parseSummary?.accountName,
    ],
  );
  const saveDisabled = applying || !canSaveWithFleetCash || !ibanGate.ok;
  /** Cash-only when re-import is all dups / empty plan but Fleet cash will apply. */
  const saveIsFleetCashOnly =
    updateFleetCash &&
    fleetCashEligibility.eligible &&
    (saveWouldChangeNothing || savePlan.groups.length === 0);
  const primarySaveLabel = !saveIsFleetCashOnly
    ? copy.saveSection.saveToBudget
    : takesPrintedBalance
      ? copy.saveSection.saveBalance
      : copy.saveSection.fleetCashLabel;
  const { importRowMarks, importRowSkipMatches } = useMemo(() => {
    const planned = markBankCsvImportRowsWithMatches(rows, ledgerExisting, {
      includeExpenses,
      includeIncome,
      excludeAccountTransfers,
      accountId: importAccountId.trim() || null,
      mergeMode: effectiveMergeMode,
    });
    const byId = new Map<string, BankCsvImportRowMark>();
    const matchesById = new Map<string, BankCsvImportRowSkipMatch>();
    rows.forEach((row, index) => {
      const item = planned[index];
      if (!item) return;
      byId.set(row.id, item.mark);
      if (item.match) matchesById.set(row.id, item.match);
    });
    return { importRowMarks: byId, importRowSkipMatches: matchesById };
  }, [
    rows,
    ledgerExisting,
    includeExpenses,
    includeIncome,
    excludeAccountTransfers,
    importAccountId,
    effectiveMergeMode,
  ]);

  async function saveToBudget() {
    if (!ibanGate.ok) {
      toast.message(
        ibanGate.code === "mixed_statement"
          ? copy.saveSection.accountMixedStatementRefuse
          : copy.saveSection.accountIbanMismatchRefuse,
      );
      return;
    }
    const plan = buildBankCsvSavePlan(rows, {
      includeExpenses,
      includeIncome,
      excludeAccountTransfers,
    });
    const willUpdateFleetCash =
      updateFleetCash && fleetCashEligibility.eligible;
    const budgetWouldChangeNothing = saveWouldChangeNothing;
    const shouldPersistBudget =
      plan.groups.length > 0 && !budgetWouldChangeNothing;
    const shouldApplyFleetCash = willUpdateFleetCash;

    if (!shouldPersistBudget && !shouldApplyFleetCash) {
      toast.message(copy.toasts.nothingToSaveTitle, {
        description:
          plan.groups.length === 0
            ? plan.skippedExpenseCount + plan.skippedIncomeCount > 0
              ? copy.toasts.nothingToSaveNoDate
              : copy.toasts.nothingToSaveFilters
            : budgetWouldChangeNothing
              ? copy.merge.impact({
                  mode: effectiveMergeMode,
                  newCount: 0,
                  skipped: activeDupAnalysis?.dupCount ?? 0,
                  aisSkipped: activeDupAnalysis?.aisDupCount ?? 0,
                  removeCount: 0,
                  total: activeDupAnalysis?.total ?? 0,
                })
              : copy.toasts.nothingToSaveFilters,
      });
      return;
    }
    if (shouldApplyFleetCash && !confirmCardCash()) return;

    await withBusy(setApplying, async () => {
      let createdFromFileName: string | null = null;
      try {
        let statementEnvelope = buildStatementEnvelope();
        const resolvedImportNote = resolveBudgetImportRunLabel(importLabel, {
          formatLocale,
          now: new Date(),
        });
        let accountId = importAccountId.trim() || null;
        if (creatingFromFile && createFromFileDraft) {
          try {
            const created = await captainFetchJson<{
              account?: AccountSettingsRow;
            }>(withHouseholdPersonQuery("/api/settings/accounts"), {
              method: "POST",
              body: JSON.stringify({
                name: createFromFileDraft.name,
                accountType: createFromFileDraft.accountType,
                nativeCurrency: createFromFileDraft.nativeCurrency,
                institutionName: createFromFileDraft.institutionName,
                ownerLabel: createFromFileDraft.ownerLabel,
                ...(createFromFileDraft.iban &&
                isValidIbanFormat(createFromFileDraft.iban)
                  ? { iban: createFromFileDraft.iban }
                  : {}),
              }),
            });
            if (!created.account?.id) {
              toast.error(copy.toasts.accountCreateFailed);
              return;
            }
            accountId = created.account.id;
            createdFromFileName =
              created.account.name?.trim() || createFromFileDraft.name;
            setImportAccounts((prev) => {
              if (prev.some((row) => row.id === created.account?.id)) {
                return prev;
              }
              return [...prev, created.account as AccountSettingsRow];
            });
            invalidateAccountsPickerCache();
          } catch (err) {
            toastCaptainError(copy.toasts.accountCreateFailed, err);
            return;
          }
        }
        if (shouldPersistBudget && !accountId) {
          toast.error(copy.saveSection.accountRequired);
          return;
        }
        if (statementEnvelope && accountId) {
          statementEnvelope = { ...statementEnvelope, accountId };
        }

        let outcome: Awaited<ReturnType<typeof persistBankCsvToBudget>> = {
          created: 0,
          updated: 0,
          skipped: 0,
          failed: 0,
          conversionFailed: 0,
          replaced: 0,
          linked: 0,
          monthCount: 0,
          expenseLineCount: 0,
          incomeLineCount: 0,
          summary: copy.formatSavePlanSummary(plan),
          createdIds: [],
          statement: null,
          starterRulesCreated: 0,
        };

        if (shouldPersistBudget) {
          await persistNewCategories(
            plan.groups.map((group) => ({
              label: group.category,
              flow: group.flow,
            })),
          );
          outcome = await persistBankCsvToBudget(
            rows,
            {
              mergeMode: effectiveMergeMode,
              includeExpenses,
              includeIncome,
              excludeAccountTransfers,
            },
            statementEnvelope,
            {
              importNote: resolvedImportNote,
              accountId,
            },
          );
          if (outcome.starterRulesCreated > 0) {
            void loadImportRules(true);
          }
        }

        type TakenBalance = NonNullable<
          Parameters<typeof bankImportSavedBalance>[0]["taken"]
        >;
        let taken: TakenBalance | null = null;
        let fleetCashFailedError: string | undefined;
        const mayWriteFleetCash = bankImportMayWriteFleetCash({
          persistedBudget: shouldPersistBudget,
          failed: outcome.failed,
        });
        const fleetCashAccountId =
          creatingFromFile && accountId
            ? accountId
            : fleetCashEligibility.accountId;
        if (
          shouldApplyFleetCash &&
          mayWriteFleetCash &&
          fleetCashAccountId &&
          fleetCashEligibility.closing != null &&
          fleetCashEligibility.asOfDate
        ) {
          // 409 staleAsOf → explicit confirm, then force; never force silently.
          const cashResult = await applyBankImportFleetCashConfirmingStale(
            {
              accountId: fleetCashAccountId,
              balanceEur: fleetCashEligibility.closing,
              asOfDate: fleetCashEligibility.asOfDate,
              notes: copy.saveSection.fleetCashLogbookNotes(resolvedImportNote),
              fallbackError: copy.toasts.fleetCashFailedOnly,
              statementIban: parseSummary?.iban,
              // Default-caused on: the server re-checks the full IBAN.
              requireFullIbanMatch: fleetCashOnByDefault,
            },
            () => confirmStaleCash(copy.saveSection.fleetCashStaleConfirm),
          );
          if (cashResult.ok) {
            taken = {
              accountId: fleetCashAccountId,
              amount: cashResult.balanceEur,
              asOfDate: cashResult.asOfDate,
              previous: cashResult.previous,
              undoToken: cashResult.undoToken,
            };
          } else if (isCashSnapshotStaleRefusal(cashResult)) {
            // Refused as older and not confirmed: the stored balance stays.
            if (!shouldPersistBudget) return;
          } else if (shouldPersistBudget) {
            // The bookings are in. The last page says the balance is not.
            fleetCashFailedError = cashResult.error;
          } else {
            toast.error(copy.toasts.fleetCashFailedOnly, {
              description: copy.toasts.fleetCashFailedDescription(
                cashResult.error,
              ),
            });
            return;
          }
        }

        // Auto-Stichtag (replaces the "Bargeld setzen" offer): a balanced,
        // newer, non-card EUR cash statement sets the balance itself, unless
        // the user switched it off. No force: a stale refusal keeps the Stichtag.
        const autoStichtag = await runBankImportAutoStichtag({
          mayRun:
            shouldPersistBudget && mayWriteFleetCash && !shouldApplyFleetCash,
          accountId: fleetCashAccountId,
          eligibility: fleetCashEligibility,
          fileStatus: effectiveIntegrity?.status,
          periodEnd: parseSummary?.periodEnd,
          storedOpeningAsOf,
          switchIntentionallyOff: fleetCashSwitchedOff,
          statementCardSlips: bankImportStatementLooksLikeCardSlips(rows),
          notes: copy.saveSection.fleetCashLogbookNotes(resolvedImportNote),
          statementIban: parseSummary?.iban,
        });

        if (autoStichtag) {
          taken = {
            accountId: autoStichtag.accountId,
            amount: autoStichtag.balanceEur,
            asOfDate: autoStichtag.asOfDate,
            previous: autoStichtag.previous,
            undoToken: autoStichtag.undoToken,
          };
        }

        const latestPeriod = listBankCsvSavePeriods(plan).at(-1);
        // Second check: a balance gap after the save outranks the file check.
        // After an auto-Stichtag the balance equals the closing: no gap note.
        const integrity = autoStichtag
          ? { status: "balanced" as const, delta: 0 }
          : statementCheckAfterSave(effectiveIntegrity, outcome.balanceParity);

        // Habit memory — last import + save prefs for next time
        const formatLabel =
          parseSummary?.badgeLabel ??
          (result ? bankFormatLabel(result.format) : "bank");
        if (shouldPersistBudget || taken) {
          writeBankImportLast({
            at: new Date().toISOString(),
            format: formatLabel,
            integrityStatus: integrity.status ?? undefined,
            txCount: outcome.created,
          });
        }
        writeBankImportPrefs({
          // Never sticky-persist replace — safe “add only new” is the default each run.
          mergeMode: "add",
          excludeAccountTransfers,
          lastFormat: parseSummary?.format ?? result?.format,
          lastAccountId: accountId,
        });
        writeBankImportIbanMemory(parseSummary, accountId);
        // Per-account Bargeld pref, only from an eligible statement. Never
        // the legacy global key, never copied to other accounts (H1d).
        // Only an explicit choice (or an already-on switch) is remembered: an
        // untouched default must not turn into "off" and stop the next auto.
        if (
          fleetCashEligibility.eligible &&
          accountId &&
          bankImportShouldRememberFleetCashPref({
            edited: fleetCashEdited,
            switchOn: fleetCashToggle && !fleetCashOnByDefault,
          })
        ) {
          writeFleetCashPrefForAccount(accountId, fleetCashToggle);
        }
        // lastImportLabel refreshes via useSyncExternalStore (writeBankImportLast emits).

        // Best-effort: fill empty IBAN / name on the selected Captain account from CAMT meta.
        if (!creatingFromFile) {
          patchBankImportAccountIdentity({
            accountId,
            parseSummary,
            importAccounts,
          });
        }

        // Categories and Merken already happened in the review table.
        trackUmamiEvent(UMAMI_EVENTS.importComplete, {
          kind:
            parseSummary && isCamtFormat(parseSummary.format) ? "camt" : "csv",
        });
        onImportSuccess?.();
        setLabelEdited(false);
        setLabelDraft("");
        setAccountEdited(false);
        setAccountDraft("");
        setPreferExistingAccount(false);
        setRuleAppliedRowIds(new Set());
        setLastRuleApplySnapshot(null);
        setRememberedPayees(new Set());
        const savedAccount = await readAccountSettingsRow(accountId);
        setSavedImport(
          buildSavedBankImport({
            plan,
            outcome,
            cashOnly: !shouldPersistBudget,
            accountId,
            accountName:
              savedAccount?.name ??
              createdFromFileName ??
              fleetCashAccountRow?.name ??
              null,
            parseSummary,
            integrity: shouldPersistBudget ? integrity : null,
            balance: bankImportSavedBalance({
              account: savedAccount,
              file:
                fleetCashEligibility.closing != null &&
                fleetCashEligibility.asOfDate
                  ? {
                      amount: fleetCashEligibility.closing,
                      asOfDate: fleetCashEligibility.asOfDate,
                    }
                  : printedBalance,
              taken,
              failed:
                fleetCashFailedError &&
                fleetCashEligibility.closing != null &&
                fleetCashEligibility.asOfDate
                  ? {
                      amount: fleetCashEligibility.closing,
                      asOfDate: fleetCashEligibility.asOfDate,
                      error: fleetCashFailedError,
                      statementIban: parseSummary?.iban ?? null,
                    }
                  : null,
            }),
            balanceBlocked: shouldApplyFleetCash && !mayWriteFleetCash,
            bookingsHref:
              shouldPersistBudget && latestPeriod
                ? bankCsvSpendHref(latestPeriod)
                : null,
          }),
        );
        // Not awaited: the bookings are safe, and nobody waits for this.
        void lookForContractsAfterSave({
          enabled: contractsEnabled === true && shouldPersistBudget,
          created: outcome.created,
          onSummary: (contracts) =>
            setSavedImport((current) => current && { ...current, contracts }),
          onFound: onContractsFound,
        });
      } catch {
        toast.error(
          createdFromFileName
            ? copy.toasts.accountCreatedSaveFailed
            : copy.toasts.saveFailed,
        );
      }
    });
  }

  // Keep footer onSave pointing at the latest save handler.
  useEffect(() => {
    saveToBudgetRef.current = saveToBudget;
  });

  // Lift primary Save into sheet footer when modal — never sticky-in-scroll.
  useEffect(() => {
    // Once saved, the last page owns the footer.
    if (!inModal || !onModalSaveChromeChange || savedImport) return;
    if (readProblems) {
      onModalSaveChromeChange({
        ready: true,
        kind: "choose_file",
        saveDisabled: false,
        applying: false,
        saveLabel: copy.readProblem.chooseOther,
        summary: "",
        onSave: () => fileRef.current?.click(),
      });
      return () => onModalSaveChromeChange(null);
    }
    if (!result || rows.length === 0) {
      onModalSaveChromeChange(null);
      return () => onModalSaveChromeChange(null);
    }
    const disabledTitle = bankImportSaveDisabledTitle({
      ibanGate,
      creatingFromFile,
      importAccountId,
      accountOptionCount: bankImportAccountOptions.length,
      noopImpact:
        saveDisabled && saveWouldChangeNothing && activeDupAnalysis
          ? copy.merge.impact({
              mode: effectiveMergeMode,
              newCount: activeDupAnalysis.newCount,
              skipped: activeDupAnalysis.dupCount,
              aisSkipped: activeDupAnalysis.aisDupCount,
              removeCount: activeDupAnalysis.replaceRemoveCount,
              total: activeDupAnalysis.total,
            })
          : null,
      saveSection: copy.saveSection,
    });
    onModalSaveChromeChange({
      ready: true,
      saveDisabled,
      applying,
      saveLabel: primarySaveLabel,
      summary: saveIsFleetCashOnly
        ? fleetCashEligibility.closing != null && fleetCashEligibility.asOfDate
          ? copy.saveSection.fleetCashAmount(
              formatBankImportStatementAmount(
                fleetCashEligibility.closing,
                formatLocale,
              ),
              fleetCashEligibility.asOfDate,
            )
          : ""
        : "",
      disabledTitle,
      onSave: () => {
        void saveToBudgetRef.current();
      },
    });
    return () => onModalSaveChromeChange(null);
  }, [
    inModal,
    onModalSaveChromeChange,
    savedImport,
    readProblems,
    copy.readProblem,
    fileRef,
    result,
    rows.length,
    saveDisabled,
    ibanGate,
    applying,
    saveWouldChangeNothing,
    activeDupAnalysis,
    effectiveMergeMode,
    copy.merge,
    primarySaveLabel,
    saveIsFleetCashOnly,
    fleetCashEligibility.closing,
    fleetCashEligibility.asOfDate,
    copy.saveSection,
    formatLocale,
    importAccountId,
    creatingFromFile,
    bankImportAccountOptions.length,
  ]);

  return {
    impactError,
    isAnalyzingDups,
    activeDupAnalysis,
    importRowMarks,
    importRowSkipMatches,
    effectiveMergeMode,
    saveWouldChangeNothing,
    saveDisabled,
    ibanGate,
    saveIsFleetCashOnly,
    primarySaveLabel,
    saveToBudget,
    fleetCashEligibility,
    updateFleetCash,
    printedBalance,
    takesPrintedBalance,
    fleetCashChange,
    crossAccountWarning,
  };
}
