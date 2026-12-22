/**
 * Household book envelope primitives (AES-256-GCM).
 * Book KEK is BOOK_SECRETS_KEY — never INTEGRATION_SECRETS_KEY
 * (rotating broker keys must not re-wrap household DEKs).
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const BOOK_FIELD_PREFIX = "enc:book:v1:";
export const BOOK_DEK_WRAP_PREFIX = "wrap:book:v1:";

const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export function parseBookAesKey(raw: string | null | undefined): Buffer | null {
  const value = raw?.trim() || null;
  if (!value) return null;
  const buf = Buffer.from(value, value.length === 64 ? "hex" : "base64");
  if (buf.length !== KEY_BYTES) {
    throw new Error(
      "BOOK_SECRETS_KEY must decode to 32 bytes (use: openssl rand -base64 32)",
    );
  }
  return buf;
}

export function resolveBookSecretsKey(
  raw = process.env.BOOK_SECRETS_KEY,
): Buffer | null {
  return parseBookAesKey(raw);
}

/** Current KEK, then `BOOK_SECRETS_KEY_PREVIOUS` when it is set and different. */
export function configuredBookKeks(
  current = process.env.BOOK_SECRETS_KEY,
  previous = process.env.BOOK_SECRETS_KEY_PREVIOUS,
): Buffer[] {
  const primary = parseBookAesKey(current);
  const prior = parseBookAesKey(previous);
  if (!primary && !prior) return [];
  if (primary && prior && primary.equals(prior)) return [primary];
  return [primary, prior].filter((key): key is Buffer => key !== null);
}

export function bookEnvelopeEnabled(): boolean {
  return resolveBookSecretsKey() !== null;
}

export function isBookFieldCiphertext(
  value: string | null | undefined,
): boolean {
  return Boolean(value?.startsWith(BOOK_FIELD_PREFIX));
}

export function mintBookDek(): Buffer {
  return randomBytes(KEY_BYTES);
}

function aadBuffer(aad: string): Buffer {
  return Buffer.from(aad, "utf8");
}

function pack(iv: Buffer, tag: Buffer, ciphertext: Buffer): string {
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

function gcmOptions(): { authTagLength: number } {
  return { authTagLength: TAG_BYTES };
}

function unpack(
  payload: string,
  invalidCode: string,
): {
  iv: Buffer;
  tag: Buffer;
  ciphertext: Buffer;
} {
  const raw = Buffer.from(payload, "base64");
  if (raw.length < IV_BYTES + TAG_BYTES) {
    throw new Error(invalidCode);
  }
  return {
    iv: raw.subarray(0, IV_BYTES),
    tag: raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES),
    ciphertext: raw.subarray(IV_BYTES + TAG_BYTES),
  };
}

export function wrapBookDek(
  dek: Buffer,
  kek: Buffer,
  householdId: string,
): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", kek, iv, gcmOptions());
  cipher.setAAD(aadBuffer(householdId));
  const encrypted = Buffer.concat([cipher.update(dek), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${BOOK_DEK_WRAP_PREFIX}${pack(iv, tag, encrypted)}`;
}

export function unwrapBookDekWithConfiguredKeys(
  wrapped: string,
  householdId: string,
): Buffer {
  const keys = configuredBookKeks();
  if (keys.length === 0) {
    throw new Error(
      "BOOK_SECRETS_KEY must decode to 32 bytes (use: openssl rand -base64 32)",
    );
  }
  let lastError: unknown;
  for (const kek of keys) {
    try {
      return unwrapBookDek(wrapped, kek, householdId);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("BOOK_DEK_WRAP_INVALID");
}

export type BookDekRewrapPlan =
  | { status: "empty" }
  | { status: "current" }
  | { status: "rewrapped"; wrapped: string }
  | { status: "failed" };

/**
 * Move one wrapped DEK from the previous KEK onto the current KEK.
 * Field ciphertext is not involved — it stays under the same DEK.
 */
export function planBookDekRewrap(
  wrapped: string | null | undefined,
  householdId: string,
  currentKek: Buffer,
  previousKek: Buffer,
): BookDekRewrapPlan {
  const value = wrapped?.trim() || null;
  if (!value) return { status: "empty" };
  if (currentKek.equals(previousKek)) {
    throw new Error(
      "BOOK_SECRETS_KEY and BOOK_SECRETS_KEY_PREVIOUS must differ",
    );
  }
  try {
    unwrapBookDek(value, currentKek, householdId);
    return { status: "current" };
  } catch {
    // Still on the previous KEK, or not a book wrap.
  }
  try {
    const dek = unwrapBookDek(value, previousKek, householdId);
    return {
      status: "rewrapped",
      wrapped: wrapBookDek(dek, currentKek, householdId),
    };
  } catch {
    return { status: "failed" };
  }
}

export function unwrapBookDek(
  wrapped: string,
  kek: Buffer,
  householdId: string,
): Buffer {
  if (!wrapped.startsWith(BOOK_DEK_WRAP_PREFIX)) {
    throw new Error("BOOK_DEK_WRAP_INVALID");
  }
  const { iv, tag, ciphertext } = unpack(
    wrapped.slice(BOOK_DEK_WRAP_PREFIX.length),
    "BOOK_DEK_WRAP_INVALID",
  );
  const decipher = createDecipheriv("aes-256-gcm", kek, iv, gcmOptions());
  decipher.setAAD(aadBuffer(householdId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function encryptBookField(
  plaintext: string,
  dek: Buffer,
  householdId: string,
): string {
  if (plaintext.startsWith(BOOK_FIELD_PREFIX)) return plaintext;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", dek, iv, gcmOptions());
  cipher.setAAD(aadBuffer(householdId));
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${BOOK_FIELD_PREFIX}${pack(iv, tag, encrypted)}`;
}

/**
 * Move one sealed field from one household DEK onto another.
 * Plaintext passes through. Same household returns the stored value.
 * Throws when ciphertext does not authenticate under `fromHouseholdId`.
 */
export function rekeyBookField(
  stored: string | null | undefined,
  fromDek: Buffer,
  fromHouseholdId: string,
  toDek: Buffer,
  toHouseholdId: string,
): string | null {
  const value = stored?.trim() || null;
  if (!value) return null;
  if (!isBookFieldCiphertext(value)) return value;
  if (fromHouseholdId === toHouseholdId) return value;
  const plain = decryptBookField(value, fromDek, fromHouseholdId);
  return encryptBookField(plain, toDek, toHouseholdId);
}

export function decryptBookField(
  stored: string,
  dek: Buffer,
  householdId: string,
): string {
  if (!stored.startsWith(BOOK_FIELD_PREFIX)) return stored;
  const { iv, tag, ciphertext } = unpack(
    stored.slice(BOOK_FIELD_PREFIX.length),
    "BOOK_FIELD_INVALID",
  );
  const decipher = createDecipheriv("aes-256-gcm", dek, iv, gcmOptions());
  decipher.setAAD(aadBuffer(householdId));
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

/**
 * Dual-read: ciphertext decrypts; leftover plaintext passes through.
 * Wrong KEK / AAD / missing DEK returns null — never throw into RSC.
 */
export function revealBookField(
  stored: string | null | undefined,
  dek: Buffer | null,
  householdId: string,
): string | null {
  const value = stored?.trim() || null;
  if (!value) return null;
  if (!isBookFieldCiphertext(value)) return value;
  if (!dek) return null;
  try {
    return decryptBookField(value, dek, householdId);
  } catch {
    return null;
  }
}
