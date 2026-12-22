import "server-only";

/**
 * Strict at-rest encryption for Bitcoin watch-only secrets (zpub + custom Esplora URL).
 * Never stores or loads plaintext — INTEGRATION_SECRETS_KEY is required always.
 */

import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  integrationSecretsEncryptionEnabled,
} from "@/lib/crypto/integration-secrets";

export const BTC_WATCH_SECRET_PREFIX = "enc:v1:";

export function isBtcWatchEncryptedBlob(
  value: string | null | undefined,
): boolean {
  return typeof value === "string" && value.startsWith(BTC_WATCH_SECRET_PREFIX);
}

/** Fail closed: watch-only never runs without encryption key. */
export function requireBtcWatchEncryptionOrThrow(): void {
  if (!integrationSecretsEncryptionEnabled()) {
    throw new Error("ENCRYPTION_REQUIRED");
  }
}

/**
 * Encrypt a zpub (normalized xpub form) or custom Esplora base URL for DB storage.
 * Always produces `enc:v1:…` — never returns plaintext.
 */
export function encryptBtcWatchSecret(plaintext: string): string {
  requireBtcWatchEncryptionOrThrow();
  const trimmed = plaintext.trim();
  if (!trimmed) throw new Error("ENCRYPT_FAILED");

  const encrypted = encryptIntegrationSecret(trimmed);
  if (!encrypted || !isBtcWatchEncryptedBlob(encrypted)) {
    // encryptIntegrationSecret can passthrough plaintext when key missing —
    // we already require the key, so this is a hard failure.
    throw new Error("ENCRYPT_FAILED");
  }
  // Defense in depth: refuse if encryptor returned the raw zpub/xpub/url
  if (
    encrypted === trimmed ||
    encrypted.startsWith("xpub") ||
    encrypted.startsWith("ypub") ||
    encrypted.startsWith("zpub") ||
    encrypted.startsWith("http")
  ) {
    throw new Error("ENCRYPT_FAILED");
  }
  return encrypted;
}

/**
 * Decrypt a stored blob. Refuses legacy plaintext rows (no passthrough).
 */
export function decryptBtcWatchSecret(stored: string): string {
  requireBtcWatchEncryptionOrThrow();
  if (!isBtcWatchEncryptedBlob(stored)) {
    throw new Error("PLAINTEXT_SECRET_REFUSED");
  }
  const plain = decryptIntegrationSecret(stored);
  if (!plain?.trim()) throw new Error("DECRYPT_FAILED");
  return plain.trim();
}
