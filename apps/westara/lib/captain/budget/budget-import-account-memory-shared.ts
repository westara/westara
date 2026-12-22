/**
 * "This IBAN belongs to that Westara account", remembered after the user
 * confirmed an import. Client-only. Only a hash of the IBAN is kept, never the
 * number or its last 4.
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

/** Newest entries win; the oldest are dropped past this size. */
export const BANK_IMPORT_IBAN_MEMORY_MAX = 50;

/** Hash key → account id. Insertion order = age (oldest first). */
export type BankImportIbanMemory = Record<string, string>;

const HASH_PREFIX = "westara.import-iban.v1:";

function normalizeIban(value: string | null | undefined): string {
  return (value ?? "").replace(/[\s-]+/g, "").toUpperCase();
}

/** Stable key for one IBAN, or null when there is nothing to key on. */
export function bankImportIbanMemoryKey(
  iban: string | null | undefined,
): string | null {
  const normalized = normalizeIban(iban);
  if (normalized.length < 15) return null;
  const digest = sha256(new TextEncoder().encode(HASH_PREFIX + normalized));
  return bytesToHex(digest).slice(0, 32);
}

/** The remembered account id for this IBAN, or null. */
export function lookupBankImportIbanMemory(
  memory: BankImportIbanMemory | null | undefined,
  iban: string | null | undefined,
): string | null {
  const key = bankImportIbanMemoryKey(iban);
  if (!key || !memory) return null;
  const id = memory[key];
  return typeof id === "string" && id.length > 0 ? id : null;
}

/** New memory with this IBAN pointing at the account. Input is not mutated. */
export function rememberBankImportIban(
  memory: BankImportIbanMemory | null | undefined,
  iban: string | null | undefined,
  accountId: string | null | undefined,
): BankImportIbanMemory {
  const key = bankImportIbanMemoryKey(iban);
  const id = accountId?.trim() ?? "";
  const prev = memory ?? {};
  if (!key || !id) return prev;
  // Re-insert so a re-confirmed entry becomes the newest.
  const { [key]: _old, ...rest } = prev;
  const entries = Object.entries({ ...rest, [key]: id });
  return Object.fromEntries(entries.slice(-BANK_IMPORT_IBAN_MEMORY_MAX));
}
