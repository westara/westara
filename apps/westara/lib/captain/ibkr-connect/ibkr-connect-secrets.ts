import "server-only";

/**
 * Strict at-rest encryption for IBKR Flex tokens.
 * Never stores or loads plaintext — INTEGRATION_SECRETS_KEY is required always.
 */

import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  integrationSecretsEncryptionEnabled,
} from "@/lib/crypto/integration-secrets";

export const IBKR_CONNECT_SECRET_PREFIX = "enc:v1:";

export function isIbkrConnectEncryptedBlob(
  value: string | null | undefined,
): boolean {
  return (
    typeof value === "string" && value.startsWith(IBKR_CONNECT_SECRET_PREFIX)
  );
}

export function requireIbkrConnectEncryptionOrThrow(): void {
  if (!integrationSecretsEncryptionEnabled()) {
    throw new Error("ENCRYPTION_REQUIRED");
  }
}

export function encryptIbkrConnectSecret(plaintext: string): string {
  requireIbkrConnectEncryptionOrThrow();
  const trimmed = plaintext.trim();
  if (!trimmed) throw new Error("ENCRYPT_FAILED");

  const encrypted = encryptIntegrationSecret(trimmed);
  if (!encrypted || !isIbkrConnectEncryptedBlob(encrypted)) {
    throw new Error("ENCRYPT_FAILED");
  }
  if (encrypted === trimmed) throw new Error("ENCRYPT_FAILED");
  return encrypted;
}

export function decryptIbkrConnectSecret(stored: string): string {
  requireIbkrConnectEncryptionOrThrow();
  if (!isIbkrConnectEncryptedBlob(stored)) {
    throw new Error("PLAINTEXT_SECRET_REFUSED");
  }
  const plain = decryptIntegrationSecret(stored);
  if (!plain?.trim()) throw new Error("DECRYPT_FAILED");
  return plain.trim();
}
