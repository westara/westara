/**
 * Pure session choices for the bank CSV / CAMT import hook.
 * File pick, account picker resolution, impact fingerprint, category list.
 */

import {
  type BankStatementMeta,
  type ParseBankCsvResult,
  parseBankFile,
} from "@/lib/captain/ai/bank-csv-parsers";
import {
  type BankCsvReadProblem,
  bankCsvReadProblem,
} from "@/lib/captain/ai/bank-csv-read-problem-shared";
import {
  type BankImportAccountMatchSource,
  bankImportAccountMatchIsFromFile,
} from "@/lib/captain/budget/budget-import-label-shared";
import { detectImportFileLaneFromFile } from "@/lib/captain/import/import-lane-sniff-shared";

const BANK_CSV_UPLOAD_FILE = /\.(csv|txt|xml|zip)$/i;

/**
 * Every csv / txt / xml / zip in a drop, in order. A multi-file batch is ONE
 * upload: it is merged into one parse and one analyze request. The server
 * load stays bounded by BANK_CSV_MAX_IMPORT_ROWS on the merged rows, so no
 * extra per-batch file cap is needed here.
 */
export function selectBankCsvUploadFiles<T extends { name: string }>(
  files: Iterable<T>,
): T[] {
  const out: T[] = [];
  for (const file of files) {
    if (BANK_CSV_UPLOAD_FILE.test(file.name)) out.push(file);
  }
  return out;
}

/** Read one dropped file in full. Depot files belong to the other import. */
export async function readBankStatementFile(
  file: File,
): Promise<
  | { parsed: ParseBankCsvResult; problem?: undefined }
  | { problem: BankCsvReadProblem }
> {
  try {
    if ((await detectImportFileLaneFromFile(file)) === "portfolio") {
      return { problem: bankCsvReadProblem("broker_file", file.name) };
    }
    return { parsed: await parseBankFile(file) };
  } catch {
    return { problem: bankCsvReadProblem("corrupted", file.name) };
  }
}

const BALANCE_EPS = 0.005;

function mergeStatementMeta(parsed: readonly ParseBankCsvResult[]): {
  statement: BankStatementMeta | null;
  multiStatement: boolean;
} {
  const metas = parsed.map((p) => p.statement ?? null);
  if (parsed.some((p) => p.multiStatement)) {
    return { statement: null, multiStatement: true };
  }
  const ibans = new Set(metas.map((m) => m?.iban ?? null));
  const names = new Set(metas.map((m) => m?.accountName ?? null));
  const sameIdentity =
    metas.every((m) => m !== null) &&
    ibans.size === 1 &&
    names.size === 1 &&
    (ibans.has(null) ? !names.has(null) : true);
  if (!sameIdentity) {
    return { statement: null, multiStatement: true };
  }
  const ordered = [...metas].sort((a, b) =>
    (a?.periodStart ?? "").localeCompare(b?.periodStart ?? ""),
  ) as BankStatementMeta[];
  // Statement check only when the files chain: each opening = prior closing.
  let chained = ordered.every((m) => m.opening !== null && m.closing !== null);
  for (let i = 1; chained && i < ordered.length; i++) {
    const prev = ordered[i - 1]?.closing;
    const next = ordered[i]?.opening;
    if (prev == null || next == null || Math.abs(prev - next) > BALANCE_EPS) {
      chained = false;
    }
  }
  const first = ordered[0] as BankStatementMeta;
  const last = ordered[ordered.length - 1] as BankStatementMeta;
  return {
    multiStatement: false,
    statement: {
      ...first,
      opening: chained ? first.opening : null,
      closing: chained ? last.closing : null,
      periodStart: first.periodStart,
      periodEnd: last.periodEnd,
    },
  };
}

/**
 * Merge several parsed statement files into one parse (one import run).
 * Row ids are prefixed per file so they stay unique. One file → unchanged.
 */
export function mergeBankStatementParses(
  parsed: readonly ParseBankCsvResult[],
): ParseBankCsvResult {
  if (parsed.length === 1) return parsed[0] as ParseBankCsvResult;
  const first = parsed[0];
  if (!first) {
    return {
      format: "generic",
      transactions: [],
      errors: [],
      delimiter: ",",
      statement: null,
    };
  }
  const { statement, multiStatement } = mergeStatementMeta(parsed);
  return {
    format: parsed.every((p) => p.format === first.format)
      ? first.format
      : "generic",
    delimiter: first.delimiter,
    errors: parsed.flatMap((p) => p.errors),
    transactions: parsed.flatMap((p, i) =>
      p.transactions.map((tx) => ({ ...tx, id: `f${i}:${tx.id}` })),
    ),
    statement,
    multiStatement,
    printedBalance: multiStatement ? null : newestPrintedBalance(parsed),
    unreadRowCount: sumOf(parsed, (p) => p.unreadRowCount),
    pendingRowCount: sumOf(parsed, (p) => p.pendingRowCount),
    otherListRowCount: sumOf(parsed, (p) => p.otherListRowCount),
  };
}

/** Several files of one account: the balance with the latest day counts. */
function newestPrintedBalance(
  parsed: readonly ParseBankCsvResult[],
): ParseBankCsvResult["printedBalance"] {
  return parsed.reduce<NonNullable<
    ParseBankCsvResult["printedBalance"]
  > | null>((newest, result) => {
    const next = result.printedBalance;
    return next && (!newest || next.asOfDate > newest.asOfDate) ? next : newest;
  }, null);
}

function sumOf(
  parsed: readonly ParseBankCsvResult[],
  pick: (result: ParseBankCsvResult) => number | undefined,
): number {
  return parsed.reduce((sum, result) => sum + (pick(result) ?? 0), 0);
}

/**
 * Files of a multi-file batch that produced no rows and reported errors.
 * A readable file without bookings is not reported: one quiet month in a
 * batch of twelve is fine. `files[i]` pairs with `parsed[i]`.
 */
export function findFailedBankStatementBatchFiles(
  files: readonly { name: string }[],
  parsed: readonly Pick<ParseBankCsvResult, "transactions" | "issue">[],
): BankCsvReadProblem[] {
  const failed: BankCsvReadProblem[] = [];
  files.forEach((file, i) => {
    const p = parsed[i];
    if (!p || p.transactions.length > 0) return;
    if (!p.issue || p.issue.code === "no_rows") return;
    failed.push({ ...p.issue, fileName: file.name });
  });
  return failed;
}

/**
 * Picker resolution for one statement.
 * Create-from-file wins until the captain edits or asks for an existing Giro.
 * A draft id that is not in the cash picker is dropped.
 */
export function resolveBankCsvImportAccountChoice(input: {
  hasCreateFromFileDraft: boolean;
  accountEdited: boolean;
  preferExistingAccount: boolean;
  matchSource: BankImportAccountMatchSource;
  accountDraft: string;
  autoImportAccountId: string;
  optionIds: readonly string[];
}): {
  creatingFromFile: boolean;
  accountMatchFromFile: boolean;
  importAccountId: string;
} {
  const creatingFromFile =
    input.hasCreateFromFileDraft &&
    !input.accountEdited &&
    !input.preferExistingAccount;
  const accountMatchFromFile =
    !input.accountEdited &&
    !input.preferExistingAccount &&
    bankImportAccountMatchIsFromFile(input.matchSource);
  const importAccountIdRaw = creatingFromFile
    ? ""
    : input.accountEdited || input.preferExistingAccount
      ? input.accountDraft
      : input.autoImportAccountId;
  const trimmed = importAccountIdRaw.trim();
  const importAccountId = input.optionIds.some((id) => id === trimmed)
    ? trimmed
    : "";
  return { creatingFromFile, accountMatchFromFile, importAccountId };
}

/**
 * Fingerprint for pre-save duplicate impact.
 * Category edits do not change it — only row identity, save filters,
 * the selected account, and an explicit retry.
 */
export function buildBankCsvImpactInputKey(input: {
  rowIds: readonly string[];
  includeExpenses: boolean;
  includeIncome: boolean;
  excludeAccountTransfers: boolean;
  importAccountId: string;
  impactRetryToken: number;
  mergeMode?: "add" | "replace";
}): string {
  return [
    input.rowIds.join(","),
    input.includeExpenses ? "1" : "0",
    input.includeIncome ? "1" : "0",
    input.excludeAccountTransfers ? "1" : "0",
    input.importAccountId.trim(),
    String(input.impactRetryToken),
    input.mergeMode ?? "add",
  ].join("|");
}

/** Canonical labels first, then household custom, duplicates dropped. */
export function mergeCategoryOptionLabels(
  canonical: readonly string[],
  custom: readonly string[],
): string[] {
  return [...new Set([...canonical, ...custom])];
}
