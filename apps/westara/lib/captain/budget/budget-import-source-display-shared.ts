/**
 * Calm Actuals Account column display — assigned account + optional run name.
 * Pure / client-safe.
 */

import { BANK_AIS_IMPORT_HASH_PREFIX } from "@/lib/captain/bank-ais/bank-ais-shared";
import { isBudgetImportRunStamp } from "@/lib/captain/budget/budget-import-label-shared";

/** Same contract as `BANK_CSV_IMPORT_HASH_PREFIX` — keep this file parser-free. */
const BANK_CSV_IMPORT_HASH_PREFIX = "bankcsv:";

/** Cleared drop of a manual twin — rollup ignores cleared rows that have a hash. */
export const RECONCILE_DROP_IMPORT_HASH_PREFIX = "reconcile:drop:";

export function isReconcileDropImportHash(
  hash: string | null | undefined,
): boolean {
  return Boolean(hash?.startsWith(RECONCILE_DROP_IMPORT_HASH_PREFIX));
}

const RECONCILE_DROP_PAIR_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReconcileDropImportMeta = {
  pairId: string;
  previousCategory: string | null;
  previousFlow: "income" | "expense" | null;
};

/** Mint a drop hash. Optional previous keep category so undo can invert Autopilot. */
export function buildReconcileDropImportHash(
  pairId: string,
  previous?: { category: string; flow: "income" | "expense" } | null,
): string {
  const base = `${RECONCILE_DROP_IMPORT_HASH_PREFIX}${pairId}`;
  const category = previous?.category.trim() ?? "";
  if (!previous || !category) return base;
  return `${base}:${encodeURIComponent(category)}:${previous.flow}`;
}

export function parseReconcileDropImportHash(
  hash: string | null | undefined,
): ReconcileDropImportMeta | null {
  if (!isReconcileDropImportHash(hash) || !hash) return null;
  const rest = hash.slice(RECONCILE_DROP_IMPORT_HASH_PREFIX.length);
  const pairId = rest.slice(0, 36);
  if (!RECONCILE_DROP_PAIR_ID.test(pairId)) return null;
  const suffix = rest.slice(36);
  if (!suffix) {
    return { pairId, previousCategory: null, previousFlow: null };
  }
  if (!suffix.startsWith(":")) return null;
  const lastColon = suffix.lastIndexOf(":");
  if (lastColon <= 0) return null;
  const flow = suffix.slice(lastColon + 1);
  if (flow !== "income" && flow !== "expense") return null;
  const category = decodeURIComponent(suffix.slice(1, lastColon)).trim();
  if (!category) {
    return { pairId, previousCategory: null, previousFlow: null };
  }
  return { pairId, previousCategory: category, previousFlow: flow };
}

export type BudgetImportSourceKind = "bank" | "csv" | "import";

export type BudgetImportSourceInput = {
  accountId?: string | null;
  importNote?: string | null;
  importHash?: string | null;
  /**
   * Map accountId → display name (from accounts picker / settings).
   * Missing ids simply omit the account line (never show raw UUID).
   */
  accountNameById?: ReadonlyMap<string, string> | null;
  /**
   * Map accountId → owner name. A bank CSV often stores the holder name as
   * the note; when it is the owner it only repeats who the account is for,
   * so it stays in the tooltip and leaves the visible line.
   */
  accountOwnerById?: ReadonlyMap<string, string> | null;
};

export type BudgetImportSourceDisplay = {
  /** Open Banking / CSV / other import — null when the line is manual. */
  kind: BudgetImportSourceKind | null;
  /** Account name when linked and resolvable. */
  accountName: string | null;
  /**
   * Visible run label — custom / CAMT name only.
   * Auto date-time stamps stay in `title`, not here.
   */
  importNote: string | null;
  /** True when neither channel nor account nor visible note. */
  empty: boolean;
  /**
   * Full tooltip / title — kind, account, and original note (incl. stamp).
   */
  title: string | null;
  /**
   * One calm mobile meta line: "Bank · Giro" or single part.
   */
  mobileLine: string | null;
  /** Desktop, line 1: the product ("Kreditkartenkonto") or the whole name. */
  primary: string | null;
  /** Desktop, line 2: holder initials, last four, own run label. */
  secondary: string | null;
};

export function resolveBudgetImportSourceKind(
  importHash: string | null | undefined,
): BudgetImportSourceKind | null {
  const hash = importHash?.trim() ?? "";
  if (!hash) return null;
  if (isReconcileDropImportHash(hash)) return null;
  if (hash.startsWith(BANK_AIS_IMPORT_HASH_PREFIX)) return "bank";
  if (hash.startsWith(BANK_CSV_IMPORT_HASH_PREFIX)) return "csv";
  return "import";
}

/** Inbox glyph / wash — drop hashes are not an import channel. */
export function budgetTransactionShowsImportProvenance(
  importHash: string | null | undefined,
): boolean {
  return resolveBudgetImportSourceKind(importHash) != null;
}

export function countBudgetImportProvenance(
  rows: readonly { importHash?: string | null }[],
): { bank: number; csv: number; other: number } {
  let bank = 0;
  let csv = 0;
  let other = 0;
  for (const row of rows) {
    const kind = resolveBudgetImportSourceKind(row.importHash);
    if (kind === "bank") bank += 1;
    else if (kind === "csv") csv += 1;
    else if (kind === "import") other += 1;
  }
  return { bank, csv, other };
}

function trimOrNull(raw: string | null | undefined): string | null {
  const t = raw?.trim() ?? "";
  return t.length > 0 ? t : null;
}

export function resolveBudgetImportAccountName(
  accountId: string | null | undefined,
  accountNameById?: ReadonlyMap<string, string> | null,
): string | null {
  const id = accountId?.trim() ?? "";
  if (!id || !accountNameById) return null;
  const name = accountNameById.get(id);
  return trimOrNull(name ?? null);
}

function nameWords(value: string): string[] {
  return value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * An import without a typed label is stored under the account's own name.
 * A note whose words are all in the account name says nothing new.
 */
export function importNoteRepeatsAccount(
  note: string | null,
  accountName: string | null,
): boolean {
  if (!note || !accountName) return false;
  const words = nameWords(note);
  const known = new Set(nameWords(accountName));
  return words.length > 0 && words.every((word) => known.has(word));
}

/**
 * "MM · Kreditkartenkonto · 1234" and "Kontokorrent · MB 0042" carry the
 * product, the holder and the last four in one line. Split them so the product
 * can be read first. Any other name stays whole.
 */
export function splitAccountNameLines(name: string): {
  primary: string;
  secondary: string | null;
} {
  const words = name.split(/\s*·\s*/).filter(Boolean);
  const tail = /^(?:(\p{Lu}{2})\s+)?(\d{4})$/u.exec(words.at(-1) ?? "");
  if (words.length < 2 || !tail) return { primary: name, secondary: null };
  const rest = words.slice(0, -1);
  const lead = /^\p{Lu}{2}$/u.test(rest[0] ?? "") ? rest[0] : undefined;
  const product = lead && rest.length > 1 ? rest.slice(1) : rest;
  const holder = tail[1] ?? (product === rest ? undefined : lead);
  return {
    primary: product.join(" · "),
    secondary: [holder, `•• ${tail[2]}`].filter(Boolean).join(" · "),
  };
}

/**
 * Build Account-column lines for Actuals desktop/mobile.
 * Account first (where), note second (which run). Never invent placeholders.
 */
export function buildBudgetImportSourceDisplay(
  input: BudgetImportSourceInput,
): BudgetImportSourceDisplay {
  const kind = resolveBudgetImportSourceKind(input.importHash);
  const accountName = resolveBudgetImportAccountName(
    input.accountId,
    input.accountNameById,
  );
  const rawNote = trimOrNull(input.importNote);
  const owner = resolveBudgetImportAccountName(
    input.accountId,
    input.accountOwnerById,
  );
  const noteIsOwner =
    rawNote != null &&
    owner != null &&
    rawNote.localeCompare(owner, undefined, { sensitivity: "base" }) === 0;
  const noteIsAccount = importNoteRepeatsAccount(rawNote, accountName);
  const importNote =
    rawNote &&
    !isBudgetImportRunStamp(rawNote) &&
    !noteIsOwner &&
    !noteIsAccount
      ? rawNote
      : null;
  const empty = kind == null && accountName == null && importNote == null;

  if (empty) {
    return {
      kind: null,
      accountName: null,
      importNote: null,
      empty: true,
      title: null,
      mobileLine: null,
      primary: null,
      secondary: null,
    };
  }

  const visibleParts = [accountName, importNote].filter(
    (part): part is string => Boolean(part),
  );
  const titleParts = [accountName, noteIsAccount ? null : rawNote].filter(
    (part): part is string => Boolean(part),
  );

  const nameLines = accountName ? splitAccountNameLines(accountName) : null;

  return {
    kind,
    accountName,
    importNote,
    empty: false,
    title: titleParts.length > 0 ? titleParts.join(" · ") : null,
    mobileLine: visibleParts.length > 0 ? visibleParts.join(" · ") : null,
    primary: nameLines?.primary ?? importNote,
    secondary: nameLines
      ? [nameLines.secondary, importNote].filter(Boolean).join(" · ") || null
      : null,
  };
}

/** Build id→owner map from accounts that carry an owner label. */
export function buildAccountOwnerByIdMap(
  accounts: readonly { id: string; ownerLabel?: string | null }[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const account of accounts) {
    const id = account.id?.trim();
    const owner = account.ownerLabel?.trim();
    if (id && owner) map.set(id, owner);
  }
  return map;
}

/** Build id→name map from a list of accounts (active or not — historical rows). */
export function buildAccountNameByIdMap(
  accounts: readonly { id: string; name: string }[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const account of accounts) {
    const id = account.id?.trim();
    const name = account.name?.trim();
    if (id && name) map.set(id, name);
  }
  return map;
}
