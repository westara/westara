"use client";

/**
 * Account match, statement integrity, and the per-account Bargeld pref.
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { BankCsvCopy } from "@/hooks/use-bank-csv-copy";
import type { BankCsvImportState } from "@/hooks/use-bank-csv-import-state";
import { knownBankOfFileFormat } from "@/lib/captain/accounts/account-bank-name-shared";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import { resolveBankCsvImportAccountChoice } from "@/lib/captain/ai/bank-csv-import-session-shared";
import { parseOptionalBalance } from "@/lib/captain/ai/bank-csv-import-ui-shared";
import { resolveManualStatementCurrency } from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import {
  getBankImportHabitClientSnapshot,
  getBankImportHabitServerSnapshot,
  readBankImportPrefs,
  readFleetCashPrefForAccount,
  subscribeBankImportHabit,
} from "@/lib/captain/budget/budget-bank-import-habit-shared";
import { lookupBankImportIbanMemory } from "@/lib/captain/budget/budget-import-account-memory-shared";
import {
  bankImportAccountMatchIsCreateFromFile,
  buildBankImportCreateFromFileDraft,
  formatBudgetImportRunLabel,
  prioritizeBankImportAccountsByFileIban,
  resolveBankImportAccountMatch,
  resolveBankImportDefaultLabel,
  resolveBankImportFileAccountHint,
} from "@/lib/captain/budget/budget-import-label-shared";
import {
  computeStatementIntegrity,
  type StatementIntegrityResult,
  statementIntegrityTxsFromBankRows,
} from "@/lib/captain/budget/budget-statement-integrity-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";

export function useBankCsvImportAccount(input: {
  state: BankCsvImportState;
  copy: BankCsvCopy;
  formatLocale: string;
}) {
  const { copy, formatLocale } = input;
  const {
    parseSummary,
    importAccounts,
    setImportAccounts,
    rememberedAccountId,
    setRememberedAccountId,
    labelEdited,
    labelDraft,
    accountEdited,
    accountDraft,
    preferExistingAccount,
    rows,
    manualOpening,
    manualClosing,
  } = input.state;

  const bankImportHabit = useSyncExternalStore(
    subscribeBankImportHabit,
    getBankImportHabitClientSnapshot,
    getBankImportHabitServerSnapshot,
  );
  const lastImportLabel = useMemo(() => {
    const last = bankImportHabit.last;
    if (!last) return null;
    try {
      return copy.habit.lastImport(
        last.format,
        formatDateTime(last.at, formatLocale),
      );
    } catch {
      return null;
    }
  }, [bankImportHabit.last, copy.habit, formatLocale]);

  const bankImportAccountOptions = useMemo(
    () =>
      prioritizeBankImportAccountsByFileIban(
        importAccounts,
        parseSummary?.iban,
      ),
    [importAccounts, parseSummary?.iban],
  );

  // Account the user confirmed for this file's IBAN before (hash lookup).
  const rememberedIbanAccountId = useMemo(() => {
    void bankImportHabit;
    return lookupBankImportIbanMemory(
      readBankImportPrefs().ibanAccountMemory,
      parseSummary?.iban,
    );
  }, [bankImportHabit, parseSummary?.iban]);
  const fileOpening = parseSummary?.integrity?.opening ?? null;
  const fileClosing = parseSummary?.integrity?.closing ?? null;
  const fileCurrency = parseSummary?.integrity?.currency ?? null;
  const fileBalances = useMemo(
    () =>
      parseSummary
        ? {
            opening: fileOpening,
            closing: fileClosing,
            currency: fileCurrency,
          }
        : null,
    [parseSummary, fileOpening, fileClosing, fileCurrency],
  );

  const autoImportAccountMatch = useMemo(
    () =>
      resolveBankImportAccountMatch({
        accounts: importAccounts,
        rememberedId: rememberedAccountId,
        rememberedIbanAccountId,
        fileBalances,
        fileAccountName: parseSummary?.accountName,
        fileIban: parseSummary?.iban,
        fileBank: knownBankOfFileFormat(parseSummary?.format),
        multiStatement: parseSummary?.multiStatement === true,
      }),
    [
      importAccounts,
      rememberedAccountId,
      rememberedIbanAccountId,
      fileBalances,
      parseSummary?.accountName,
      parseSummary?.iban,
      parseSummary?.format,
      parseSummary?.multiStatement,
    ],
  );
  const autoImportAccountId = autoImportAccountMatch.id ?? "";
  const createFromFileDraft = useMemo(() => {
    if (!parseSummary) return null;
    if (
      !bankImportAccountMatchIsCreateFromFile(autoImportAccountMatch.source)
    ) {
      return null;
    }
    return buildBankImportCreateFromFileDraft({
      fileIban: parseSummary.iban,
      fileAccountName: parseSummary.accountName,
      institutionName: parseSummary.institutionName,
      currency: parseSummary.integrity.currency,
      takenNames: bankImportAccountOptions.map((account) => account.name),
    });
  }, [parseSummary, autoImportAccountMatch.source, bankImportAccountOptions]);
  // Never keep a non-cash / inactive id selected (picker is bank_cash only).
  const accountChoice = resolveBankCsvImportAccountChoice({
    hasCreateFromFileDraft: Boolean(createFromFileDraft),
    accountEdited,
    preferExistingAccount,
    matchSource: autoImportAccountMatch.source,
    accountDraft,
    autoImportAccountId,
    optionIds: bankImportAccountOptions.map((account) => account.id),
  });
  const creatingFromFile = accountChoice.creatingFromFile;
  const accountMatchFromFile = accountChoice.accountMatchFromFile;
  const importAccountId = accountChoice.importAccountId;

  const selectedImportAccount = useMemo(
    () =>
      bankImportAccountOptions.find((a) => a.id === importAccountId) ?? null,
    [bankImportAccountOptions, importAccountId],
  );

  const autoImportLabel = resolveBankImportDefaultLabel({
    selectedAccountName: creatingFromFile ? null : selectedImportAccount?.name,
    createFromFileName: creatingFromFile ? createFromFileDraft?.name : null,
  });
  const importLabel = labelEdited ? labelDraft : autoImportLabel;

  const importLabelDefaultHint = useMemo(() => {
    if (autoImportLabel) return autoImportLabel;
    return formatBudgetImportRunLabel(new Date(), formatLocale);
  }, [autoImportLabel, formatLocale]);

  const importLabelPlaceholder = useMemo(
    () => copy.saveSection.importLabelPlaceholder(importLabelDefaultHint),
    [copy.saveSection, importLabelDefaultHint],
  );

  const fileAccountHint = useMemo(() => {
    if (creatingFromFile) return null;
    return resolveBankImportFileAccountHint({
      fileIban: parseSummary?.iban,
      selected: selectedImportAccount,
    });
  }, [creatingFromFile, parseSummary?.iban, selectedImportAccount]);

  useEffect(() => {
    let cancelled = false;
    void fetchAccountsSettingsClient()
      .then((accounts) => {
        if (cancelled) return;
        setImportAccounts(accounts);
        const prefs = readBankImportPrefs();
        setRememberedAccountId(prefs.lastAccountId ?? null);
      })
      .catch(() => {
        // optional — picker stays empty
      });
    return () => {
      cancelled = true;
    };
  }, [setImportAccounts, setRememberedAccountId]);

  /** Effective integrity: CAMT balances, or optional CSV opening/closing inputs. */
  const effectiveIntegrity: StatementIntegrityResult | null = useMemo(() => {
    if (!parseSummary) return null;
    const openManual = parseOptionalBalance(manualOpening);
    const closeManual = parseOptionalBalance(manualClosing);
    if (openManual != null && closeManual != null) {
      const { transactions, transactionCurrencies } =
        statementIntegrityTxsFromBankRows(rows);
      const currency = resolveManualStatementCurrency({
        transactionCurrencies,
        parseCurrency: parseSummary.integrity?.currency ?? null,
        accountCurrency: selectedImportAccount?.nativeCurrency ?? null,
      });
      return computeStatementIntegrity({
        opening: openManual,
        closing: closeManual,
        transactions,
        currency,
        transactionCurrencies,
      });
    }
    return parseSummary.integrity;
  }, [
    parseSummary,
    manualOpening,
    manualClosing,
    rows,
    selectedImportAccount?.nativeCurrency,
  ]);

  // Per-account Bargeld pref only. The legacy global key is never read.
  // Eligibility needs the loaded ledger, so it lives in the save hook.
  const rememberedFleetCashPref = useMemo(() => {
    void bankImportHabit;
    return readFleetCashPrefForAccount(
      creatingFromFile ? null : importAccountId,
    );
  }, [bankImportHabit, creatingFromFile, importAccountId]);

  return {
    lastImportLabel,
    importLabel,
    importLabelPlaceholder,
    importAccountId,
    bankImportAccountOptions,
    accountMatchFromFile,
    fileAccountHint,
    creatingFromFile,
    createFromFileDraft,
    effectiveIntegrity,
    rememberedFleetCashPref,
  };
}

export type BankCsvImportAccountModel = ReturnType<
  typeof useBankCsvImportAccount
>;
