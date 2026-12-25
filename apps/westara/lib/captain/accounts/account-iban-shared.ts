/**
 * Client-safe IBAN normalize / mask helpers for account identity.
 * Format validation is structural (not full bank registry).
 */

import { repairReplacementChars } from "@/lib/captain/import/import-text-encoding-shared";

const IBAN_MIN = 15;
const IBAN_MAX = 34;

/** Strip spaces/dashes and uppercase. Returns null when empty. */
export function normalizeIban(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const cleaned = raw.replace(/[\s-]+/g, "").toUpperCase();
  return cleaned.length > 0 ? cleaned.slice(0, IBAN_MAX) : null;
}

/**
 * Lightweight IBAN shape check: 2-letter country + 2 check digits + BBAN.
 * Full mod-97 is applied when length is in range.
 */
export function isValidIbanFormat(raw: string | null | undefined): boolean {
  const iban = normalizeIban(raw);
  if (!iban) return false;
  if (iban.length < IBAN_MIN || iban.length > IBAN_MAX) return false;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false;
  return ibanMod97Valid(iban);
}

/**
 * Both sides carry a valid full IBAN and they are the same account.
 * Last-4 only (account_statements, Open Banking labels) never matches here.
 * The stored side is `accounts.iban`, which only the server reads: the
 * settings DTO sends `iban: null` to the browser on purpose.
 */
export function bankImportFullIbanMatches(
  fileIban: string | null | undefined,
  accountIban: string | null | undefined,
): boolean {
  if (!isValidIbanFormat(fileIban) || !isValidIbanFormat(accountIban)) {
    return false;
  }
  return normalizeIban(fileIban) === normalizeIban(accountIban);
}

/**
 * Ids of the accounts whose stored full IBAN equals the file's full IBAN.
 * A legacy, last-4-only or empty `iban` never matches. Server side only.
 */
export function fullIbanMatchAccountIds(
  fileIban: string | null | undefined,
  rows: readonly { id: string; iban: string | null | undefined }[],
): string[] {
  if (!isValidIbanFormat(fileIban)) return [];
  return rows
    .filter((row) => bankImportFullIbanMatches(fileIban, row.iban))
    .map((row) => row.id);
}

/** ISO 13616 mod-97 check. */
export function ibanMod97Valid(iban: string): boolean {
  const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`;
  let expanded = "";
  for (const ch of rearranged) {
    if (ch >= "A" && ch <= "Z") {
      expanded += String(ch.charCodeAt(0) - 55);
    } else {
      expanded += ch;
    }
  }
  // Modular arithmetic on large number without BigInt dependency issues
  let remainder = 0;
  for (const digit of expanded) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

export function ibanLast4(raw: string | null | undefined): string | null {
  const iban = normalizeIban(raw);
  if (!iban || iban.length < 4) return null;
  return iban.slice(-4);
}

const SEALED_FIELD_PREFIX = "enc:";
const PLAINTEXT_IBAN_SHAPE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

/**
 * Stored last-4, else the tail of a legacy plaintext IBAN. `iban` may be an
 * unrevealed sealed book value (`enc:book:v1:…`), which never yields a tail.
 * Only plaintext IBAN *shape* is required (no mod-97), so synthetic legacy
 * plaintext values still work. Literal prefix mirrors `BOOK_FIELD_PREFIX`
 * (that module pulls in `node:crypto`, so it is not client-safe).
 */
export function storedAccountIbanLast4(row: {
  ibanLast4?: string | null;
  iban?: string | null;
}): string | null {
  const stored = row.ibanLast4?.trim() || null;
  if (stored) return stored;
  const raw = row.iban?.trim();
  if (!raw || raw.toLowerCase().startsWith(SEALED_FIELD_PREFIX)) return null;
  const iban = normalizeIban(raw);
  if (!iban || iban.length < IBAN_MIN || iban.length > IBAN_MAX) return null;
  return PLAINTEXT_IBAN_SHAPE.test(iban) ? ibanLast4(iban) : null;
}

/** Calm masked form: DE89 ···· 3000 */
export function maskIban(raw: string | null | undefined): string | null {
  const iban = normalizeIban(raw);
  if (!iban) return null;
  const last = iban.slice(-4);
  const country = iban.slice(0, 4);
  return `${country} ···· ${last}`;
}

/**
 * Validate an IBAN for persistence. Returns the normalized compact IBAN plus
 * its last4. The server writes `iban` to `accounts.iban`, sealed when the
 * household book envelope is configured (see `encryptHouseholdBookField`);
 * the settings DTO never sends it to the browser.
 * Callers that keep last4 only (eToro cash, demo showcase) read `ibanLast4`.
 * Empty → null fields. Invalid non-empty → throws "INVALID_IBAN".
 * Provider and connector paths use this strict form; the account form uses
 * {@link parseManualIbanInput}, which also accepts last-four-only input.
 */
export function parseIbanForStorage(raw: string | null | undefined): {
  iban: string | null;
  ibanLast4: string | null;
} {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return { iban: null, ibanLast4: null };
  const iban = normalizeIban(trimmed);
  if (!iban || !isValidIbanFormat(iban)) {
    throw new Error("INVALID_IBAN");
  }
  return { iban, ibanLast4: ibanLast4(iban) };
}

const MANUAL_LAST4_ONLY = /^[A-Z0-9]{1,4}$/;

/**
 * IBAN typed in the account form (settings create / edit only).
 * Empty → both null. One to four letters or digits (spaces ignored, dashes
 * not) → `iban: null` plus that value uppercased as `ibanLast4`, so no full
 * IBAN is stored and an edit removes one that was stored before. A valid
 * full IBAN → same as {@link parseIbanForStorage}. Anything else throws
 * "INVALID_IBAN".
 */
export function parseManualIbanInput(raw: string | null | undefined): {
  iban: string | null;
  ibanLast4: string | null;
} {
  const compact = (raw ?? "").replace(/\s+/g, "").toUpperCase();
  if (MANUAL_LAST4_ONLY.test(compact)) {
    return { iban: null, ibanLast4: compact };
  }
  return parseIbanForStorage(raw);
}

export function normalizeInstitutionName(
  raw: string | null | undefined,
): string | null {
  const repaired = repairReplacementChars(raw?.trim().replace(/\s+/g, " "));
  const cleaned = repaired ?? "";
  if (!cleaned) return null;
  return cleaned.slice(0, 120);
}
