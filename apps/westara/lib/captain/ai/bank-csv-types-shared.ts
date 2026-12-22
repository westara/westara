/** Bank CSV import types, constants, sample data, and hash helpers. */

import type { IntelligenceChartPoint } from "@/lib/captain/ai/ai-intelligence-shared";
import type { BankCsvFormat } from "@/lib/captain/ai/bank-csv-parsers";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import type { ListedTransferAccount } from "@/lib/captain/budget/budget-internal-transfer-shared";
import {
  type BudgetSplitRole,
  budgetTransactionIsSplitLeg,
} from "@/lib/captain/budget/budget-split-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";

export const BANK_CSV_IMPORT_HASH_PREFIX = "bankcsv:";

/**
 * Ceiling for `budget_transactions.import_hash`.
 * Legacy file ids are `bankcsv:` + date + signed amount + 100 characters of booking text.
 * A long CAMT purpose and a five-digit amount already exceed 128.
 * Ref keys add the account id, a bank reference, and the signed amount. AIS content ids use `bankais:content:`.
 */
export const BUDGET_TRANSACTION_IMPORT_HASH_MAX = 256;

/** ISO 20022 / SWIFT placeholders. Never an identity. */
const BANK_CSV_REF_PLACEHOLDERS = new Set(["NOTPROVIDED", "NONREF"]);

/** Matches analyze/zod `ref` max. */
const BANK_CSV_IMPORT_REF_MAX = 128;

export type BankCsvRefSource = "servicer" | "e2e" | "ntry";

export type BankCsvImportKeyInput = {
  date: string;
  amount: number;
  description: string;
  flow: "expense" | "income";
  /** AcctSvcrRef, or a scoped NtryRef / EndToEndId / TxId. */
  ref?: string | null;
  /** `e2e` and `ntry` keys include the booking date. All ref keys include the signed amount. */
  refSource?: BankCsvRefSource | null;
  /**
   * 1-based count of this legacy line among identical no-ref lines in the file.
   * Occurrence 1 keeps the legacy hash so old rows still match.
   */
  occurrence?: number | null;
  /**
   * Account that will own the row. Folded into ref keys so the user-wide
   * unique index can store the same ref on two accounts. A later IBAN routing
   * card passes the chosen account here. No account → legacy key only.
   */
  accountKeyScope?: string | null;
};

export type BankCsvImportKeyCandidates = {
  /** Hash written on insert. */
  primary: string;
  /** Old `bankcsv:date|amount|text` row this ref line may claim once. */
  legacyClaim: string | null;
};

/**
 * Hard cap for a single import pass (review table + analyze body + save).
 * Grok still only sees unmatched leftovers, capped at the first ~180 leftover
 * lines; unique local/rule matches never go to the model.
 */
export const BANK_CSV_MAX_IMPORT_ROWS = 1000;

/** Review table page size — keeps the dense table calm on mobile. */
export const BANK_CSV_REVIEW_PAGE_SIZE = 50;

/** Date + signed amount + normalized payee — AIS and CSV share this key. */
export function budgetActualsContentKey(tx: {
  date: string;
  amount: number;
  description: string;
  flow: "expense" | "income";
}): string {
  let normDate = (tx.date || "").trim();
  const iso = parseGermanDateInput(normDate);
  if (iso) normDate = iso;
  const signedAmount = tx.flow === "income" ? tx.amount : -tx.amount;
  const normDesc = (tx.description || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 100);
  return `${normDate}|${signedAmount}|${normDesc}`;
}

export function bankCsvLegacyContentHash(tx: {
  date: string;
  amount: number;
  description: string;
  flow: "expense" | "income";
}): string {
  return `${BANK_CSV_IMPORT_HASH_PREFIX}${budgetActualsContentKey(tx)}`;
}

/** Trim a bank reference. `NOTPROVIDED`, `NONREF`, and blanks are not refs. */
export function normalizeBankCsvImportRef(
  raw: string | null | undefined,
): string | null {
  const ref = (raw ?? "").replace(/\s+/g, "").trim();
  if (!ref) return null;
  if (BANK_CSV_REF_PLACEHOLDERS.has(ref.toUpperCase())) return null;
  return ref;
}

function bankCsvSignedAmountToken(tx: {
  amount: number;
  flow: "expense" | "income";
}): string {
  return String(tx.flow === "income" ? tx.amount : -tx.amount);
}

function bankCsvRefKeyBody(
  tx: BankCsvImportKeyInput,
  ref: string,
  date: string,
): string {
  const clipped = ref.slice(0, BANK_CSV_IMPORT_REF_MAX);
  const signed = bankCsvSignedAmountToken(tx);
  if (tx.refSource === "e2e") return `ref:e2e:${date}:${clipped}:${signed}`;
  if (tx.refSource === "ntry") return `ref:ntry:${date}:${clipped}:${signed}`;
  // CAMT AcctSvcrRef names its kind. CSV/Grok refs stay plain `ref:` so a
  // hash that does not say CAMT vs CSV is not treated as a servicer slot.
  if (tx.refSource === "servicer") return `ref:servicer:${clipped}:${signed}`;
  return `ref:${clipped}:${signed}`;
}

function fitBankCsvImportHash(hash: string): string {
  if (hash.length <= BUDGET_TRANSACTION_IMPORT_HASH_MAX) return hash;
  return hash.slice(0, BUDGET_TRANSACTION_IMPORT_HASH_MAX);
}

/**
 * Legacy content hash (`bankcsv:date|amount|text`), not a ref key and not
 * an occurrence suffix. Claim updates only this shape.
 */
export function isBankCsvLegacyContentHash(
  importHash: string | null | undefined,
): boolean {
  if (!importHash?.startsWith(BANK_CSV_IMPORT_HASH_PREFIX)) return false;
  const body = importHash.slice(BANK_CSV_IMPORT_HASH_PREFIX.length);
  const parts = body.split("|");
  if (parts.length < 3) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(parts[0] ?? "")) return false;
  if (!/^-?\d+(?:\.\d+)?$/.test(parts[1] ?? "")) return false;
  const desc = parts.slice(2).join("|");
  if (!desc || /#\d+$/.test(desc)) return false;
  return true;
}

/** Candidate keys for one file line. `accountKeyScope` is the account seam. */
export function bankCsvImportKeyCandidates(
  tx: BankCsvImportKeyInput,
): BankCsvImportKeyCandidates {
  const legacy = bankCsvLegacyContentHash(tx);
  const ref = normalizeBankCsvImportRef(tx.ref);
  const account = tx.accountKeyScope?.trim() ?? "";
  if (ref) {
    const date = legacy.slice(BANK_CSV_IMPORT_HASH_PREFIX.length).split("|")[0];
    const body = bankCsvRefKeyBody(tx, ref, date ?? "");
    // Ref must distinguish in-file lines even before an account is chosen.
    // Persist always passes accountKeyScope; the unscoped key is preview-only.
    const primary = account
      ? `${BANK_CSV_IMPORT_HASH_PREFIX}${account}:${body}`
      : `${BANK_CSV_IMPORT_HASH_PREFIX}${body}`;
    return {
      primary: fitBankCsvImportHash(primary),
      legacyClaim: account ? legacy : null,
    };
  }
  const occurrence = tx.occurrence ?? 1;
  if (Number.isInteger(occurrence) && occurrence >= 2) {
    return {
      primary: fitBankCsvImportHash(`${legacy}#${occurrence}`),
      legacyClaim: null,
    };
  }
  return { primary: legacy, legacyClaim: null };
}

export function generateImportHash(tx: BankCsvImportKeyInput): string {
  return bankCsvImportKeyCandidates(tx).primary;
}

/** Bank ref stored in a v2 file-import hash, or null for legacy content keys. */
export function parseBankCsvImportRefFromHash(
  importHash: string | null | undefined,
): string | null {
  if (!importHash?.startsWith(BANK_CSV_IMPORT_HASH_PREFIX)) return null;
  const body = importHash.slice(BANK_CSV_IMPORT_HASH_PREFIX.length);
  const ev = body.match(
    /(?:^|:)ref:e2e:\d{4}-\d{2}-\d{2}:(.+):-?\d+(?:\.\d+)?$/,
  )?.[1];
  if (ev) return ev;
  const nv = body.match(
    /(?:^|:)ref:ntry:\d{4}-\d{2}-\d{2}:(.+):-?\d+(?:\.\d+)?$/,
  )?.[1];
  if (nv) return nv;
  const servicer = body.match(/(?:^|:)ref:servicer:(.+):-?\d+(?:\.\d+)?$/)?.[1];
  if (servicer) return servicer;
  const sv = body.match(/(?:^|:)ref:(.+):-?\d+(?:\.\d+)?$/)?.[1];
  if (!sv || sv === "e2e" || sv === "ntry" || sv === "servicer") return null;
  return sv;
}

const BANK_CSV_SERVICER_REF_RE = /^(bankcsv:(?:[^:]+:)?)ref:servicer:(.+)$/;

/**
 * Older stored forms of the same booking key. A CAMT servicer line hashes as
 * `ref:servicer:<ref>:<amount>`; rows saved before that change hold the plain
 * `ref:<ref>:<amount>`. Every exact-hash lookup must try both so a re-upload
 * still matches its stored row (no migration). Empty for every other hash.
 */
export function bankCsvImportHashAliases(
  importHash: string | null | undefined,
): string[] {
  const hash = importHash?.trim() ?? "";
  const match = hash.match(BANK_CSV_SERVICER_REF_RE);
  if (!match) return [];
  return [`${match[1]}ref:${match[2]}`];
}

/** The hash plus its older stored forms. */
export function bankCsvImportHashLookupKeys(
  importHash: string | null | undefined,
): string[] {
  const hash = importHash?.trim() ?? "";
  if (!hash) return [];
  return [hash, ...bankCsvImportHashAliases(hash)];
}

const BANK_CSV_PLAIN_REF_RE = /^(bankcsv:(?:[^:|]+:)?)ref:(.+)$/;

/**
 * Both directions, for refusal and existence checks only (never dedupe):
 * a servicer key also tries its plain `ref:` form, and a plain `ref:` key
 * also tries `ref:servicer:`. A plain hash cannot prove CAMT origin, so
 * matching stays one-way; refusing a twin must not.
 */
export function bankCsvImportHashRefusalKeys(
  importHash: string | null | undefined,
): string[] {
  const keys = bankCsvImportHashLookupKeys(importHash);
  const hash = keys[0];
  if (!hash || keys.length > 1) return keys;
  const match = hash.match(BANK_CSV_PLAIN_REF_RE);
  const rest = match?.[2] ?? "";
  if (!match || /^(?:servicer|e2e|ntry):/.test(rest)) return keys;
  if (isBankCsvLegacyContentHash(hash)) return keys;
  return [hash, fitBankCsvImportHash(`${match[1]}ref:servicer:${rest}`)];
}

/** Stored hash that matches `importHash` (new form first), or null. */
export function findStoredBankCsvImportHash(
  importHash: string | null | undefined,
  stored: { has(hash: string): boolean },
): string | null {
  for (const key of bankCsvImportHashLookupKeys(importHash)) {
    if (stored.has(key)) return key;
  }
  return null;
}

export type CamtRefKind = "servicer" | "ntry" | "e2e";

/** CAMT ref-kind slot, or "other" when the hash does not prove CAMT origin. */
export type ImportHashSlotOrigin =
  | { bucket: "camt"; kind: CamtRefKind }
  | { bucket: "other" };

/**
 * Slot tally only. Callers that do not know the statement omit this.
 * Hash matching, aliases, and refusal keys ignore it.
 */
export type ImportHashSlotOriginContext = {
  /** `account_statements.source` of the stored row. */
  statementSource?: string | null;
};

/**
 * Plain `ref:<ref>:<amount>` — not a legacy content hash, not bankais,
 * and not an e2e / ntry / servicer-named key.
 */
function isPlainBankCsvRefHash(hash: string): boolean {
  if (!hash.startsWith(BANK_CSV_IMPORT_HASH_PREFIX)) return false;
  if (isBankCsvLegacyContentHash(hash)) return false;
  const body = hash.slice(BANK_CSV_IMPORT_HASH_PREFIX.length);
  if (/(?:^|:)ref:(?:servicer|e2e|ntry):/.test(body)) return false;
  return /(?:^|:)ref:.+:-?\d+(?:\.\d+)?$/.test(body);
}

/**
 * e2e and ntry name themselves (`ref:e2e:` / `ref:ntry:` since #345).
 * Servicer is `ref:servicer:` (since #360). A plain `ref:` hash does not
 * say CAMT vs CSV by itself, so it stays "other" unless the stored row's
 * statement source is `camt`. That upgrade is for the soft-slot tally only.
 * Most pre-#360 CAMT plain refs are AcctSvcrRef; a pre-#345 EndToEndId or
 * NtryRef stored as plain `ref:` on a CAMT statement gets the same upgrade.
 */
export function classifyImportHashSlotOrigin(
  importHash: string | null | undefined,
  context?: ImportHashSlotOriginContext,
): ImportHashSlotOrigin {
  const hash = importHash?.trim() ?? "";
  if (!hash.startsWith(BANK_CSV_IMPORT_HASH_PREFIX)) {
    return { bucket: "other" };
  }
  const body = hash.slice(BANK_CSV_IMPORT_HASH_PREFIX.length);
  if (/(?:^|:)ref:e2e:\d{4}-\d{2}-\d{2}:/.test(body)) {
    return { bucket: "camt", kind: "e2e" };
  }
  if (/(?:^|:)ref:ntry:\d{4}-\d{2}-\d{2}:/.test(body)) {
    return { bucket: "camt", kind: "ntry" };
  }
  if (/(?:^|:)ref:servicer:/.test(body)) {
    return { bucket: "camt", kind: "servicer" };
  }
  if (context?.statementSource === "camt" && isPlainBankCsvRefHash(hash)) {
    return { bucket: "camt", kind: "servicer" };
  }
  return { bucket: "other" };
}

/**
 * Account merge lands the write on the surviving account. Ref keys embed the
 * account id, so rewrite that scope. Legacy content hashes have no account.
 */
export function rewriteBankCsvRefKeyAccount(
  importHash: string,
  fromAccount: string,
  toAccount: string,
): string {
  const from = fromAccount.trim();
  const to = toAccount.trim();
  if (!from || !to || from === to) return importHash;
  const marker = `${BANK_CSV_IMPORT_HASH_PREFIX}${from}:`;
  if (!importHash.startsWith(marker)) return importHash;
  const rewritten = `${BANK_CSV_IMPORT_HASH_PREFIX}${to}:${importHash.slice(marker.length)}`;
  return rewritten.length <= BUDGET_TRANSACTION_IMPORT_HASH_MAX
    ? rewritten
    : rewritten.slice(0, BUDGET_TRANSACTION_IMPORT_HASH_MAX);
}

/**
 * Number identical no-ref lines in file order, before any review filter.
 * Lines with a bank ref are not occurrence-keyed.
 */
export function assignBankCsvFileOccurrences<
  T extends {
    date: string;
    amount: number;
    description: string;
    hashDescription?: string;
    flow: "expense" | "income";
    ref?: string | null;
    occurrence?: number;
  },
>(rows: readonly T[]): T[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    if (normalizeBankCsvImportRef(row.ref)) {
      if (row.occurrence == null) return row;
      const next = { ...row };
      delete next.occurrence;
      return next;
    }
    const key = bankCsvLegacyContentHash({
      date: row.date,
      amount: row.amount,
      description: row.hashDescription || row.description,
      flow: row.flow,
    });
    const occurrence = (seen.get(key) ?? 0) + 1;
    seen.set(key, occurrence);
    return { ...row, occurrence };
  });
}

export type BankCsvStoredLineMatch =
  | "new"
  | "in_file"
  | "stored"
  | "legacy_claim";

/**
 * One file line against hashes already stored or already taken in this import.
 * Mutates `seenPrimary` and `claimedLegacy`. Legacy claim is per account:
 * pass only that account's legacy hashes in `legacyOnAccount`.
 */
export function matchBankCsvStoredLine(input: {
  keys: BankCsvImportKeyCandidates;
  storedHashes: ReadonlySet<string>;
  legacyOnAccount: ReadonlySet<string>;
  seenPrimary: Set<string>;
  claimedLegacy: Set<string>;
}): BankCsvStoredLineMatch {
  const { keys } = input;
  if (input.seenPrimary.has(keys.primary)) return "in_file";
  if (findStoredBankCsvImportHash(keys.primary, input.storedHashes)) {
    input.seenPrimary.add(keys.primary);
    return "stored";
  }
  const legacy = keys.legacyClaim;
  if (
    legacy &&
    input.legacyOnAccount.has(legacy) &&
    !input.claimedLegacy.has(legacy)
  ) {
    input.claimedLegacy.add(legacy);
    input.seenPrimary.add(keys.primary);
    return "legacy_claim";
  }
  input.seenPrimary.add(keys.primary);
  return "new";
}

/** Bank import line-items written by the importer (safe to replace on re-import). */
export function isBankCsvImportHash(
  importHash: string | null | undefined,
): boolean {
  return (
    typeof importHash === "string" &&
    importHash.startsWith(BANK_CSV_IMPORT_HASH_PREFIX)
  );
}

export type BankCsvReplaceExistingRow = {
  id: string;
  importHash: string | null;
  splitRole?: BudgetSplitRole | null;
  splitParentId?: string | null;
};

/**
 * File-import lines not in this save. Manual and Open Banking rows stay.
 * Empty keep set is fail-closed — never wipe a month.
 */
export function bankCsvReplaceOrphanIds(
  existing: readonly BankCsvReplaceExistingRow[],
  keepImportHashes: ReadonlySet<string>,
): string[] {
  if (keepImportHashes.size === 0) return [];
  const ids: string[] = [];
  for (const row of existing) {
    if (budgetTransactionIsSplitLeg(row)) continue;
    if (!isBankCsvImportHash(row.importHash) || !row.importHash) continue;
    if (keepImportHashes.has(row.importHash)) continue;
    ids.push(row.id);
  }
  return ids;
}

export type BankCsvReplaceCandidate = BankCsvReplaceExistingRow & {
  date: string;
  category: string;
  flow: string;
  accountId?: string | null;
};

export type BankCsvReplaceRollupKey = {
  date: string;
  category: string;
  flow: "income" | "expense";
};

type BankCsvReplaceScopeRow = {
  date: string;
  accountId?: string | null;
};

function bankCsvReplaceRowInScope(
  row: BankCsvReplaceScopeRow,
  monthKeys: ReadonlySet<string>,
  accountIds?: ReadonlySet<string>,
): boolean {
  if (!monthKeys.has(String(row.date).slice(0, 7))) return false;
  if (!accountIds || accountIds.size === 0) return true;
  const accountId = row.accountId?.trim() || "";
  return accountId.length > 0 && accountIds.has(accountId);
}

/** Replace keep set: every line key plus its older stored forms. */
export function bankCsvReplaceKeepHashes(
  primaries: Iterable<string | null | undefined>,
  extra: Iterable<string> = [],
): Set<string> {
  const keep = new Set<string>();
  for (const primary of primaries) {
    for (const key of bankCsvImportHashLookupKeys(primary)) keep.add(key);
  }
  for (const hash of extra) keep.add(hash);
  return keep;
}

/**
 * Hashes of stored rows this Replace save deletes: file-import rows (not
 * split legs) on the import accounts, in the file months, not kept. Preview
 * and persist leave these out of the soft-slot tally, so no line skips
 * against a row the same save removes. Empty keep → empty (fail-closed).
 */
export function bankCsvReplaceDeleteHashes(input: {
  existing: readonly (BankCsvReplaceScopeRow & {
    importHash?: string | null;
    splitRole?: string | null;
  })[];
  keepImportHashes: ReadonlySet<string>;
  monthKeys: ReadonlySet<string>;
  accountIds?: ReadonlySet<string>;
}): Set<string> {
  const doomed = new Set<string>();
  if (input.keepImportHashes.size === 0) return doomed;
  for (const row of input.existing) {
    if (row.splitRole === "leg") continue;
    const hash = row.importHash ?? null;
    if (!hash || !isBankCsvImportHash(hash)) continue;
    if (input.keepImportHashes.has(hash)) continue;
    if (!bankCsvReplaceRowInScope(row, input.monthKeys, input.accountIds)) {
      continue;
    }
    doomed.add(hash);
  }
  return doomed;
}

/**
 * Month-scoped replace plan. AIS / manuals never appear. Empty keep → no-op.
 */
export function collectBankCsvReplacePlan(
  existing: readonly BankCsvReplaceCandidate[],
  keepImportHashes: ReadonlySet<string>,
  monthKeys: ReadonlySet<string>,
  accountIds?: ReadonlySet<string>,
): { orphanIds: string[]; rollupKeys: BankCsvReplaceRollupKey[] } {
  const inMonths = existing.filter((row) =>
    bankCsvReplaceRowInScope(row, monthKeys, accountIds),
  );
  const orphanIds = bankCsvReplaceOrphanIds(inMonths, keepImportHashes);
  if (orphanIds.length === 0) return { orphanIds, rollupKeys: [] };
  const orphanIdSet = new Set(orphanIds);
  const rollupKeys: BankCsvReplaceRollupKey[] = [];
  const seen = new Set<string>();
  const pushRollup = (row: BankCsvReplaceCandidate) => {
    const flow = row.flow === "income" ? "income" : "expense";
    const key = `${String(row.date)}|${row.category}|${flow}`;
    if (seen.has(key)) return;
    seen.add(key);
    rollupKeys.push({
      date: String(row.date),
      category: row.category,
      flow,
    });
  };
  for (const row of inMonths) {
    if (orphanIdSet.has(row.id)) {
      pushRollup(row);
      continue;
    }
    if (row.splitParentId && orphanIdSet.has(row.splitParentId)) {
      pushRollup(row);
    }
  }
  return { orphanIds, rollupKeys };
}

export type BankCsvAnomalyFlag =
  | "duplicate"
  | "unusual_amount"
  | "missing_date";

export type BankCsvTransactionRow = {
  id: string;
  date: string;
  description: string;
  /** Legacy content-hash key — persist prefers this over description. */
  hashDescription?: string;
  /** Bank reference when the file has one. Not a CSV payment-reference column. */
  ref?: string;
  refSource?: BankCsvRefSource;
  /** Set for no-ref lines. See `assignBankCsvFileOccurrences`. */
  occurrence?: number;
  amount: number;
  currency: string;
  flow: "expense" | "income";
  category: string;
  suggestedCategory?: string;
  suggestionDelta?: number;
  flags: BankCsvAnomalyFlag[];
  applied?: boolean;
  /** Set when the row already belongs to a household account. */
  accountId?: string;
  /**
   * Full booking text as parsed (holder + Verwendungszweck) when the clamp
   * cut `description` to its headline. Only the card slip window match text
   * (C-1), preview and persist alike. Never sent to Grok, never stored.
   */
  slotMatchText?: string;
};

/** Max length of `slotMatchText` (client slice and route schema). */
export const BANK_CSV_SLOT_MATCH_TEXT_MAX = 500;

export type BankCsvAdviceAction = {
  title: string;
  detail: string;
  priority: "high" | "medium" | "low";
  monthlyImpactEur?: number;
};

export type BankCsvAnalyzeResult = {
  headline: string;
  summaryMarkdown: string;
  format: BankCsvFormat;
  totalSpentEur: number;
  totalIncomeEur: number;
  savingsRatePct: number;
  topCategories: { category: string; amount: number; sharePct: number }[];
  rows: BankCsvTransactionRow[];
  categoryChart: IntelligenceChartPoint[];
  trendChart: IntelligenceChartPoint[];
  waterfallChart: IntelligenceChartPoint[];
  advice: BankCsvAdviceAction[];
  duplicateCount: number;
  anomalyCount: number;
  modelId: string;
  source: "grok" | "local";
};

/** Why Grok did not categorize — caller still has local heuristics. */
export type BankStatementCategorizeSkipReason =
  | "plan"
  | "quota"
  | "not_configured"
  | "failed";

export type BankStatementCategorizeOutcome = {
  result: BankCsvAnalyzeResult;
  skipReason?: BankStatementCategorizeSkipReason;
};

export function bankStatementCategorizeSkipReasonFromError(
  err: unknown,
): BankStatementCategorizeSkipReason {
  if (err && typeof err === "object" && "code" in err) {
    const code = (err as { code: unknown }).code;
    if (code === "FEATURE_LOCKED") return "plan";
    if (code === "QUOTA_EXCEEDED" || code === "AI_MONTHLY_LIMIT_REACHED")
      return "quota";
  }
  if (err instanceof Error && /daily ai limit/i.test(err.message)) {
    return "quota";
  }
  return "failed";
}

export type BankCsvAnalyzeRequest = {
  year: number;
  month: number;
  format: BankCsvFormat;
  transactions: {
    id: string;
    date: string;
    description: string;
    hashDescription?: string;
    ref?: string;
    refSource?: BankCsvRefSource;
    occurrence?: number;
    amount: number;
    currency: string;
    flow: "expense" | "income";
  }[];
  customCategories?: string[];
  deeperAnalysis?: boolean;
  /** Listed Konten for own-account transfer matching (server-filled). */
  listedAccounts?: readonly ListedTransferAccount[];
  /** Skip matching this host's own name on its tape. */
  hostAccountId?: string | null;
  /**
   * Pinned shops with a category an operator set. Empty categories are absent.
   * A Regel still overwrites the result. Server-filled.
   */
  merchantCategoryLocks?: readonly {
    label: string;
    category: string;
  }[];
  /**
   * CSV upload: auto-matched import account. Only chooses the xAI key
   * (own key only for the uploader's own mine/unassigned account); never
   * sent to the model.
   */
  importAccountId?: string | null;
};

export const BANK_CSV_FORMAT_GUIDE: {
  format: BankCsvFormat;
  hint: string;
}[] = [
  {
    format: "revolut",
    hint: "Export → Statements → CSV (Completed Date, Description, Amount)",
  },
  {
    format: "n26",
    hint: "Settings → Export → CSV (Date, Payee, Amount EUR)",
  },
  {
    format: "wise",
    hint: "Activity → Export CSV (Date, Description, Amount, Direction)",
  },
  {
    format: "commerzbank",
    hint: "Kontoauszug → CSV (;) with Buchungstag, Buchungstext, Betrag — or preferred CAMT.052/053 (ZIP/XML) when available",
  },
  {
    format: "sparkasse",
    hint: "Umsätze exportieren — CSV (Datum, Verwendungszweck, Betrag ;) · CAMT.052/053 (ZIP/XML) strongly advised for full structured data",
  },
  {
    format: "volksbank",
    hint: "VR/Volksbank Umsätze — CSV (Buchungstag, Name Zahlungsbeteiligter, Betrag ;) · CAMT.052/053 (ZIP/XML) primary/recommended in most VR online banking",
  },
  {
    format: "camt052",
    hint: "Recommended for German banks — CAMT.052 (intraday) or CAMT.053 (full statement); upload .xml or .zip for ISO 20022 counterpart + remittance and clean dates",
  },
  {
    format: "generic",
    hint: "Any bank export with date, description/merchant, amount columns",
  },
];

export const SAMPLE_BANK_CSV = `date,description,amount,currency
2026-03-01,REWE Markt,-84.32,EUR
2026-03-02,Deutsche Bahn,-49.90,EUR
2026-03-03,Spotify,-9.99,EUR
2026-03-05,Starbucks Coffee,-4.80,EUR
2026-03-06,Salary ACME GmbH,4200.00,EUR
2026-03-08,EDEKA,-62.10,EUR
2026-03-10,Shell Tankstelle,-72.00,EUR
2026-03-12,Netflix,-13.99,EUR
2026-03-15,Apotheke,-28.50,EUR
2026-03-18,REWE Markt,-84.32,EUR
`;

export function downloadSampleBankCsv(): void {
  const blob = new Blob([SAMPLE_BANK_CSV], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "captain-sample-bank-export.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

export type BankTransactionPeriod = {
  year: number;
  month: number;
};

export type BankCsvExpensePeriodGroup = BankTransactionPeriod & {
  category: string;
  actual: number;
};

export const BANK_CSV_ACCOUNT_TRANSFER_CATEGORY =
  BUDGET_ACCOUNT_TRANSFER_CATEGORY;

export type BankCsvSaveMergeMode = "replace" | "add";

export type BankCsvSavePlanGroup = BankCsvExpensePeriodGroup & {
  flow: "expense" | "income";
};

export type BankCsvSavePlan = {
  groups: BankCsvSavePlanGroup[];
  skippedExpenseCount: number;
  skippedIncomeCount: number;
  excludedTransferCount: number;
};

export type BankCsvSaveOptions = {
  mergeMode: BankCsvSaveMergeMode;
  includeExpenses: boolean;
  includeIncome: boolean;
  excludeAccountTransfers: boolean;
};

/**
 * Existing hashes this batch already took via a stored primary, a legacy
 * claim, or an in-file repeat of a stored primary. Those rows are not also
 * soft-identity slots. Preview and persist both resolve these for the whole
 * file before any line takes a soft slot.
 */
export function collectBankCsvClaimedExistingHashes(input: {
  lines: readonly {
    primary: string | null | undefined;
    legacyClaim?: string | null;
    accountId?: string | null;
  }[];
  storedHashes: ReadonlySet<string>;
  storedAccountIdByHash: ReadonlyMap<string, string | null>;
}): Set<string> {
  const claimed = new Set<string>();
  const seen = new Set<string>();
  const legacyOnce = new Set<string>();
  for (const line of input.lines) {
    const primary = line.primary?.trim() ?? "";
    if (!primary) continue;
    // A servicer line also claims its stored old plain-`ref:` form.
    const stored = findStoredBankCsvImportHash(primary, input.storedHashes);
    if (seen.has(primary)) {
      if (stored) claimed.add(stored);
      continue;
    }
    seen.add(primary);
    if (stored) claimed.add(stored);
    const legacy = line.legacyClaim?.trim() ?? "";
    if (!legacy || legacyOnce.has(legacy)) continue;
    if (!isBankCsvLegacyContentHash(legacy)) continue;
    if (!input.storedHashes.has(legacy)) continue;
    const accountId = line.accountId?.trim() || null;
    const storedAccount = input.storedAccountIdByHash.get(legacy) ?? null;
    if (!accountId || storedAccount !== accountId) continue;
    legacyOnce.add(legacy);
    claimed.add(legacy);
  }
  return claimed;
}
