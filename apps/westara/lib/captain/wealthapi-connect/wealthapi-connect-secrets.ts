import "server-only";

/**
 * Strict at-rest encryption for WealthAPI refresh tokens.
 * Never stores or loads plaintext — INTEGRATION_SECRETS_KEY is required always.
 */

import { createHmac } from "node:crypto";
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  integrationSecretsEncryptionEnabled,
} from "@/lib/crypto/integration-secrets";

export const WEALTHAPI_CONNECT_SECRET_PREFIX = "enc:v1:";

export function isWealthapiConnectEncryptedBlob(
  value: string | null | undefined,
): boolean {
  return (
    typeof value === "string" &&
    value.startsWith(WEALTHAPI_CONNECT_SECRET_PREFIX)
  );
}

export function requireWealthapiConnectEncryptionOrThrow(): void {
  if (!integrationSecretsEncryptionEnabled()) {
    throw new Error("ENCRYPTION_REQUIRED");
  }
}

export function encryptWealthapiConnectSecret(plaintext: string): string {
  requireWealthapiConnectEncryptionOrThrow();
  const trimmed = plaintext.trim();
  if (!trimmed) throw new Error("ENCRYPT_FAILED");

  const encrypted = encryptIntegrationSecret(trimmed);
  if (!encrypted || !isWealthapiConnectEncryptedBlob(encrypted)) {
    throw new Error("ENCRYPT_FAILED");
  }
  if (encrypted === trimmed) throw new Error("ENCRYPT_FAILED");
  return encrypted;
}

export function decryptWealthapiConnectSecret(stored: string): string {
  requireWealthapiConnectEncryptionOrThrow();
  if (!isWealthapiConnectEncryptedBlob(stored)) {
    throw new Error("PLAINTEXT_SECRET_REFUSED");
  }
  const plain = decryptIntegrationSecret(stored);
  if (!plain?.trim()) throw new Error("DECRYPT_FAILED");
  return plain.trim();
}

/** Reconstructable mandator-user password — not stored. */
export function wealthapiDerivedUserPassword(westaraUserId: string): string {
  requireWealthapiConnectEncryptionOrThrow();
  const pepper = process.env.INTEGRATION_SECRETS_KEY?.trim() ?? "";
  if (!pepper) throw new Error("ENCRYPTION_REQUIRED");
  return createHmac("sha256", pepper)
    .update(`wealthapi-user:${westaraUserId}`)
    .digest("base64url")
    .slice(0, 32);
}

export function wealthapiVendorEmail(westaraUserId: string): string {
  const compact = westaraUserId.replace(/-/g, "").slice(0, 32);
  return `wa.${compact}@users.westara.internal`;
}
