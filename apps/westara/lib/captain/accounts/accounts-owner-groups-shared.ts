import { normalizeInstitutionName } from "@/lib/captain/accounts/account-iban-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

/** Group the accounts list by Inhaber. Empty owner is not a person. */

export type AccountsOwnerGroup<
  T extends { ownerLabel?: string | null; totalValue?: number },
> = {
  /** First-seen spelling (case-insensitive bucket), or empty if unassigned. */
  key: string;
  /** Null when the row has no Inhaber. */
  label: string | null;
  rows: T[];
  totalValue: number;
};

export function accountOwnerGroupKey(
  ownerLabel: string | null | undefined,
): string {
  return ownerLabel?.trim() ?? "";
}

/**
 * Case-insensitive, order-free Inhaber bucket. Empty stays empty.
 * Token order only — do not subset-match ("Nina" ≠ "Nina Beispiel").
 * AIS self-inference uses likelySame; this list must not.
 */
export function accountOwnerMatchKey(
  ownerLabel: string | null | undefined,
  locale?: string,
): string {
  const key = accountOwnerGroupKey(ownerLabel);
  if (!key) return "";
  const folded = foldEuropeanLetters(key);
  const tokens = folded
    .replace(/[,.;]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1);
  if (tokens.length === 0) return folded;
  return [...tokens].sort((a, b) => a.localeCompare(b, locale)).join(" ");
}

export function accountOwnerLabelsMatch(
  a: string | null | undefined,
  b: string | null | undefined,
  locale?: string,
): boolean {
  return accountOwnerMatchKey(a, locale) === accountOwnerMatchKey(b, locale);
}

/** First-seen Inhaber spellings for a picker. Blanks and duplicates drop out. */
export function accountOwnerChipLabels(
  rows: readonly { ownerLabel?: string | null }[],
  locale?: string,
): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const row of rows) {
    const display = accountOwnerGroupKey(row.ownerLabel);
    if (!display) continue;
    const match = accountOwnerMatchKey(display, locale);
    if (!match || seen.has(match)) continue;
    seen.add(match);
    labels.push(display);
  }
  return labels;
}

/** Two or more named holders — blanks do not count. */
export function accountsHaveMultipleOwners(
  rows: readonly { ownerLabel?: string | null }[],
  options?: { locale?: string },
): boolean {
  const named = new Set<string>();
  for (const row of rows) {
    const key = accountOwnerMatchKey(row.ownerLabel, options?.locale);
    if (key) named.add(key);
  }
  return named.size >= 2;
}

export const ACCOUNT_OWNER_DROPPABLE_PREFIX = "acct-owner:";

export const ACCOUNT_OWNER_SURFACES = ["m", "d"] as const;

export type AccountOwnerSurface = (typeof ACCOUNT_OWNER_SURFACES)[number];

export function accountOwnerDroppableId(
  ownerKey: string,
  surface?: AccountOwnerSurface,
): string {
  return surface
    ? `${ACCOUNT_OWNER_DROPPABLE_PREFIX}${surface}:${ownerKey}`
    : `${ACCOUNT_OWNER_DROPPABLE_PREFIX}${ownerKey}`;
}

export function parseAccountOwnerDroppableId(
  id: string | null | undefined,
): string | null {
  if (!id?.startsWith(ACCOUNT_OWNER_DROPPABLE_PREFIX)) return null;
  const rest = id.slice(ACCOUNT_OWNER_DROPPABLE_PREFIX.length);
  if (rest.startsWith("m:") || rest.startsWith("d:")) return rest.slice(2);
  return rest;
}

const ACCOUNT_OWNER_DRAG_PREFIX = "acct-row:";

export function accountOwnerDragId(
  accountId: string,
  surface: AccountOwnerSurface,
): string {
  return `${ACCOUNT_OWNER_DRAG_PREFIX}${surface}:${accountId}`;
}

export function parseAccountOwnerDragId(
  id: string | null | undefined,
): string | null {
  const raw = id?.trim() ?? "";
  if (!raw) return null;
  if (raw.startsWith(`${ACCOUNT_OWNER_DRAG_PREFIX}m:`)) {
    return raw.slice(ACCOUNT_OWNER_DRAG_PREFIX.length + 2);
  }
  if (raw.startsWith(`${ACCOUNT_OWNER_DRAG_PREFIX}d:`)) {
    return raw.slice(ACCOUNT_OWNER_DRAG_PREFIX.length + 2);
  }
  return raw;
}

/**
 * Next Inhaber after a drop, or undefined when nothing should change.
 * Empty target key clears the label.
 */
export function resolveAccountOwnerMove(
  fromKey: string,
  overId: string | null | undefined,
  options?: { locale?: string },
): string | null | undefined {
  const toKey = parseAccountOwnerDroppableId(overId);
  if (toKey == null) return undefined;
  if (accountOwnerLabelsMatch(toKey, fromKey, options?.locale)) {
    return undefined;
  }
  return toKey || null;
}

type AccountBankNameSortRow = {
  name: string;
  institutionName?: string | null;
  accountType?: string | null;
};

const NAME_COLLATOR: Intl.CollatorOptions = { sensitivity: "base" };

/** `MB ·` / `NB.` — not a bank. */
function isOwnerInitialsPart(part: string): boolean {
  return /^[A-ZÄÖÜ]{1,3}\.?$/u.test(part.trim());
}

function accountNameParts(name: string): string[] {
  return name
    .split(/\s*·\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Visible bank when `institutionName` is empty (`eToro · CopyTrader` → eToro). */
export function inferBankFromAccountName(name: string): string | null {
  const parts = accountNameParts(name);
  if (parts.length === 0) return null;
  const start = isOwnerInitialsPart(parts[0] ?? "") ? 1 : 0;
  return parts[start] || parts[0] || null;
}

function isBtcSortAccountType(accountType: string | null | undefined): boolean {
  return accountType === "btc_wallet" || accountType === "btc_exchange";
}

export function accountBankSortLabel(
  row: AccountBankNameSortRow,
  siblingBanks: readonly string[] = [],
): string {
  if (isBtcSortAccountType(row.accountType)) return "";
  const fromField = normalizeInstitutionName(row.institutionName);
  if (fromField) return fromField;
  const inferred = inferBankFromAccountName(row.name);
  if (!inferred) return "";
  if (accountNameParts(row.name).length >= 2) return inferred;
  const inferredKey = accountBankClusterKey(inferred);
  const siblingHit = siblingBanks.some(
    (label) => accountBankClusterKey(label) === inferredKey,
  );
  return siblingHit ? inferred : "";
}

/** `VR Bank Musterstadt eG` and `VR Bank Cash` share `vr bank`. */
export function accountBankClusterKey(label: string): string {
  if (!label) return "";
  const folded = foldEuropeanLetters(label);
  const tokens = folded.split(/[^a-z0-9]+/).filter((token) => token.length > 1);
  if (tokens.length === 0) return folded;
  if (tokens.length === 1) return tokens[0];
  return `${tokens[0]} ${tokens[1]}`;
}

/** Strip `MB ·` so A–Z is Geschäftsanteile, not every `MB ·` row. */
export function accountNameSortLabel(name: string): string {
  const parts = accountNameParts(name);
  if (parts.length >= 2 && isOwnerInitialsPart(parts[0] ?? "")) {
    return parts.slice(1).join(" · ");
  }
  return name.trim();
}

/**
 * Drop a trailing ` · LAST4` when it matches `ibanLast4`.
 * Display-only — does not rewrite stored names. Broker suffixes stay.
 */
export function stripTrailingIbanLast4(
  name: string,
  ibanLast4?: string | null,
): string {
  const trimmed = name.trim();
  const needle = ibanLast4?.trim();
  if (!trimmed || !needle) return trimmed;
  const parts = accountNameParts(trimmed);
  if (parts.length < 2) return trimmed;
  const last = parts[parts.length - 1] ?? "";
  if (last.toLowerCase() === needle.toLowerCase()) {
    return parts.slice(0, -1).join(" · ") || trimmed;
  }
  const tokens = last.split(/\s+/);
  if (
    tokens.length === 2 &&
    isOwnerInitialsPart(tokens[0] ?? "") &&
    tokens[1]?.toLowerCase() === needle.toLowerCase()
  ) {
    return [...parts.slice(0, -1), tokens[0]].join(" · ");
  }
  return trimmed;
}

/**
 * Visible title when the list is already grouped by Inhaber — drop `NB ·`.
 * Trailing IBAN last-4 leaves the title and belongs on the meta line.
 * Aria labels keep the stored name.
 */
export function accountListTitleName(
  name: string,
  groupedByOwner: boolean,
  ibanLast4?: string | null,
): string {
  const trimmed = name.trim();
  const withoutOwner = groupedByOwner ? accountNameSortLabel(trimmed) : trimmed;
  const stripped = stripTrailingIbanLast4(withoutOwner, ibanLast4);
  if (!groupedByOwner) return stripped;
  const parts = accountNameParts(stripped);
  const last = parts[parts.length - 1] ?? "";
  if (parts.length >= 2 && isOwnerInitialsPart(last)) {
    return parts.slice(0, -1).join(" · ");
  }
  return stripped;
}

/**
 * True when the title already carries this bank (short or legal name).
 * `NB · Revolut Bank · 3307` covers `Revolut Bank, Zweiniederlassung…`.
 */
export function accountNameCoversInstitution(
  name: string,
  institution: string | null | undefined,
): boolean {
  const inst = normalizeInstitutionName(institution);
  if (!inst) return false;
  const trimmedName = name.trim();
  if (!trimmedName) return false;
  if (trimmedName.includes(inst)) return true;
  const instKey = accountBankClusterKey(inst);
  if (!instKey) return false;
  for (const part of accountNameParts(trimmedName)) {
    const partKey = accountBankClusterKey(part);
    if (!partKey) continue;
    if (partKey === instKey) return true;
    if (
      instKey.startsWith(`${partKey} `) ||
      partKey.startsWith(`${instKey} `)
    ) {
      return true;
    }
  }
  return false;
}

function accountBankRank(
  row: AccountBankNameSortRow,
  siblingBanks: readonly string[],
): number {
  if (isBtcSortAccountType(row.accountType)) return 2;
  return accountBankClusterKey(accountBankSortLabel(row, siblingBanks)) ? 0 : 1;
}

function siblingBanksFromRows(
  rows: readonly AccountBankNameSortRow[],
): string[] {
  const labels: string[] = [];
  for (const row of rows) {
    const fromField = normalizeInstitutionName(row.institutionName);
    if (fromField) {
      labels.push(fromField);
      continue;
    }
    if (accountNameParts(row.name).length < 2) continue;
    const inferred = inferBankFromAccountName(row.name);
    if (inferred) labels.push(inferred);
  }
  return labels;
}

/** Owner list default — bank A–Z, then account name; BTC last. */
export function compareAccountsByBankThenName(
  a: AccountBankNameSortRow,
  b: AccountBankNameSortRow,
  locale?: string,
  siblingBanks: readonly string[] = [],
  singleTokenSiblingKeys?: ReadonlySet<string>,
): number {
  const rankA = accountBankRank(a, siblingBanks);
  const rankB = accountBankRank(b, siblingBanks);
  if (rankA !== rankB) return rankA - rankB;
  const singleKeys =
    singleTokenSiblingKeys ?? singleTokenBankKeysFromSiblings(siblingBanks);
  const bankA = resolveCanonicalBankClusterKey(
    accountBankClusterKey(accountBankSortLabel(a, siblingBanks)),
    singleKeys,
  ).key;
  const bankB = resolveCanonicalBankClusterKey(
    accountBankClusterKey(accountBankSortLabel(b, siblingBanks)),
    singleKeys,
  ).key;
  const byBank = bankA.localeCompare(bankB, locale, NAME_COLLATOR);
  if (byBank !== 0) return byBank;
  return accountNameSortLabel(a.name).localeCompare(
    accountNameSortLabel(b.name),
    locale,
    NAME_COLLATOR,
  );
}

export function sortAccountsByBankThenName<T extends AccountBankNameSortRow>(
  rows: readonly T[],
  locale?: string,
): T[] {
  const siblingBanks = siblingBanksFromRows(rows);
  const singleKeys = singleTokenBankKeysFromSiblings(siblingBanks);
  return rows.toSorted((a, b) =>
    compareAccountsByBankThenName(a, b, locale, siblingBanks, singleKeys),
  );
}

export type AccountsBankGroup<T extends { totalValue?: number }> = {
  /** Cluster key (`vr bank`), or empty when the row has no bank. */
  key: string;
  /** Longest full label in the cluster. Null when unassigned. */
  label: string | null;
  rows: T[];
  totalValue: number;
};

const BANK_LEGAL_SECOND_TOKENS = new Set([
  "ag",
  "bank",
  "deutschland",
  "diba",
  "europe",
  "germany",
  "gmbh",
  "group",
  "holding",
  "holdings",
  "ltd",
  "nv",
  "payments",
  "plc",
  "sa",
  "se",
]);

function resolveCanonicalBankClusterKey(
  rawKey: string,
  singleTokenSiblingKeys: ReadonlySet<string>,
): { key: string; foldedFromLegalVariant: boolean } {
  if (!rawKey) return { key: "", foldedFromLegalVariant: false };
  const spaceIdx = rawKey.indexOf(" ");
  if (spaceIdx === -1) return { key: rawKey, foldedFromLegalVariant: false };
  const brand = rawKey.slice(0, spaceIdx);
  const second = rawKey.slice(spaceIdx + 1);
  if (
    brand.length >= 3 &&
    BANK_LEGAL_SECOND_TOKENS.has(second) &&
    singleTokenSiblingKeys.has(brand)
  ) {
    return { key: brand, foldedFromLegalVariant: true };
  }
  return { key: rawKey, foldedFromLegalVariant: false };
}

function singleTokenBankKeysFromSiblings(
  siblingBanks: readonly string[],
): Set<string> {
  const keys = new Set<string>();
  for (const label of siblingBanks) {
    const key = accountBankClusterKey(label);
    if (key && !key.includes(" ")) keys.add(key);
  }
  return keys;
}

function accountBankGroupKey(
  row: AccountBankNameSortRow,
  siblingBanks: readonly string[],
  singleTokenSiblingKeys: ReadonlySet<string>,
): { key: string; label: string; foldedFromLegalVariant: boolean } {
  const label = accountBankSortLabel(row, siblingBanks);
  const rawKey = accountBankClusterKey(label);
  const resolved = resolveCanonicalBankClusterKey(
    rawKey,
    singleTokenSiblingKeys,
  );
  return { ...resolved, label };
}

/** Two or more named banks. Blanks and Bitcoin do not count. */
export function accountsHaveMultipleBanks(
  rows: readonly AccountBankNameSortRow[],
): boolean {
  const siblingBanks = siblingBanksFromRows(rows);
  const singleTokenKeys = singleTokenBankKeysFromSiblings(siblingBanks);
  const named = new Set<string>();
  for (const row of rows) {
    const key = accountBankGroupKey(row, siblingBanks, singleTokenKeys).key;
    if (key) named.add(key);
  }
  return named.size >= 2;
}

/**
 * Group by the same cluster the list sorts on.
 * Named banks A–Z. No bank, including Bitcoin, last. Row order stays.
 */
export function groupAccountsByBank<
  T extends AccountBankNameSortRow & { totalValue?: number },
>(rows: readonly T[], options?: { locale?: string }): AccountsBankGroup<T>[] {
  const locale = options?.locale;
  const siblingBanks = siblingBanksFromRows(rows);
  const singleTokenKeys = singleTokenBankKeysFromSiblings(siblingBanks);
  const buckets = new Map<string, T[]>();
  const displayByKey = new Map<string, string>();
  const displayIsLegalFold = new Map<string, boolean>();
  const seen: string[] = [];
  for (const row of rows) {
    const { key, label, foldedFromLegalVariant } = accountBankGroupKey(
      row,
      siblingBanks,
      singleTokenKeys,
    );
    const existing = buckets.get(key);
    if (existing) {
      existing.push(row);
      const currentIsLegal = displayIsLegalFold.get(key) === true;
      if (currentIsLegal && !foldedFromLegalVariant && label) {
        displayByKey.set(key, label);
        displayIsLegalFold.set(key, false);
      } else if (
        currentIsLegal === foldedFromLegalVariant &&
        label.length > (displayByKey.get(key)?.length ?? 0)
      ) {
        displayByKey.set(key, label);
      }
      continue;
    }
    buckets.set(key, [row]);
    displayByKey.set(key, label);
    displayIsLegalFold.set(key, foldedFromLegalVariant);
    seen.push(key);
  }
  const named = seen
    .filter((key) => key.length > 0)
    .sort((a, b) => a.localeCompare(b, locale, NAME_COLLATOR));
  const keys = seen.some((key) => key.length === 0) ? [...named, ""] : named;
  return keys.map((key) => {
    const groupRows = buckets.get(key) ?? [];
    const display = displayByKey.get(key) ?? "";
    return {
      key,
      label: display || null,
      rows: groupRows,
      totalValue: groupRows.reduce(
        (sum, row) => sum + (row.totalValue ?? 0),
        0,
      ),
    };
  });
}

export function groupAccountsByOwner<
  T extends { ownerLabel?: string | null; totalValue?: number },
>(
  rows: readonly T[],
  options?: {
    locale?: string;
    /** Named Inhaber to keep as empty drop targets after the last row leaves. */
    keepKeys?: readonly string[];
  },
): AccountsOwnerGroup<T>[] {
  const locale = options?.locale;
  const buckets = new Map<string, T[]>();
  const displayByMatch = new Map<string, string>();
  const seen: string[] = [];
  for (const row of rows) {
    const display = accountOwnerGroupKey(row.ownerLabel);
    const match = accountOwnerMatchKey(display, locale);
    const existing = buckets.get(match);
    if (existing) {
      existing.push(row);
      continue;
    }
    buckets.set(match, [row]);
    displayByMatch.set(match, display);
    seen.push(match);
  }
  for (const keep of options?.keepKeys ?? []) {
    const display = accountOwnerGroupKey(keep);
    const match = accountOwnerMatchKey(display, locale);
    if (!match || buckets.has(match)) continue;
    buckets.set(match, []);
    displayByMatch.set(match, display);
    seen.push(match);
  }
  const named = seen
    .filter((match) => match.length > 0)
    .sort((a, b) =>
      (displayByMatch.get(a) ?? a).localeCompare(
        displayByMatch.get(b) ?? b,
        locale,
        { sensitivity: "base" },
      ),
    );
  const keys = seen.some((match) => match.length === 0)
    ? [...named, ""]
    : named;

  return keys.map((match) => {
    const groupRows = buckets.get(match) ?? [];
    const display = displayByMatch.get(match) ?? "";
    return {
      key: display,
      label: display || null,
      rows: groupRows,
      totalValue: groupRows.reduce(
        (sum, row) => sum + (row.totalValue ?? 0),
        0,
      ),
    };
  });
}
