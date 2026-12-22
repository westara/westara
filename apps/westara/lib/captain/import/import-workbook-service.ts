import "server-only";

import { and, eq } from "drizzle-orm";

import { getAccountsSettings } from "@/lib/captain/accounts";
import type {
  ImportJobPayload,
  ImportPreview,
  ImportProgress,
  ImportResult,
  ParsedWorkbook,
} from "@/lib/captain/core/types";
import type { ImportGateReason } from "@/lib/captain/import/import-copy-loader";
import {
  applyInstrumentMapping,
  defaultInstrumentMappingFromProposals,
  listInstrumentTickerOptions,
  proposeInstrumentMapping,
  remapParsedTransactionsWithRefs,
  type TransactionInstrumentMapping,
} from "@/lib/captain/import/import-instrument-map-shared";
import { runImportJob } from "@/lib/captain/import/import-job";
import { parseImportJobPayload } from "@/lib/captain/import/import-job-shared";
import {
  applyTransactionAccountMapping,
  filterParsedWorkbook,
  type ProgressCallback,
  parseWorkbook,
  toImportPreview,
} from "@/lib/captain/import/import-parser";
import {
  getLogbookTransactionDedupIndex,
  persistWorkbookImport,
} from "@/lib/captain/import/import-persist";
import { duplicateAccountIdsByTransactionRow } from "@/lib/captain/import/import-preview-account-dupes";
import {
  applySheetSelection,
  canCommitImport,
  defaultSelectedSheets,
  parseSelectedSheetsInput,
} from "@/lib/captain/import/import-preview-shared";
import { excludeNonImportableRows } from "@/lib/captain/import/import-row-audit-shared";
import { importSymbolsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import {
  loadImportSymbolRefsFromDb,
  mergeImportSymbolRefs,
} from "@/lib/captain/import/import-symbol-refs";
import {
  collectTransactionAccountKeys,
  countTransactionsByAccountKey,
  suggestTransactionAccountMapping,
  type TransactionAccountMapping,
  toImportAccountOption,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import {
  type ImportYearEndAumBundle,
  yearEndAumExistingForPlan,
} from "@/lib/captain/import/import-year-end-aum-shared";
import { scheduleImportJob } from "@/lib/captain/import/schedule-import-job";
import { getYearEndAumReport } from "@/lib/captain/reports/aum-report";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { parseYearEndAumFile } from "@/lib/captain/reports/year-end-aum-import-shared";
import { importJobs } from "@/lib/db/domain-schema";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export type ImportPreviewDedupOptions = {
  existingTransactionHashes: Set<string>;
  existingEconomicKeyCounts: Map<string, number>;
  existingEconomicMatchIndex: import("@/lib/captain/logbook/logbook-soft-match-shared").EconomicMatchIndex;
  existingExternalRefs: Set<string>;
  existingExternalRefsBare: Set<string>;
  manualSoftMatchKeys: Set<string>;
};

export async function loadImportPreviewDedupOptions(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<ImportPreviewDedupOptions> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const index = await getLogbookTransactionDedupIndex(userId);
  return {
    existingTransactionHashes: index.importHashes,
    existingEconomicKeyCounts: index.economicKeyCounts,
    existingEconomicMatchIndex: index.economicMatchIndex,
    existingExternalRefs: index.externalRefs,
    existingExternalRefsBare: index.externalRefsBare,
    manualSoftMatchKeys: index.manualSoftMatchKeys,
  };
}

/** Full pipeline: parse → validate → persist */
export async function runWorkbookImport(
  userId: string,
  buffer: ArrayBuffer,
  onProgress?: ProgressCallback,
): Promise<ImportResult> {
  await onProgress?.({
    phase: "parsing",
    step: "workbook",
    current: 0,
    total: 1,
  });
  const parsed = parseWorkbook(buffer);
  const preview = toImportPreview(parsed);
  const persist = await persistWorkbookImport(userId, parsed, onProgress);
  return { preview, persist };
}

/**
 * Remap workbook account names → fleet names for dedupe only when the
 * depot is unambiguous. Persist stores hashes under the fleet account name.
 * Ambiguous depots stay on the workbook label. Per-depot duplicate ids are
 * stamped on the manifest so changing the select recomputes new vs booked.
 */
async function resolvePreviewDedupContext(
  actorUserId: string,
  writeUserId: string,
  parsed: ParsedWorkbook,
  dedup: ImportPreviewDedupOptions,
): Promise<{
  parsedForDedup: ParsedWorkbook;
  dedupWithAliases: ImportPreviewDedupOptions;
  portfolioAccounts: Array<{ id: string; name: string }>;
}> {
  if (parsed.transactions.length === 0) {
    return {
      parsedForDedup: parsed,
      dedupWithAliases: dedup,
      portfolioAccounts: [],
    };
  }
  try {
    const accounts = (
      await getAccountsSettings(actorUserId, {
        kind: "person",
        userId: writeUserId,
      })
    ).map((account) => toImportAccountOption(account));
    const portfolioAccounts = accounts
      .filter(
        (account) =>
          account.accountType === "bank_portfolio" &&
          account.statementBook !== true,
      )
      .map((account) => ({ id: account.id, name: account.name }));
    if (accounts.length === 0) {
      return {
        parsedForDedup: parsed,
        dedupWithAliases: dedup,
        portfolioAccounts,
      };
    }
    const keys = collectTransactionAccountKeys(parsed.transactions);
    const mapping = suggestTransactionAccountMapping(
      keys,
      accounts,
      parsed.sourceAccount,
    );
    const accountNameById = new Map(
      accounts.map((account) => [account.id, account.name]),
    );

    if (Object.keys(mapping).length > 0) {
      return {
        parsedForDedup: {
          ...parsed,
          transactions: applyTransactionAccountMapping(
            parsed.transactions,
            mapping,
            accountNameById,
          ),
        },
        dedupWithAliases: dedup,
        portfolioAccounts,
      };
    }

    return {
      parsedForDedup: parsed,
      dedupWithAliases: dedup,
      portfolioAccounts,
    };
  } catch {
    return {
      parsedForDedup: parsed,
      dedupWithAliases: dedup,
      portfolioAccounts: [],
    };
  }
}

export async function buildWorkbookImportPreview(
  actorUserId: string,
  buffer: ArrayBuffer,
  filename: string,
  dedup: ImportPreviewDedupOptions,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  preview: ImportPreview;
  yearEndAum: ImportYearEndAumBundle | null;
}> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const parsed = parseWorkbook(buffer);
  // Account remap + symbol refs are independent tenant reads — run together.
  const [{ parsedForDedup, dedupWithAliases, portfolioAccounts }, dbRefs] =
    await Promise.all([
      resolvePreviewDedupContext(actorUserId, userId, parsed, dedup),
      withHouseholdLedgerDb(scope, (db) =>
        loadImportSymbolRefsFromDb(db, userId),
      ),
    ]);
  const importSymbolRefs = mergeImportSymbolRefs(
    parsed.holdings.map((holding) => ({
      symbol: holding.symbol,
      name: holding.name,
      accountName: holding.accountName,
      isin: holding.isin,
      wkn: holding.wkn,
    })),
    dbRefs,
  );
  // Propose from pre-remap rows so bankSymbol stays the bank ID (ISIN/WKN).
  const instrumentMapProposals = proposeInstrumentMapping(
    parsedForDedup.transactions,
    importSymbolRefs,
  );
  const remappedTransactions = remapParsedTransactionsWithRefs(
    parsedForDedup.transactions,
    importSymbolRefs,
  );

  // Keep workbook account keys for the mapping UI; only transaction rows for
  // hash/economic match use fleet names when auto-map succeeds.
  const preview = toImportPreview(
    {
      ...parsed,
      transactions: remappedTransactions,
    },
    filename,
    dedupWithAliases,
  );
  // Restore original workbook account keys for the link-accounts step.
  const duplicateIds = duplicateAccountIdsByTransactionRow(
    parsed.transactions,
    portfolioAccounts,
    dedup,
    importSymbolRefs,
  );
  if (preview.rowManifest) {
    for (const entry of preview.rowManifest) {
      if (entry.sheet !== "transactions") continue;
      const ids = duplicateIds.get(entry.row);
      if (ids) entry.duplicateOnAccountIds = ids;
    }
  }
  preview.transactionAccountKeys = collectTransactionAccountKeys(
    parsed.transactions,
  );
  preview.transactionAccountCounts = countTransactionsByAccountKey(
    parsed.transactions,
  );
  preview.instrumentMapProposals = instrumentMapProposals;
  preview.instrumentTickerOptions = listInstrumentTickerOptions(
    importSymbolRefs,
    instrumentMapProposals,
  );

  const yearEndParsed = parseYearEndAumFile(buffer, filename);
  let yearEndAum: ImportYearEndAumBundle | null = null;
  if (yearEndParsed.rows.length > 0) {
    // Same plan gate as the report pages: Free must not learn which years exist.
    const allowed = await canViewReports(actorUserId);
    const storedYears = allowed
      ? (await getYearEndAumReport(actorUserId, personFilter)).rows.map(
          (row) => row.year,
        )
      : [];
    yearEndAum = {
      preview: yearEndParsed,
      ...yearEndAumExistingForPlan({
        rows: yearEndParsed.rows,
        existingYears: storedYears,
        canViewReports: allowed,
      }),
    };
  }
  return { preview, yearEndAum };
}

export type EnqueueImportWorkbookInput = {
  userId: string;
  filename: string;
  buffer: ArrayBuffer;
  selectedSheetsRaw: FormDataEntryValue | null;
  transactionAccountMapping: TransactionAccountMapping;
  transactionInstrumentMapping?: TransactionInstrumentMapping;
  acknowledgeHoldingsSync: boolean;
  dedup: ImportPreviewDedupOptions;
  personFilter?: HouseholdPersonFilter;
};

export type EnqueueImportWorkbookResult =
  | {
      ok: true;
      jobId: string;
      preview: ImportPreview;
    }
  | {
      ok: false;
      reason: ImportGateReason | null;
      preview: ImportPreview;
    };

export async function enqueueImportWorkbookJob(
  input: EnqueueImportWorkbookInput,
): Promise<EnqueueImportWorkbookResult> {
  // Rate limit only after gate passes (see consume below) so failed validation
  // does not burn quota — and only once (job runner no longer consumes again).
  // Persist lands on writeUserId (the importer), never the household owner remap.
  const actorUserId = input.userId;
  const personFilter = input.personFilter ?? { kind: "all" };
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const parsed = parseWorkbook(input.buffer);
  const existingAccounts = (
    await getAccountsSettings(actorUserId, {
      kind: "person",
      userId,
    })
  ).map((account) => ({
    id: account.id,
    name: account.name,
    accountType: account.accountType,
  }));
  const accountNameById = new Map(
    existingAccounts.map((account) => [account.id, account.name]),
  );

  const dbRefs = await withHouseholdLedgerDb(scope, (db) =>
    loadImportSymbolRefsFromDb(db, userId),
  );
  const importSymbolRefs = mergeImportSymbolRefs(
    parsed.holdings.map((holding) => ({
      symbol: holding.symbol,
      name: holding.name,
      accountName: holding.accountName,
      isin: holding.isin,
      wkn: holding.wkn,
    })),
    dbRefs,
  );
  // Propose from raw bank rows, then auto-remap symbols for preview/commit.
  const instrumentMapProposals = proposeInstrumentMapping(
    parsed.transactions,
    importSymbolRefs,
  );
  const autoRemapped = remapParsedTransactionsWithRefs(
    parsed.transactions,
    importSymbolRefs,
  );
  const instrumentMapping: TransactionInstrumentMapping = {
    ...defaultInstrumentMappingFromProposals(instrumentMapProposals),
    ...(input.transactionInstrumentMapping ?? {}),
  };

  const previewForGate = toImportPreview(
    { ...parsed, transactions: autoRemapped },
    input.filename,
    input.dedup,
  );
  previewForGate.instrumentMapProposals = instrumentMapProposals;
  previewForGate.instrumentTickerOptions = listInstrumentTickerOptions(
    importSymbolRefs,
    instrumentMapProposals,
  );
  const selectedSheets =
    parseSelectedSheetsInput(input.selectedSheetsRaw) ??
    defaultSelectedSheets(previewForGate.sheets);
  const scopedPreviewForGate = applySheetSelection(
    previewForGate,
    selectedSheets,
  );

  const gate = canCommitImport(previewForGate, {
    acknowledgeHoldingsSync: input.acknowledgeHoldingsSync,
    acknowledgeWarnings: scopedPreviewForGate.summary.health !== "blocked",
    selectedSheets,
    transactionAccountMapping: input.transactionAccountMapping,
    existingAccounts,
    transactionInstrumentMapping: instrumentMapping,
    instrumentMapProposals,
  });

  if (!gate.ok) {
    return {
      ok: false,
      reason: gate.reason ?? null,
      preview: scopedPreviewForGate,
    } as const;
  }

  // Rate-limit the actor so a partner cannot exhaust the owner's quota.
  await consumeUserRateLimit(actorUserId, "import_workbook");

  const accountMapped =
    Object.keys(input.transactionAccountMapping).length > 0
      ? applyTransactionAccountMapping(
          autoRemapped,
          input.transactionAccountMapping,
          accountNameById,
        )
      : autoRemapped;
  const mappedTransactions = applyInstrumentMapping(
    accountMapped,
    instrumentMapping,
  );
  const parsedForImport: ParsedWorkbook = {
    ...parsed,
    transactions: mappedTransactions,
  };
  const preview = toImportPreview(parsedForImport, input.filename, input.dedup);
  preview.instrumentMapProposals = instrumentMapProposals;
  preview.instrumentTickerOptions = listInstrumentTickerOptions(
    importSymbolRefs,
    instrumentMapProposals,
  );
  const scopedPreview = applySheetSelection(preview, selectedSheets);
  const filteredParsed = excludeNonImportableRows(
    filterParsedWorkbook(parsedForImport, selectedSheets, preview.sheets),
    scopedPreview.rowManifest ?? [],
  );

  const rowsTotal =
    scopedPreview.accounts +
    scopedPreview.holdings +
    scopedPreview.transactions +
    scopedPreview.closedPositions +
    scopedPreview.dividends +
    scopedPreview.budgetEntries +
    scopedPreview.aumSnapshots +
    scopedPreview.momentumSignals;

  // Reject before the job is queued so the captain gets the plan limit
  // instead of a failed background import.
  await assertSymbolQuotaForSymbols(
    actorUserId,
    importSymbolsThatCanOpenHoldings({
      holdings: filteredParsed.holdings,
      transactions: filteredParsed.transactions,
      importHoldings: true,
      importTransactions: true,
    }),
  );

  const job = await withHouseholdLedgerDb(scope, async (db) => {
    const [created] = await db
      .insert(importJobs)
      .values({
        userId,
        filename: input.filename,
        status: "validating",
        rowsTotal,
        startedAt: new Date(),
        errors: {
          progress: {
            phase: "validating",
            step: "preview",
            current: 0,
            total: rowsTotal,
          } satisfies ImportProgress,
          preview: scopedPreview,
          selectedSheets,
        },
      })
      .returning();

    return created;
  });

  scheduleImportJob(() =>
    runImportJob(
      actorUserId,
      job.id,
      input.filename,
      filteredParsed,
      scopedPreview,
      selectedSheets,
      input.transactionAccountMapping,
      instrumentMapping,
      personFilter,
    ),
  );

  return { ok: true, jobId: job.id, preview: scopedPreview };
}

export type ImportJobStatusView = {
  id: string;
  status: string;
  filename: string;
  rowsTotal: number | null;
  rowsImported: number | null;
  payload: ImportJobPayload | null;
  preview: ImportPreview | null;
  persist: ImportJobPayload["persist"] | null;
  message: string | null;
  error: string | null;
  progress: ImportProgress | null;
};

export async function getImportJobStatusForUser(
  actorUserId: string,
  jobId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<ImportJobStatusView | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [job] = await db
      .select()
      .from(importJobs)
      .where(
        and(
          eq(importJobs.id, jobId),
          ledgerUserIdPredicate(importJobs.userId, scope.filterUserIds),
        ),
      );

    if (!job) return null;

    const payload = parseImportJobPayload(job.errors);
    return {
      id: job.id,
      status: job.status,
      filename: job.filename,
      rowsTotal: job.rowsTotal,
      rowsImported: job.rowsImported,
      payload,
      preview: payload?.preview ?? null,
      persist: payload?.persist ?? null,
      message: payload?.message ?? null,
      error: payload?.error ?? null,
      progress: payload?.progress ?? null,
    };
  });
}
