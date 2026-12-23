"use client";

/**
 * State for the Kontoauszug → Istwerte import session.
 * Sibling hooks read this bag. They do not own a second copy of it.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import type { PlanUpgradeRescuePanel } from "@/lib/billing/plan-upgrade-rescue-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { initialBankCsvSaveFiltersState } from "@/lib/captain/ai/bank-csv-import-ui-shared";
import type { BankCsvReadProblem } from "@/lib/captain/ai/bank-csv-read-problem-shared";
import type {
  BankCsvAnalyzeResult,
  BankCsvDupImpact,
  BankCsvTransactionRow,
  BankStatementSummary,
  CrossAccountImportExisting,
} from "@/lib/captain/ai/bank-csv-shared";
import type { BankImportSaved } from "@/lib/captain/budget/bank-import-saved-shared";
import { readBankImportPrefs } from "@/lib/captain/budget/budget-bank-import-habit-shared";
import { fetchBudgetRules } from "@/lib/captain/budget/budget-rules-client-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

export function useBankCsvImportState(options?: {
  initialLoading?: boolean;
  initialFileName?: string | null;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  /** Category/flow edits during local→Grok window — never overwrite on upgrade. */
  const protectedCategoryIdsRef = useRef<Set<string>>(new Set());
  /** Fresh rules for each new file; reused for the Grok/deeper pass. */
  const importRulesPromiseRef = useRef<Promise<BudgetRuleRow[]> | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(Boolean(options?.initialLoading));
  const [budgetRescue, setBudgetRescue] =
    useState<PlanUpgradeRescuePanel | null>(null);
  const [applying, setApplying] = useState(false);
  const [deeperLoading, setDeeperLoading] = useState(false);
  const [result, setResult] = useState<BankCsvAnalyzeResult | null>(null);
  const [rows, setRows] = useState<BankCsvTransactionRow[]>([]);
  /** Always-current rows for event handlers (updated in effect — not during render). */
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const [saveFilters, setSaveFilters] = useState(() =>
    initialBankCsvSaveFiltersState(readBankImportPrefs()),
  );
  /**
   * Import-run label: auto from CAMT account name until the captain edits.
   * Empty + no CAMT name → date/time at save via resolveBudgetImportRunLabel.
   */
  const [labelEdited, setLabelEdited] = useState(false);
  const [labelDraft, setLabelDraft] = useState("");
  /**
   * Account picker: auto soft-match until the captain changes the select
   * (including choosing "No account").
   */
  const [accountEdited, setAccountEdited] = useState(false);
  const [accountDraft, setAccountDraft] = useState("");
  /** Overflow: pick an existing Giro instead of creating from the statement. */
  const [preferExistingAccount, setPreferExistingAccount] = useState(false);
  /**
   * Bargeld switch override until the account or statement changes.
   * Default is OFF; the per-account pref lives in bank-import prefs.
   */
  const [fleetCashEdited, setFleetCashEdited] = useState(false);
  const [fleetCashDraft, setFleetCashDraft] = useState(false);
  const [importAccounts, setImportAccounts] = useState<AccountSettingsRow[]>(
    [],
  );
  const [rememberedAccountId, setRememberedAccountId] = useState<string | null>(
    null,
  );
  // New premium import UX state
  const [parseSummary, setParseSummary] = useState<BankStatementSummary | null>(
    null,
  );
  /** Optional user-entered balances for CSV / files without CAMT OPBD/CLBD. */
  const [manualOpening, setManualOpening] = useState("");
  const [manualClosing, setManualClosing] = useState("");
  const [isParsingFile, setIsParsingFile] = useState(
    Boolean(options?.initialLoading),
  );
  /** One entry per file that could not be read. Null when all is well. */
  const [readProblems, setReadProblems] = useState<
    readonly BankCsvReadProblem[] | null
  >(null);
  /** Chosen statement file. Shown in the import sheet while this session is open. */
  const [sourceFileName, setSourceFileName] = useState<string | null>(
    options?.initialFileName ?? null,
  );
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
  /** Set once the save is through: the sheet then shows its last page. */
  const [savedImport, setSavedImport] = useState<BankImportSaved | null>(null);
  const [importTruncated, setImportTruncated] = useState<{
    total: number;
    kept: number;
  } | null>(null);
  const [impactRetryToken, setImpactRetryToken] = useState(0);
  /** Settled impact snapshot — only trust when key matches current inputs. */
  const [impactSettled, setImpactSettled] = useState<{
    key: string;
    analysis: BankCsvDupImpact | null;
    error: boolean;
    /** Ledger rows for the settled check. Null until that check finishes. */
    /** Ledger rows for the file's months (payee kept for the H5 warning). */
    existing: readonly CrossAccountImportExisting[] | null;
  }>({ key: "", analysis: null, error: false, existing: null });
  // Track rows whose category was set by Merken in this session.
  // Feedback is a single calm summary line (modeled on drift-chip / reconcile status).
  // Never per-cell chrome — keeps the dense table quiet.
  const [ruleAppliedRowIds, setRuleAppliedRowIds] = useState<Set<string>>(
    new Set(),
  );

  // Snapshot for undo of the most recent rule-apply batch.
  const [lastRuleApplySnapshot, setLastRuleApplySnapshot] = useState<Map<
    string,
    string
  > | null>(null);

  // Normalized payee tokens for which a rule was successfully created during this import session.
  // Drives calm "Remembered" state on Merken buttons for matching rows.
  const [rememberedPayees, setRememberedPayees] = useState<Set<string>>(
    new Set(),
  );

  const loadImportRules = useCallback((refresh = false) => {
    if (refresh || !importRulesPromiseRef.current) {
      importRulesPromiseRef.current = fetchBudgetRules().catch(() => []);
    }
    return importRulesPromiseRef.current;
  }, []);

  const markCategoriesProtected = useCallback((ids: Iterable<string>) => {
    for (const id of ids) {
      protectedCategoryIdsRef.current.add(id);
    }
  }, []);

  return {
    fileRef,
    protectedCategoryIdsRef,
    importRulesPromiseRef,
    dragOver,
    setDragOver,
    loading,
    setLoading,
    budgetRescue,
    setBudgetRescue,
    applying,
    setApplying,
    deeperLoading,
    setDeeperLoading,
    result,
    setResult,
    rows,
    setRows,
    rowsRef,
    saveFilters,
    setSaveFilters,
    labelEdited,
    setLabelEdited,
    labelDraft,
    setLabelDraft,
    accountEdited,
    setAccountEdited,
    accountDraft,
    setAccountDraft,
    preferExistingAccount,
    setPreferExistingAccount,
    fleetCashEdited,
    setFleetCashEdited,
    fleetCashDraft,
    setFleetCashDraft,
    importAccounts,
    setImportAccounts,
    rememberedAccountId,
    setRememberedAccountId,
    parseSummary,
    setParseSummary,
    manualOpening,
    setManualOpening,
    manualClosing,
    setManualClosing,
    isParsingFile,
    setIsParsingFile,
    readProblems,
    setReadProblems,
    sourceFileName,
    setSourceFileName,
    loadingMessage,
    setLoadingMessage,
    savedImport,
    setSavedImport,
    importTruncated,
    setImportTruncated,
    impactRetryToken,
    setImpactRetryToken,
    impactSettled,
    setImpactSettled,
    ruleAppliedRowIds,
    setRuleAppliedRowIds,
    lastRuleApplySnapshot,
    setLastRuleApplySnapshot,
    rememberedPayees,
    setRememberedPayees,
    loadImportRules,
    markCategoriesProtected,
  };
}

export type BankCsvImportState = ReturnType<typeof useBankCsvImportState>;
