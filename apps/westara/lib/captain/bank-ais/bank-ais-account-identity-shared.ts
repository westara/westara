/**
 * Pure helpers for AIS → Captain account identity backfill.
 * IBAN / Inhaber fill empty only; catalog legal name may follow a rename.
 */

import { canonicalInstitutionLogo } from "@/lib/captain/account-aggregation/institution-mark-shared";
import {
  ibanLast4,
  normalizeInstitutionName,
} from "@/lib/captain/accounts/account-iban-shared";

export type AisIdentitySource = {
  institutionName?: string | null;
  /** Full IBAN from provider details (preferred). */
  iban?: string | null;
  /** finAPI accountHolderName — Inhaber. */
  ownerLabel?: string | null;
};

export type CaptainAccountIdentity = {
  institutionName?: string | null;
  iban?: string | null;
  ibanLast4?: string | null;
  ownerLabel?: string | null;
};

export type AisAccountIdentityPatch = {
  institutionName?: string;
  ibanLast4?: string;
  ownerLabel?: string;
};

const AIS_OWNER_LABEL_MAX = 64;

/** Normalize raw provider IBAN for storage attempts. */
export function normalizeAisIban(
  raw: string | null | undefined,
): string | null {
  if (raw == null) return null;
  const cleaned = raw.replace(/[\s-]+/g, "").toUpperCase();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Build an account settings patch that only fills empty identity fields.
 * Returns null when nothing needs writing.
 */
export function buildAisAccountIdentityPatch(
  account: CaptainAccountIdentity,
  source: AisIdentitySource,
): AisAccountIdentityPatch | null {
  const patch: AisAccountIdentityPatch = {};

  const institution = source.institutionName?.trim() || null;
  if (!account.institutionName?.trim() && institution) {
    patch.institutionName = institution;
  }

  const hasIbanIdentity = Boolean(
    account.iban?.trim() || account.ibanLast4?.trim(),
  );
  const last4 = ibanLast4(normalizeAisIban(source.iban));
  if (!hasIbanIdentity && last4) {
    patch.ibanLast4 = last4;
  }

  const owner = usableAisOwnerLabel(source.ownerLabel);
  if (!account.ownerLabel?.trim() && owner) {
    patch.ownerLabel = owner;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

/** Legal catalog name for AIS connection + Konto Bank storage. */
export function aisCatalogInstitutionName(
  raw: string | null | undefined,
): string | null {
  return normalizeInstitutionName(raw);
}

/** Same aggregator bank id, new catalog legal name. */
export function aisConnectionInstitutionNameNeedsCatalog(
  stored: string | null | undefined,
  catalog: string | null | undefined,
): boolean {
  const next = aisCatalogInstitutionName(catalog);
  if (!next) return false;
  return aisCatalogInstitutionName(stored) !== next;
}

/**
 * Konto Bank follows a catalog rename when empty or still the previous
 * connection snapshot. A captain-typed name stays.
 */
export function aisAccountInstitutionNameFromCatalog(input: {
  accountName: string | null | undefined;
  previousConnectionNames: readonly (string | null | undefined)[];
  catalogName: string | null | undefined;
}): string | null {
  const catalog = aisCatalogInstitutionName(input.catalogName);
  if (!catalog) return null;
  const account = aisCatalogInstitutionName(input.accountName);
  if (!account) return catalog;
  if (account === catalog) return null;
  const previous = new Set(
    input.previousConnectionNames
      .map((name) => aisCatalogInstitutionName(name))
      .filter((name): name is string => Boolean(name)),
  );
  return previous.has(account) ? catalog : null;
}

/** Fetch vendor details only when a still-needed identity field is missing. */
export function aisIdentityNeedsProviderDetails(input: {
  hasProviderAccount: boolean;
  fullIban: string | null;
  holderName: string | null;
  accountIban?: string | null;
  accountIbanLast4?: string | null;
  accountOwnerLabel?: string | null;
}): boolean {
  if (!input.hasProviderAccount) return false;
  const needIban =
    !input.fullIban &&
    !input.accountIban?.trim() &&
    !input.accountIbanLast4?.trim();
  const needOwner = !input.holderName && !input.accountOwnerLabel?.trim();
  return needIban || needOwner;
}

/** Legal holder from the bank — not product name, not IBAN. */
export function usableAisOwnerLabel(
  raw: string | null | undefined,
): string | null {
  const name = raw?.replace(/\s+/g, " ").trim() ?? "";
  if (!name) return null;
  // Ciphertext must never display as a holder; dual-read happens server-side.
  if (name.startsWith("enc:book:v1:")) return null;
  const compact = name.replace(/[\s-]+/g, "");
  if (compact.length >= 15 && /^[A-Za-z]{2}\d{2}[A-Za-z0-9]+$/.test(compact)) {
    return null;
  }
  if (/^\d{4,}$/.test(compact)) return null;
  return name.slice(0, AIS_OWNER_LABEL_MAX);
}

const AIS_ACCOUNT_NAME_MAX = 80;
const OWNER_NAME_PARTICLES = new Set([
  "von",
  "van",
  "de",
  "da",
  "di",
  "du",
  "der",
  "den",
  "und",
  "and",
]);

/**
 * FinAPI `accountName` (Giro, Tagesgeld) — not IBAN / account number.
 */
export function usableAisDisplayName(
  raw: string | null | undefined,
): string | null {
  const name = raw?.replace(/\s+/g, " ").trim() ?? "";
  if (!name) return null;
  const compact = name.replace(/[\s-]+/g, "");
  if (compact.length >= 15 && /^[A-Za-z]{2}\d{2}[A-Za-z0-9]+$/.test(compact)) {
    return null;
  }
  if (/^\d{4,}$/.test(compact)) return null;
  return name.slice(0, AIS_ACCOUNT_NAME_MAX);
}

export function aisIbanLast4(
  iban?: string | null,
  ibanMasked?: string | null,
): string | null {
  const full = iban?.replace(/[\s-]+/g, "").toUpperCase() ?? "";
  if (full.length >= 4) return full.slice(-4);
  const masked = (ibanMasked ?? "").replace(/[\s-]+/g, "");
  const alnum = masked.replace(/[^0-9A-Za-z]/g, "");
  if (alnum.length >= 4) return alnum.slice(-4).toUpperCase();
  return null;
}

/**
 * Two-letter Inhaber mark (`Max Beispiel` → `MB`).
 * Joint holders stay unmarked. The account name uses this only beside a last-4.
 */
export function aisOwnerInitials(
  raw: string | null | undefined,
): string | null {
  if (bankAisHolderLooksJoint(raw)) return null;
  const label = usableAisOwnerLabel(raw);
  if (!label) return null;
  const parts = label
    .split(/\s+/)
    .filter(
      (part) =>
        part.length > 1 && !OWNER_NAME_PARTICLES.has(part.toLocaleLowerCase()),
    );
  if (parts.length === 0) return null;
  const first = parts[0]?.[0] ?? "";
  const second =
    parts.length >= 2
      ? (parts[parts.length - 1]?.[0] ?? "")
      : (parts[0]?.[1] ?? "");
  const initials = `${first}${second}`.toLocaleUpperCase("de-DE");
  return /^[A-ZÄÖÜ]{2}$/u.test(initials) ? initials : null;
}

function aisAccountNameTail(
  ownerLabel: string | null | undefined,
  last4: string | null,
): string | null {
  if (!last4) return null;
  const initials = aisOwnerInitials(ownerLabel);
  return initials ? `${initials} ${last4}` : last4;
}

function firstFreeAccountName(
  candidates: readonly string[],
  taken: ReadonlySet<string>,
): string | null {
  for (const candidate of candidates) {
    const clipped = candidate.slice(0, AIS_ACCOUNT_NAME_MAX);
    if (!clipped) continue;
    if (!taken.has(clipped.toLowerCase())) return clipped;
  }
  return null;
}

/**
 * Captain name for a new AIS or file-created row.
 * Product, then one short tail when the bank sent an IBAN last-4:
 * `Kontokorrent · MB 0042`. Initials are omitted when there is no holder.
 * No last-4 (a Depot) keeps the product name. Never overwrites a captain-typed name.
 */
export function buildAisCaptainAccountName(input: {
  displayName?: string | null;
  institutionName?: string | null;
  institutionId?: string | null;
  iban?: string | null;
  ibanMasked?: string | null;
  ownerLabel?: string | null;
  index?: number;
  takenNames?: readonly string[];
}): string {
  const last4 = aisIbanLast4(input.iban, input.ibanMasked);
  const product = usableAisDisplayName(input.displayName);
  const tail = aisAccountNameTail(input.ownerLabel, last4);
  const taken = new Set(
    (input.takenNames ?? [])
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean),
  );
  const institution =
    input.institutionName?.trim() ||
    input.institutionId?.replace(/_/g, " ").slice(0, 40) ||
    "Bank";

  const preferred = product
    ? tail
      ? `${product} · ${tail}`
      : product
    : tail
      ? `${institution} · ${tail}`
      : null;
  if (preferred) {
    const free = firstFreeAccountName(
      [preferred, ...[2, 3, 4].map((n) => `${preferred} · ${n}`)],
      taken,
    );
    if (free) return free;
  }

  const suffix =
    tail ??
    (typeof input.index === "number" && input.index > 0
      ? String(input.index + 1)
      : "cash");
  return `${institution} · ${suffix}`.slice(0, AIS_ACCOUNT_NAME_MAX);
}

/**
 * True when the stored name is still an untouched AIS default
 * (bare product, `Product · 0042`, or `Bank · 0042`).
 */
export function aisCaptainAccountNameIsAuto(input: {
  currentName: string;
  displayName?: string | null;
  institutionName?: string | null;
  institutionId?: string | null;
  iban?: string | null;
  ibanMasked?: string | null;
}): boolean {
  const current = input.currentName.trim().toLowerCase();
  if (!current) return false;
  const last4 = aisIbanLast4(input.iban, input.ibanMasked);
  const product = usableAisDisplayName(input.displayName);
  const institution =
    input.institutionName?.trim() ||
    input.institutionId?.replace(/_/g, " ").slice(0, 40) ||
    "";
  const candidates: string[] = [];
  if (product) {
    candidates.push(product);
    if (last4) candidates.push(`${product} · ${last4}`);
  }
  if (institution) {
    if (last4) candidates.push(`${institution} · ${last4}`);
    candidates.push(`${institution} · cash`);
  }
  return candidates.some((name) => name.trim().toLowerCase() === current);
}

/**
 * Next stored name for an untouched AIS default, or null when the captain
 * already named the row or the compact tail is already in place.
 */
export function refreshAisCaptainAccountName(input: {
  currentName: string;
  displayName?: string | null;
  institutionName?: string | null;
  institutionId?: string | null;
  iban?: string | null;
  ibanMasked?: string | null;
  ownerLabel?: string | null;
  takenNames?: readonly string[];
}): string | null {
  if (!aisCaptainAccountNameIsAuto(input)) return null;
  const next = buildAisCaptainAccountName({
    displayName: input.displayName,
    institutionName: input.institutionName,
    institutionId: input.institutionId,
    iban: input.iban,
    ibanMasked: input.ibanMasked,
    ownerLabel: input.ownerLabel,
    takenNames: input.takenNames,
  });
  if (next.trim().toLowerCase() === input.currentName.trim().toLowerCase()) {
    return null;
  }
  return next;
}

const INSTITUTION_LOGO_MAX = 500;

/** Map-sheet title: product name · kind · masked IBAN. */
export function formatBankAisRemoteLabel(input: {
  displayName?: string | null;
  kindLabel?: string | null;
  ibanMasked?: string | null;
  institutionName?: string | null;
}): string {
  const heading = formatBankAisRemoteHeading(input);
  if (heading.meta) return `${heading.title} · ${heading.meta}`;
  return heading.title;
}

/**
 * Title + meta for the assign sheet — product stays the heading;
 * kind and masked IBAN sit on the second line so same-IBAN remotes differ.
 */
export function formatBankAisRemoteHeading(input: {
  displayName?: string | null;
  kindLabel?: string | null;
  ibanMasked?: string | null;
  institutionName?: string | null;
  holderName?: string | null;
  /** When the sheet already grouped by Inhaber, omit the name from row meta. */
  includeHolder?: boolean;
}): { title: string; meta: string | null } {
  const product = usableAisDisplayName(input.displayName);
  const kind = input.kindLabel?.trim() || null;
  const iban = input.ibanMasked?.trim() || null;
  const holder =
    input.includeHolder === false
      ? null
      : usableAisOwnerLabel(input.holderName);
  const institution = input.institutionName?.trim() || "";
  const title = product || kind || institution;
  const metaParts: string[] = [];
  if (kind && product) metaParts.push(kind);
  if (iban) metaParts.push(iban);
  if (holder) metaParts.push(holder);
  return {
    title,
    meta: metaParts.length > 0 ? metaParts.join(" · ") : null,
  };
}

const HOLDER_NOISE = new Set(["und", "and", "u", "et"]);

/** Significant name tokens — order-free, ignores commas. */
export function bankAisHolderTokens(raw: string | null | undefined): string[] {
  const label = usableAisOwnerLabel(raw);
  if (!label) return [];
  return label
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/[,.;]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !HOLDER_NOISE.has(token));
}

/** Display an Inhaber heading — sentence case when the bank sent ALL CAPS. */
export function formatAisHolderHeading(
  raw: string | null | undefined,
): string | null {
  const label = usableAisOwnerLabel(raw);
  if (!label) return null;
  const letters = label.replace(/[^\p{L}]/gu, "");
  if (
    letters.length === 0 ||
    letters !== letters.toLocaleUpperCase() ||
    letters === letters.toLocaleLowerCase()
  ) {
    return label;
  }
  return label.replace(/\p{L}[\p{L}'’-]*/gu, (word) => {
    const [first = "", ...rest] = [...word];
    return `${first.toLocaleUpperCase()}${rest.join("").toLocaleLowerCase()}`;
  });
}

/** Case-insensitive Inhaber key. Empty when the bank sent no holder. */
export function bankAisHolderMatchKey(raw: string | null | undefined): string {
  const tokens = bankAisHolderTokens(raw);
  if (tokens.length === 0) return "";
  return [...tokens].sort((a, b) => a.localeCompare(b)).join(" ");
}

/** Same person, different order: "Nina Beispiel" vs "Beispiel, Nina". */
export function bankAisHoldersSameName(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const a = bankAisHolderMatchKey(left);
  const b = bankAisHolderMatchKey(right);
  return Boolean(a) && a === b;
}

/**
 * Self-inference only: given name "Nina" vs "Nina Beispiel".
 * A shared surname ("Beispiel" vs "Nina Beispiel") is not the same person — family
 * banking / Vollmacht feeds often list both spouses.
 * Do not use for IBAN auto-link — a short given name must not steal a Vollmacht row.
 */
export function bankAisHoldersLikelySamePerson(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  if (bankAisHoldersSameName(left, right)) return true;
  const a = bankAisHolderTokens(left);
  const b = bankAisHolderTokens(right);
  if (a.length === 0 || b.length === 0) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.length - short.length !== 1) return false;
  if (!short.every((token) => long.includes(token))) return false;
  const first = long[0];
  const last = long[long.length - 1];
  // Surname-only ("Beispiel" ⊂ "Nina Beispiel") must not match the spouse.
  if (short.length === 1 && short[0] === last && short[0] !== first) {
    return false;
  }
  return true;
}

function holderKeyMatchesSet(
  raw: string | null | undefined,
  keys: ReadonlySet<string>,
  likely: boolean,
): boolean {
  const key = bankAisHolderMatchKey(raw);
  if (!key) return false;
  if (keys.has(key)) return true;
  for (const item of keys) {
    if (bankAisHoldersSameName(item, raw)) return true;
    if (likely && bankAisHoldersLikelySamePerson(item, raw)) return true;
  }
  return false;
}

/**
 * Auto-link only when the remote Inhaber matches the Westara row.
 * A named Vollmacht remote must not land on an unlabeled personal cash row.
 */
export function bankAisHoldersAllowAutoLink(
  remoteHolder: string | null | undefined,
  accountOwner: string | null | undefined,
): boolean {
  const remote = bankAisHolderMatchKey(remoteHolder);
  if (!remote) return true;
  const account = bankAisHolderMatchKey(accountOwner);
  if (!account) return false;
  return bankAisHoldersSameName(remoteHolder, accountOwner);
}

/** Gemeinschaftskonto — two names, not Vollmacht. */
export function bankAisHolderLooksJoint(
  raw: string | null | undefined,
): boolean {
  const name = usableAisOwnerLabel(raw);
  if (!name) return false;
  return /\s\/\s/.test(name) || /\s\|\s/.test(name) || /\sund\s/i.test(name);
}

export type BankAisHolderRelation = "self" | "household" | "other" | "unknown";

export function bankAisHolderRelation(input: {
  holder: string | null | undefined;
  selfKeys: ReadonlySet<string>;
  householdKeys: ReadonlySet<string>;
}): BankAisHolderRelation {
  const key = bankAisHolderMatchKey(input.holder);
  if (!key) return "unknown";
  if (holderKeyMatchesSet(input.holder, input.selfKeys, true)) return "self";
  if (bankAisHolderLooksJoint(input.holder)) return "household";
  if (holderKeyMatchesSet(input.holder, input.householdKeys, true)) {
    return "household";
  }
  return "other";
}

function uniqueHolderLabels(
  raws: readonly (string | null | undefined)[],
): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const raw of raws) {
    const label = usableAisOwnerLabel(raw);
    if (!label) continue;
    const key = bankAisHolderMatchKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    labels.push(label);
  }
  return labels;
}

function addHolderIdentity(keys: Set<string>, raw: string): void {
  const key = bankAisHolderMatchKey(raw);
  if (!key) return;
  keys.add(key);
  keys.add(raw);
}

/**
 * Own = the connecting captain, not whoever has more products on the feed.
 * Majority Inhaber is not identity — a Vollmacht login often lists the spouse first.
 * Keep original spellings in the set — sorted match keys would treat "Nina"
 * as the surname of "beispiel nina".
 */
export function bankAisInferSelfHolderKeys(input: {
  remoteHolders: readonly (string | null | undefined)[];
  accountOwners: readonly (string | null | undefined)[];
  /** Profile / session name of the captain who authenticated at the bank. */
  actorHolders?: readonly (string | null | undefined)[];
}): { selfKeys: Set<string>; householdKeys: Set<string> } {
  const accountLabels = uniqueHolderLabels(input.accountOwners);
  const actorLabels = uniqueHolderLabels(input.actorHolders ?? []);
  const remoteLabels = uniqueHolderLabels(input.remoteHolders);
  const selfKeys = new Set<string>();

  const absorbMatches = (candidates: readonly string[]) => {
    for (const candidate of candidates) {
      for (const remote of remoteLabels) {
        if (bankAisHoldersLikelySamePerson(candidate, remote)) {
          addHolderIdentity(selfKeys, candidate);
          addHolderIdentity(selfKeys, remote);
        }
      }
    }
  };

  absorbMatches(actorLabels);
  for (const account of accountLabels) {
    if (
      actorLabels.some((actor) =>
        bankAisHoldersLikelySamePerson(actor, account),
      ) ||
      holderKeyMatchesSet(account, selfKeys, true)
    ) {
      addHolderIdentity(selfKeys, account);
    }
  }

  if (selfKeys.size === 0 && accountLabels.length === 1) {
    absorbMatches(accountLabels);
  }

  if (selfKeys.size === 0 && remoteLabels.length === 1 && remoteLabels[0]) {
    addHolderIdentity(selfKeys, remoteLabels[0]);
  }

  const householdKeys = new Set<string>();
  for (const account of accountLabels) {
    if (!holderKeyMatchesSet(account, selfKeys, true)) {
      addHolderIdentity(householdKeys, account);
    }
  }
  return { selfKeys, householdKeys };
}

export type BankAisHolderGroup<T> = {
  key: string;
  label: string | null;
  relation: BankAisHolderRelation;
  rows: T[];
};

export function groupBankAisRemotesByHolder<
  T extends { remoteHolderName?: string | null },
>(
  remotes: readonly T[],
  keys: { selfKeys: ReadonlySet<string>; householdKeys: ReadonlySet<string> },
): BankAisHolderGroup<T>[] {
  const buckets = new Map<string, BankAisHolderGroup<T>>();
  const order: string[] = [];
  for (const row of remotes) {
    const label = usableAisOwnerLabel(row.remoteHolderName);
    const rawKey = bankAisHolderMatchKey(label);
    let match = rawKey;
    if (rawKey) {
      for (const self of keys.selfKeys) {
        if (bankAisHoldersLikelySamePerson(self, label ?? rawKey)) {
          match = self;
          break;
        }
      }
    }
    const existing = buckets.get(match);
    if (existing) {
      existing.rows.push(row);
      continue;
    }
    buckets.set(match, {
      key: label ?? "",
      label,
      relation: bankAisHolderRelation({
        holder: label,
        selfKeys: keys.selfKeys,
        householdKeys: keys.householdKeys,
      }),
      rows: [row],
    });
    order.push(match);
  }
  const rank = (relation: BankAisHolderRelation): number => {
    if (relation === "self") return 0;
    if (relation === "unknown") return 1;
    if (relation === "household") return 2;
    return 3;
  };
  return order
    .map((match) => buckets.get(match))
    .filter((group): group is BankAisHolderGroup<T> => Boolean(group))
    .sort((a, b) => {
      const byRel = rank(a.relation) - rank(b.relation);
      if (byRel !== 0) return byRel;
      return (a.label ?? "").localeCompare(b.label ?? "", undefined, {
        sensitivity: "base",
      });
    });
}

/** HTTPS institution marks only — never persist data: or relative paths. */
export function sanitizeInstitutionLogoUrl(
  raw: string | null | undefined,
): string | null {
  const value = raw?.trim() ?? "";
  if (!value || value.length > INSTITUTION_LOGO_MAX) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

const LOCAL_INSTITUTION_MARK =
  /^\/institutions\/[A-Za-z0-9][A-Za-z0-9._-]*\.(svg|png|webp)$/;

/** Same-origin picker marks (e.g. `/institutions/etoro-mark.png`). */
export function sanitizeLocalInstitutionMark(
  raw: string | null | undefined,
): string | null {
  const value = raw?.trim() ?? "";
  if (!value || value.length > INSTITUTION_LOGO_MAX) return null;
  return LOCAL_INSTITUTION_MARK.test(value) ? value : null;
}

/** Display gate — HTTPS AIS marks or a local `/institutions/` file. */
export function institutionLogoDisplayUrl(
  raw: string | null | undefined,
  institutionName?: string | null,
): string | null {
  const canonical = canonicalInstitutionLogo(raw, institutionName);
  return (
    sanitizeInstitutionLogoUrl(canonical) ??
    sanitizeLocalInstitutionMark(canonical)
  );
}
