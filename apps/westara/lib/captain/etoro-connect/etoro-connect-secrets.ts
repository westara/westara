import "server-only";

/**
 * Strict at-rest encryption for eToro Read keys.
 * Never stores or loads plaintext — INTEGRATION_SECRETS_KEY is required always.
 */

import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  integrationSecretsEncryptionEnabled,
} from "@/lib/crypto/integration-secrets";

export const ETORO_CONNECT_SECRET_PREFIX = "enc:v1:";

export function isEtoroConnectEncryptedBlob(
  value: string | null | undefined,
): boolean {
  return (
    typeof value === "string" && value.startsWith(ETORO_CONNECT_SECRET_PREFIX)
  );
}

export function requireEtoroConnectEncryptionOrThrow(): void {
  if (!integrationSecretsEncryptionEnabled()) {
    throw new Error("ENCRYPTION_REQUIRED");
  }
}

export function encryptEtoroConnectSecret(plaintext: string): string {
  requireEtoroConnectEncryptionOrThrow();
  const trimmed = plaintext.trim();
  if (!trimmed) throw new Error("ENCRYPT_FAILED");

  const encrypted = encryptIntegrationSecret(trimmed);
  if (!encrypted || !isEtoroConnectEncryptedBlob(encrypted)) {
    throw new Error("ENCRYPT_FAILED");
  }
  if (encrypted === trimmed) throw new Error("ENCRYPT_FAILED");
  return encrypted;
}

export function decryptEtoroConnectSecret(stored: string): string {
  requireEtoroConnectEncryptionOrThrow();
  if (!isEtoroConnectEncryptedBlob(stored)) {
    throw new Error("PLAINTEXT_SECRET_REFUSED");
  }
  const plain = decryptIntegrationSecret(stored);
  if (!plain?.trim()) throw new Error("DECRYPT_FAILED");
  return plain.trim();
}
