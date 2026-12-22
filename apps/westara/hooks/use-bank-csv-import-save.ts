"use client";

/**
 * Pre-save duplicate impact and the commit: budget rows plus optional Fleet cash.
 */

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import type { BankCsvCopy } from "@/hooks/use-bank-csv-copy";
import type { BankCsvImportAccountModel } from "@/hooks/use-bank-csv-import-account";
import type { BankCsvImportReviewModel } from "@/hooks/use-bank-csv-import-review";
import {
  bankImportSaveDisabledTitle,
  buildBankImportStatementEnvelope,
  confirmCardFleetCash,
  crossAccountWarningForImport,
  fetchExistingForImpactPeriods,
  latestLedgerBookingDateForAccount,
  patchBankImportAccountIdentity,
  showBankImportCashOnlyToast,
} from "@/hooks/use-bank-csv-import-save-helpers";
import type { BankCsvImportState } from "@/hooks/use-bank-csv-import-state";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { isValidIbanFormat } from "@/lib/captain/accounts/account-iban-shared";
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
  type BankCsvSaveMergeMode,
  bankCsvImportSaveIsNoop,
  bankCsvSpendHref,
  buildBankCsvSavePlan,
  listBankCsvRowPeriods,
  listBankCsvSavePeriods,
  markBankCsvImportRows,
} from "@/lib/captain/ai/bank-csv-shared";
import {
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";
import {
  runBankImportAutoStichtag,
  showBankImportAutoStichtagToast,
} from "@/lib/captain/budget/bank-import-auto-stichtag-client";
import {
  bankImportFleetCashSwitchIntentionallyOff,
  bankImportShouldRememberFleetCashPref,
  formatBankImportStatementAmount,
} from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import {
  applyBankImportFleetCashConfirmingStale,
  bankImportFleetCashChangeLine,
  bankImportFleetCashHref,
  bankImportMayWriteFleetCash,
  bankImportSaveWouldProceed,
  bankImportStatementLooksLikeCardSlips,
  latestBankImportTxDate,
  resolveBankImportFleetCashEligibility,
  resolveBankImportFleetCashToggle,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";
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
import { showStarterBudgetRulesToast } from "@/lib/captain/budget/budget-rules-starter-toast-client-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { buildBankImportResultModel } from "@/lib/captain/toast/captain-result-toast-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

export function useBankCsvImportSave(input: {
  state: BankCsvImportState;
  account: BankCsvImportAccountModel;
  review: BankCsvImportReviewModel;
  copy: BankCsvCopy;
  autopilotCopy: {
    toast: {
      starterAddedOne: string;
      starterAddedMany: string;
      starterAddedDescription: string;
      starterAddedAction: string;
    };
  };
  formatLocale: string;
  toastCaptainError: (title: string, err: unknown) => void;
  persistNewCategories: (
    rows: readonly ({
      label: string;
      flow: BudgetFlow;
    } & BudgetCustomCategoryInsertDefaults)[],
  ) => Promise<unknown>;
  inModal: boolean;
  onClose?: () => void;
  onImportSuccess?: () => void;
  onModalSaveChromeChange?: (chrome: BankImportModalSaveChrome | null) => void;
  /** Sheet AlertDialog for the 409 staleAsOf force (S3-6); false = no force. */
  confirmStaleCash: (message: string) => Promise<boolean>;
  viewerUserId?: string | null;
}) {
  const router = useRouter();
  const { copy, autopilotCopy, formatLocale, toastCaptainError } = input;
  const { persistNewCategories, inModal, onClose, onImportSuccess } = input;
  const { onModalSaveChromeChange, confirmStaleCash, viewerUserId } = input;
  const {
    rows,
    result,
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
    setJustSaved,
    setRuleAppliedRowIds,
    setLastRuleApplySnapshot,
    setRememberedPayees,
  } = input.state;
  const saveToBudgetRef = useRef<() => Promise<void>>(async () => {});
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedChipTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
      if (savedChipTimeoutRef.current)
        clearTimeout(savedChipTimeoutRef.current);
    };
  }, []);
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
        closing: effectiveIntegrity?.closing ?? null,
        currency: effectiveIntegrity?.currency ?? null,
        multiStatement:
          parseSummary?.multiStatement === true ||
          effectiveIntegrity?.reason === "multi_statement",
        integrityStatus: effectiveIntegrity?.status ?? null,
        periodEnd: parseSummary?.periodEnd ?? null,
        lastTxDate: latestBankImportTxDate(rows),
        fileAccountName: parseSummary?.accountName ?? null,
        statementCardSlips: bankImportStatementLooksLikeCardSlips(rows),
        fileIban: parseSummary?.iban ?? null,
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
      parseSummary?.multiStatement,
      parseSummary?.periodEnd,
      parseSummary?.accountName,
      parseSummary?.iban,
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
  const updateFleetCash = resolveBankImportFleetCashToggle({
    eligibility: fleetCashEligibility,
    userEdited: fleetCashEdited,
    userValue: fleetCashDraft,
    rememberedPref: rememberedFleetCashPref,
  });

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
  const primarySaveLabel = saveIsFleetCashOnly
    ? copy.saveSection.fleetCashLabel
    : copy.saveSection.saveToBudget;
  const importRowMarks = useMemo(() => {
    const marks = markBankCsvImportRows(rows, ledgerExisting, {
      includeExpenses,
      includeIncome,
      excludeAccountTransfers,
      accountId: importAccountId.trim() || null,
      mergeMode: effectiveMergeMode,
    });
    const byId = new Map<string, BankCsvImportRowMark>();
    rows.forEach((row, index) => {
      const mark = marks[index];
      if (mark) byId.set(row.id, mark);
    });
    return byId;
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
          showStarterBudgetRulesToast(outcome.starterRulesCreated, {
            addedOne: autopilotCopy.toast.starterAddedOne,
            addedMany: autopilotCopy.toast.starterAddedMany,
            description: autopilotCopy.toast.starterAddedDescription,
            openRules: autopilotCopy.toast.starterAddedAction,
          });
          if (outcome.starterRulesCreated > 0) {
            void loadImportRules(true);
          }
        }

        let fleetCashApplied = false;
        let fleetCashFailedError: string | undefined;
        let fleetCashBlockedNote: string | undefined;
        let fleetCashAmountLabel: string | undefined;
        const mayWriteFleetCash = bankImportMayWriteFleetCash({
          persistedBudget: shouldPersistBudget,
          failed: outcome.failed,
        });
        const fleetCashAccountId =
          creatingFromFile && accountId
            ? accountId
            : fleetCashEligibility.accountId;
        const showCashSaved = (
          amount: string,
          asOfIso: string,
          href: string | null,
        ) => {
          showBankImportCashOnlyToast({
            title: copy.toasts.fleetCashOnlySaved,
            cashLabel: copy.importResult.cash,
            amount,
            detail: copy.importResult.cashAsOf(
              formatDate(asOfIso, formatLocale),
            ),
            actionLabel: href ? copy.importResult.viewCash : undefined,
            onAction: href ? () => router.push(href) : undefined,
          });
        };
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
            },
            () => confirmStaleCash(copy.saveSection.fleetCashStaleConfirm),
          );
          fleetCashAmountLabel = formatBankImportStatementAmount(
            fleetCashEligibility.closing,
            formatLocale,
          );
          if (cashResult.ok) {
            fleetCashApplied = true;
          } else if (shouldPersistBudget) {
            // Fold into the single Actuals result card — no second toast.
            fleetCashFailedError = cashResult.error;
          } else {
            toast.error(copy.toasts.fleetCashFailedOnly, {
              description: copy.toasts.fleetCashFailedDescription(
                cashResult.error,
              ),
            });
            return;
          }
        } else if (shouldApplyFleetCash && !mayWriteFleetCash) {
          fleetCashBlockedNote = copy.toasts.fleetCashSkippedFailedRows;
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
          storedOpeningAsOf: creatingFromFile
            ? null
            : (fleetCashAccountRow?.cashOpeningAsOf ?? null),
          switchIntentionallyOff: bankImportFleetCashSwitchIntentionallyOff({
            edited: fleetCashEdited,
            draft: fleetCashDraft,
            remembered: rememberedFleetCashPref,
          }),
          statementCardSlips: bankImportStatementLooksLikeCardSlips(rows),
          notes: copy.saveSection.fleetCashLogbookNotes(resolvedImportNote),
          statementIban: parseSummary?.iban,
        });

        const savedPeriods = listBankCsvSavePeriods(plan);
        const latestPeriod = savedPeriods[savedPeriods.length - 1];
        const spendHref =
          shouldPersistBudget && latestPeriod
            ? bankCsvSpendHref(latestPeriod)
            : null;
        // Second check: a balance gap after the save outranks the file check.
        const parityChecked = statementCheckAfterSave(
          effectiveIntegrity,
          outcome.balanceParity,
        );
        // After an auto-Stichtag the balance equals the closing: no gap note.
        const integrity = autoStichtag
          ? { status: "balanced" as const, delta: 0 }
          : parityChecked;
        const fleetHref =
          fleetCashApplied && fleetCashAccountId
            ? bankImportFleetCashHref(fleetCashAccountId)
            : null;

        if (shouldPersistBudget) {
          const integrityStatus = integrity?.status;
          const model = buildBankImportResultModel(
            {
              created: outcome.created,
              skipped: outcome.skipped,
              failed: outcome.failed,
              conversionFailed: outcome.conversionFailed,
              updated: outcome.updated,
              replaced: outcome.replaced,
              linked: outcome.linked,
              expenseCount: outcome.expenseLineCount,
              incomeCount: outcome.incomeLineCount,
              periods: savedPeriods,
              integrity:
                integrityStatus === "balanced" || integrityStatus === "gap"
                  ? integrityStatus
                  : null,
              gapAmount:
                integrityStatus === "gap"
                  ? formatBankImportStatementAmount(
                      Math.abs(integrity.delta),
                      formatLocale,
                    )
                  : null,
              cash:
                fleetCashApplied &&
                fleetCashAmountLabel &&
                fleetCashEligibility.asOfDate
                  ? {
                      amount: fleetCashAmountLabel,
                      asOf: formatDate(
                        fleetCashEligibility.asOfDate,
                        formatLocale,
                      ),
                    }
                  : null,
              cashError: fleetCashFailedError ?? null,
              cashBlockedNote: fleetCashBlockedNote ?? null,
            },
            copy.importResult,
            formatLocale,
            spendHref ? "bookings" : fleetHref ? "cash" : null,
          );
          showCaptainResultToast(model, {
            onAction: spendHref
              ? () => router.push(spendHref)
              : fleetHref
                ? () => router.push(fleetHref)
                : undefined,
          });
          if (autoStichtag) {
            showBankImportAutoStichtagToast({
              applied: autoStichtag,
              parityGap: parityChecked.status === "gap",
              amountLabel: formatBankImportStatementAmount(
                autoStichtag.balanceEur,
                formatLocale,
              ),
              dateLabel: formatDate(autoStichtag.asOfDate, formatLocale),
              copy: copy.toasts.autoStichtag,
              show: showCaptainResultToast,
              notify: toast,
              onUndone: () => router.refresh(),
            });
          }
        } else if (
          fleetCashApplied &&
          fleetCashAmountLabel &&
          fleetCashEligibility.asOfDate
        ) {
          showCashSaved(
            fleetCashAmountLabel,
            fleetCashEligibility.asOfDate,
            fleetHref,
          );
        }

        // Habit memory — last import + save prefs for next time
        const formatLabel =
          parseSummary?.badgeLabel ??
          (result ? bankFormatLabel(result.format) : "bank");
        if (shouldPersistBudget || fleetCashApplied) {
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
            switchOn: updateFleetCash,
          })
        ) {
          writeFleetCashPrefForAccount(accountId, updateFleetCash);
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
        setJustSaved(true);
        setRuleAppliedRowIds(new Set());
        setLastRuleApplySnapshot(null);
        setRememberedPayees(new Set());
        if (savedChipTimeoutRef.current)
          clearTimeout(savedChipTimeoutRef.current);
        savedChipTimeoutRef.current = setTimeout(
          () => setJustSaved(false),
          2200,
        );
        if (inModal && onClose) {
          if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
          closeTimeoutRef.current = setTimeout(() => onClose(), 900);
        }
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
    if (!inModal || !onModalSaveChromeChange) return;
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
    effectiveMergeMode,
    saveWouldChangeNothing,
    saveDisabled,
    ibanGate,
    saveIsFleetCashOnly,
    primarySaveLabel,
    saveToBudget,
    fleetCashEligibility,
    updateFleetCash,
    fleetCashChange,
    crossAccountWarning,
  };
}
