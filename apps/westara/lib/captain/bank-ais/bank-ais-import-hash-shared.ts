/**
 * AIS import hashes and IBAN identity keys.
 * Wipe matching and Holen cousin hashes live here. Vendor-group Trennen stays on the shared module.
 */

import type { AggregationAccountKind } from "@/lib/captain/account-aggregation/account-aggregation-shared";

export const BANK_AIS_IMPORT_HASH_PREFIX = "bankais:";

/** Vendor account-id hash key — never a 4-digit last-4 lookalike. */
export const BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX = "PA:";

/**
 * Content-addressed cash hash when the vendor omitted a transaction id.
 * Payee is inside the key — Holen must not treat this as the booking identity.
 */
export const BANK_AIS_CONTENT_HASH_PREFIX = `${BANK_AIS_IMPORT_HASH_PREFIX}content:`;

/**
 * Depot hash segment (`bankais:{provider}:sec:…`). Keep in sync with
 * `BANK_AIS_DEPOT_HASH_SCOPE` — do not import depot-shared from this module.
 */
const BANK_AIS_DEPOT_HASH_SEGMENT = "sec";

export function isBankAisImportHash(
  importHash: string | null | undefined,
): boolean {
  return (
    typeof importHash === "string" &&
    importHash.startsWith(BANK_AIS_IMPORT_HASH_PREFIX)
  );
}

export function isBankAisContentImportHash(
  importHash: string | null | undefined,
): boolean {
  return (
    typeof importHash === "string" &&
    importHash.startsWith(BANK_AIS_CONTENT_HASH_PREFIX)
  );
}

export function isBankAisDepotImportHash(
  importHash: string | null | undefined,
): boolean {
  if (
    !importHash ||
    !isBankAisImportHash(importHash) ||
    isBankAisContentImportHash(importHash)
  ) {
    return false;
  }
  const parts = importHash.split(":");
  return parts.length >= 5 && parts[2] === BANK_AIS_DEPOT_HASH_SEGMENT;
}

/** Last 4 of a full IBAN or masked form (`DE77••••1100`). */
export function bankAisIbanLast4(
  raw: string | null | undefined,
): string | null {
  if (!raw?.trim()) return null;
  const compact = raw.replace(/[\s.\-·•]+/g, "").toUpperCase();
  if (compact.length < 4) return null;
  const tail = compact.slice(-4);
  return /^[A-Z0-9]{4}$/.test(tail) ? tail : null;
}

export type BankAisWipeKeySet = {
  /** Vendor / `PA:` family. Never mixed with last-4. */
  pa: string[];
  /** IBAN last-4 / compact IBAN family. Never matches `PA:{last4}`. */
  last4: string[];
};

/** Keys that appear in `bankais:` hashes for this remote (PA:id, vendor id, last-4). */
export function bankAisWipeAccountKeySet(row: {
  providerAccountId?: string | null;
  ibanMasked?: string | null;
}): BankAisWipeKeySet {
  const pa = new Set<string>();
  const last4 = new Set<string>();
  const vendor = row.providerAccountId?.trim();
  if (vendor) {
    pa.add(vendor);
    pa.add(`${BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX}${vendor.toUpperCase()}`);
  }
  const ibanLast4 = bankAisIbanLast4(row.ibanMasked);
  if (ibanLast4) last4.add(ibanLast4);
  return { pa: [...pa], last4: [...last4] };
}

/** Flat keys for tests / debug. Matching uses {@link bankAisWipeAccountKeySet}. */
export function bankAisWipeAccountKeys(row: {
  providerAccountId?: string | null;
  ibanMasked?: string | null;
}): string[] {
  const set = bankAisWipeAccountKeySet(row);
  return [...set.pa, ...set.last4];
}

export type BankAisWipeRemote = {
  accountId?: string | null;
  providerAccountId?: string | null;
  ibanMasked?: string | null;
};

/**
 * Wipe keys for remotes on this host. Unions keyed remotes; a keyless sibling
 * does not unscoped the host. Empty pa+last4 → only unscoped + content hashes.
 */
export function bankAisWipeAccountKeysForHost(
  remotes: readonly BankAisWipeRemote[],
  hostId: string,
): BankAisWipeKeySet {
  const pa = new Set<string>();
  const last4 = new Set<string>();
  for (const row of remotes) {
    if (row.accountId?.trim() !== hostId) continue;
    const set = bankAisWipeAccountKeySet(row);
    for (const key of set.pa) pa.add(key);
    for (const key of set.last4) last4.add(key);
  }
  return { pa: [...pa], last4: [...last4] };
}

function bankAisNormalizedWipeToken(key: string): string {
  return key.replace(/\s+/g, "").toUpperCase();
}

function bankAisPaFamilySet(keys: readonly string[]): Set<string> {
  const expanded = new Set<string>();
  for (const key of keys) {
    const token = bankAisNormalizedWipeToken(key);
    if (!token) continue;
    expanded.add(token);
    if (token.startsWith(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX)) {
      const vendor = token.slice(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX.length);
      if (vendor) expanded.add(vendor);
    } else {
      expanded.add(`${BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX}${token}`);
    }
  }
  return expanded;
}

function bankAisLast4FamilySet(keys: readonly string[]): Set<string> {
  const expanded = new Set<string>();
  for (const key of keys) {
    const token = bankAisNormalizedWipeToken(key);
    if (!token) continue;
    const head = token.split(":")[0] ?? token;
    expanded.add(head);
    const last4 = bankAisIbanLast4(head);
    if (last4) expanded.add(last4);
  }
  return expanded;
}

function bankAisCoerceWipeKeys(input: {
  accountKeys?: readonly string[];
  wipeKeys?: BankAisWipeKeySet;
}): BankAisWipeKeySet {
  if (input.wipeKeys) return input.wipeKeys;
  const pa = new Set<string>();
  const last4 = new Set<string>();
  for (const raw of input.accountKeys ?? []) {
    const token = bankAisNormalizedWipeToken(raw);
    if (!token) continue;
    if (token.startsWith(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX)) {
      pa.add(token);
      continue;
    }
    const head = token.split(":")[0] ?? token;
    if (bankAisHashKeyIsIbanOrLast4(head)) {
      last4.add(head);
      continue;
    }
    pa.add(token);
  }
  return { pa: [...pa], last4: [...last4] };
}

function bankAisAccountKeyMatchesWipeKeys(
  accountKey: string,
  wipeKeys: BankAisWipeKeySet,
): boolean {
  const needle = bankAisNormalizedWipeToken(accountKey);
  if (!needle) return false;
  if (needle.startsWith(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX)) {
    return bankAisPaFamilySet(wipeKeys.pa).has(needle);
  }
  const head = needle.split(":")[0] ?? needle;
  if (bankAisHashKeyIsIbanOrLast4(head)) {
    const last4 = bankAisLast4FamilySet(wipeKeys.last4);
    const want = bankAisIbanLast4(head) ?? head;
    return last4.has(head) || last4.has(want);
  }
  return bankAisPaFamilySet(wipeKeys.pa).has(needle);
}

/** `bankais:{provider}:sec:{accountRef}:{vendorTxId}` — accountRef may contain `:`. */
function bankAisWipeDepotAccountRef(hash: string): string | null {
  const marker = `:${BANK_AIS_DEPOT_HASH_SEGMENT}:`;
  const at = hash.toLowerCase().indexOf(marker);
  if (at < 0) return null;
  const rest = hash.slice(at + marker.length);
  const posAt = rest.indexOf(":pos:");
  if (posAt >= 0) return rest.slice(0, posAt) || null;
  const lastColon = rest.lastIndexOf(":");
  if (lastColon <= 0) return null;
  return rest.slice(0, lastColon) || null;
}

/**
 * Disconnect wipe: AIS hashes on a host account for this provider.
 * Content hashes have no provider — caller already scoped them to the host.
 * Unscoped `bankais:{provider}:{tx}` on that host wipe. `PA:` keys never
 * match last-4 (`PA:1100` ≠ IBAN `…1100`). Empty keys wipe only unscoped +
 * content — not another login’s PA hashes.
 */
export function bankAisImportedHashIsWipable(
  hash: string | null | undefined,
  input: {
    provider: string;
    accountKeys?: readonly string[];
    wipeKeys?: BankAisWipeKeySet;
  },
): boolean {
  if (!hash || !isBankAisImportHash(hash)) return false;
  if (isBankAisContentImportHash(hash)) return true;
  const provider = input.provider.trim();
  if (!provider) return false;
  const prefix = `${BANK_AIS_IMPORT_HASH_PREFIX}${provider}:`;
  if (!hash.toLowerCase().startsWith(prefix.toLowerCase())) return false;

  const wipeKeys = bankAisCoerceWipeKeys(input);
  const hasScope = wipeKeys.pa.length > 0 || wipeKeys.last4.length > 0;

  const cash = parseBankAisCashImportHash(hash);
  if (cash) {
    if (!cash.accountKey) return true;
    return hasScope
      ? bankAisAccountKeyMatchesWipeKeys(cash.accountKey, wipeKeys)
      : false;
  }
  if (isBankAisDepotImportHash(hash)) {
    const accountRef = bankAisWipeDepotAccountRef(hash);
    if (!accountRef) return true;
    return hasScope
      ? bankAisAccountKeyMatchesWipeKeys(accountRef, wipeKeys)
      : false;
  }
  return false;
}

export function selectBankAisWipableRows<
  T extends {
    id: string;
    accountId?: string | null;
    importHash?: string | null;
  },
>(
  rows: readonly T[],
  input: {
    provider: string;
    remotes: readonly BankAisWipeRemote[];
    hostIds: readonly string[];
  },
): T[] {
  const hosts = new Set(input.hostIds);
  return rows.filter((row) => {
    const hostId = row.accountId?.trim();
    if (!hostId || !hosts.has(hostId)) return false;
    return bankAisImportedHashIsWipable(row.importHash, {
      provider: input.provider,
      wipeKeys: bankAisWipeAccountKeysForHost(input.remotes, hostId),
    });
  });
}

/** Compact full IBAN. Null for masked or short values — do not strip `•` into a fake IBAN. */
export function bankAisCompactIban(
  raw: string | null | undefined,
): string | null {
  if (!raw?.trim() || /[•*]/.test(raw)) return null;
  const compact = raw.replace(/[\s.-]+/g, "").toUpperCase();
  if (compact.length < 15) return null;
  return /^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(compact) ? compact : null;
}

/** True when both sides have a full IBAN and they are not the same account. */
export function bankAisFullIbansConflict(
  a?: string | null,
  b?: string | null,
): boolean {
  const left = bankAisCompactIban(a);
  const right = bankAisCompactIban(b);
  return Boolean(left && right && left !== right);
}

/**
 * Country + check digits + last 4 (`DE33••••3307`).
 * Null for last-4-only — that is not an identity.
 */
export function bankAisNormalizedFullMask(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const compact = raw.replace(/[\s.-]+/g, "").toUpperCase();
  const full = bankAisCompactIban(compact);
  if (full) return maskIban(full);
  if (compact.length < 8) return null;
  const last4 = bankAisIbanLast4(compact);
  const prefix = compact.slice(0, 4);
  if (!last4 || !/^[A-Z]{2}[0-9]{2}$/.test(prefix)) return null;
  return `${prefix}••••${last4}`;
}

/** Same cash product: compact IBAN, or equal full masks. Last-4 is not enough. */
export function bankAisRemotesShareCashHost(
  a: { iban?: string | null; ibanMasked?: string | null },
  b: { iban?: string | null; ibanMasked?: string | null },
): boolean {
  if (bankAisFullIbansConflict(a.iban, b.iban)) return false;
  const aFull = bankAisCompactIban(a.iban);
  const bFull = bankAisCompactIban(b.iban);
  if (aFull && bFull) return aFull === bFull;
  const aMask =
    (aFull ? maskIban(aFull) : null) ??
    bankAisNormalizedFullMask(a.ibanMasked) ??
    bankAisNormalizedFullMask(a.iban);
  const bMask =
    (bFull ? maskIban(bFull) : null) ??
    bankAisNormalizedFullMask(b.ibanMasked) ??
    bankAisNormalizedFullMask(b.iban);
  return Boolean(aMask && bMask && aMask === bMask);
}

/** ISO 4217 cash code, or null when unknown. */
export function bankAisNormalizeCurrency(raw?: string | null): string | null {
  const code = raw?.trim().toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

/** True when both sides declare a currency and they differ. */
export function bankAisCurrenciesConflict(
  a?: string | null,
  b?: string | null,
): boolean {
  const left = bankAisNormalizeCurrency(a);
  const right = bankAisNormalizeCurrency(b);
  return Boolean(left && right && left !== right);
}

export type BankAisAccountHashScope = {
  providerAccountId?: string | null;
  kind?: AggregationAccountKind | null;
};

/**
 * Stable AIS hash key for a remote.
 * Prefer the vendor account id so Giro / savings / card on one IBAN do not collide.
 */
export function bankAisAccountHashKey(
  iban?: string | null,
  ibanMasked?: string | null,
  scope?: BankAisAccountHashScope,
): string | null {
  const providerAccountId = scope?.providerAccountId?.trim();
  if (providerAccountId) {
    return `${BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX}${providerAccountId.toUpperCase()}`;
  }
  const ibanKey =
    bankAisCompactIban(iban) ??
    bankAisIbanLast4(iban) ??
    bankAisIbanLast4(ibanMasked);
  if (!ibanKey) return null;
  const kind = scope?.kind;
  if (kind && kind !== "cash") return `${ibanKey}:${kind.toUpperCase()}`;
  return ibanKey;
}

function bankAisHashKeyIsIbanOrLast4(key: string): boolean {
  return Boolean(
    bankAisCompactIban(key) || (key.length === 4 && /^[A-Z0-9]{4}$/.test(key)),
  );
}

export function generateBankAisImportHash(
  provider: string,
  providerTxId: string,
  accountKey?: string | null,
): string {
  const id = providerTxId.trim().slice(0, 100);
  const key = accountKey?.trim().toUpperCase() ?? "";
  if (key) return `${BANK_AIS_IMPORT_HASH_PREFIX}${provider}:${key}:${id}`;
  return `${BANK_AIS_IMPORT_HASH_PREFIX}${provider}:${id}`;
}

export type BankAisCashImportHashParts = {
  provider: string;
  vendorTxId: string;
  accountKey: string | null;
};

/**
 * Cash vendor booking — not content hashes, not depot `sec` hashes.
 * Identity is provider + vendor transaction id; account key is only a scope.
 */
export function parseBankAisCashImportHash(
  hash: string | null | undefined,
): BankAisCashImportHashParts | null {
  if (
    !hash ||
    !isBankAisImportHash(hash) ||
    isBankAisContentImportHash(hash) ||
    isBankAisDepotImportHash(hash)
  ) {
    return null;
  }
  const parts = hash.split(":").filter(Boolean);
  if (parts.length < 3) return null;
  const provider = parts[1]?.trim();
  const vendorTxId = parts[parts.length - 1]?.trim();
  if (!provider || !vendorTxId) return null;
  const accountKey = parts.slice(2, -1).join(":") || null;
  return { provider, vendorTxId, accountKey };
}

/**
 * Stable Holen identity for a cash booking. Same vendor tx on last-4, IBAN,
 * unscoped, or `PA:` hashes must share this key so a hash-format change cannot
 * insert a second Istwert.
 */
export function bankAisCashCousinGroupKey(
  hash: string | null | undefined,
): string | null {
  const parsed = parseBankAisCashImportHash(hash);
  if (!parsed) return null;
  return `${parsed.provider}:${parsed.vendorTxId}`;
}

/** `bankais:finapi:0043:tx` / `PA:` / kind-scoped → `bankais:finapi:tx`. */
export function bankAisLegacyImportHash(
  hash: string | null | undefined,
): string | null {
  const parsed = parseBankAisCashImportHash(hash);
  if (!parsed?.accountKey) return null;
  return `${BANK_AIS_IMPORT_HASH_PREFIX}${parsed.provider}:${parsed.vendorTxId}`;
}

function bankAisCashAccountKeyAliases(accountKey: string): string[] {
  const aliases = new Set<string>([accountKey]);
  if (accountKey.startsWith(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX)) {
    const vendorAccountId = accountKey
      .slice(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX.length)
      .trim();
    if (vendorAccountId) aliases.add(vendorAccountId);
    return [...aliases];
  }
  const [head, kind] = accountKey.split(":");
  if (!head) return [...aliases];
  if (kind) aliases.add(head);
  if (bankAisHashKeyIsIbanOrLast4(head)) {
    const last4 = bankAisIbanLast4(head);
    if (last4 && last4 !== head.toUpperCase()) {
      aliases.add(last4);
      if (kind) aliases.add(`${last4}:${kind}`);
    }
  }
  return [...aliases];
}

/**
 * Exact hash plus unscoped / last-4 / pre-`PA:` aliases so Holen skip and
 * duplicate review treat the same vendor booking as one row.
 */
export function bankAisRelatedImportHashes(
  hash: string | null | undefined,
): string[] {
  if (!hash || !isBankAisImportHash(hash)) return hash ? [hash] : [];
  if (isBankAisContentImportHash(hash) || isBankAisDepotImportHash(hash)) {
    return [hash];
  }
  const parsed = parseBankAisCashImportHash(hash);
  if (!parsed) return [hash];
  const related = new Set<string>([hash]);
  const unscoped = `${BANK_AIS_IMPORT_HASH_PREFIX}${parsed.provider}:${parsed.vendorTxId}`;
  related.add(unscoped);
  if (parsed.accountKey) {
    for (const alias of bankAisCashAccountKeyAliases(parsed.accountKey)) {
      related.add(
        `${BANK_AIS_IMPORT_HASH_PREFIX}${parsed.provider}:${alias}:${parsed.vendorTxId}`,
      );
    }
  }
  return [...related];
}

function bankAisPaVendorAccountId(
  accountKey: string | null | undefined,
): string | null {
  const key = accountKey?.trim().toUpperCase() ?? "";
  if (!key.startsWith(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX)) return null;
  const id = key.slice(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX.length).trim();
  return id || null;
}

/**
 * One finAPI (or similar) bank-access generation. Reconnect mints a new
 * vendor account id — `PA:3000007` and `PA:3000013` are different remotes
 * even when both land on the same captain Giro. Last-4 / unscoped are
 * hash-shape cousins of a PA remote only when the vendor tx id matches.
 */
export function bankAisCashRemoteKey(
  hash: string | null | undefined,
): string | null {
  const parsed = parseBankAisCashImportHash(hash);
  if (!parsed) return null;
  const pa = bankAisPaVendorAccountId(parsed.accountKey);
  if (pa) return `${parsed.provider}:pa:${pa}`;
  const key = parsed.accountKey?.trim().toUpperCase() ?? "";
  if (key) return `${parsed.provider}:key:${key}`;
  return `${parsed.provider}:unscoped`;
}

export function bankAisCashHashesAreSameRemote(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const a = bankAisCashRemoteKey(left);
  const b = bankAisCashRemoteKey(right);
  return Boolean(a && b && a === b);
}

/**
 * Same cash vendor booking under any hash shape. Payee / date / account are
 * labels — do not require them here. Two `PA:` hashes are cousins only when
 * the vendor account ids match (Giro vs savings must not collapse).
 */
export function bankAisImportHashesAreRelated(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const a = left?.trim() ?? "";
  const b = right?.trim() ?? "";
  if (!a || !b) return false;
  if (a === b) return true;
  const parsedA = parseBankAisCashImportHash(a);
  const parsedB = parseBankAisCashImportHash(b);
  const paA = bankAisPaVendorAccountId(parsedA?.accountKey);
  const paB = bankAisPaVendorAccountId(parsedB?.accountKey);
  if (paA && paB) {
    return (
      parsedA?.provider === parsedB?.provider &&
      parsedA?.vendorTxId === parsedB?.vendorTxId &&
      paA === paB
    );
  }
  const groupA = bankAisCashCousinGroupKey(a);
  const groupB = bankAisCashCousinGroupKey(b);
  if (groupA && groupB && groupA === groupB) return true;
  const related = new Set(bankAisRelatedImportHashes(a));
  return bankAisRelatedImportHashes(b).some((hash) => related.has(hash));
}

export function bankAisStoredHashSetHasCousin(
  incomingHash: string,
  storedHashes: Iterable<string>,
): boolean {
  for (const stored of storedHashes) {
    if (bankAisImportHashesAreRelated(incomingHash, stored)) return true;
  }
  return false;
}

/** Mask IBAN for display (keep country + last 4). */
export function maskIban(iban: string | null | undefined): string | null {
  if (!iban) return null;
  const cleaned = iban.replace(/\s+/g, "").toUpperCase();
  if (cleaned.length < 8) return cleaned;
  return `${cleaned.slice(0, 4)}••••${cleaned.slice(-4)}`;
}
