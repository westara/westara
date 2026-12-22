import { maskApiKey } from "@/lib/captain/integrations/pricing-integration-shared";
import {
  decryptIntegrationSecret,
  INTEGRATION_SECRET_FIELDS,
  type IntegrationSecretField,
} from "@/lib/crypto/integration-secrets";

/**
 * Key names that must never reach a data export with a raw value
 * (Legal L-54). A `…Masked` sibling is the only allowed form.
 */
export const EXPORT_SECRET_KEY_PATTERN =
  /(api_?key|token|secret|password|recovery|cipher|encrypted)/i;

export function isExportSecretKey(key: string): boolean {
  return EXPORT_SECRET_KEY_PATTERN.test(key) && !key.endsWith("Masked");
}

type UserSettingsRow = {
  userId: string;
  updatedAt: Date;
} & Partial<Record<IntegrationSecretField, string | null>> &
  Record<string, unknown>;

type MaskedSecretFields = {
  [K in IntegrationSecretField as `${K}Masked`]: string | null;
};

/** Whole-string ciphertext or a password hash. Partial notes are left alone. */
const EXPORT_SECRET_VALUE =
  /^(?:enc:v1:|enc:book:v1:|wrap:book:v1:|\$2[aby]\$)/;

/**
 * Column names the key pattern does not catch. Compared case-insensitively.
 * A `…Masked` sibling is still allowed.
 */
const EXPORT_DENIED_KEYS = new Set([
  "passwordhash",
  "secreten",
  "codehash",
  "sessiontoken",
  "bookdekwrapped",
  "xpubencrypted",
  "tokenencrypted",
  "apikeyencrypted",
  "userkeyencrypted",
  "refreshencrypted",
  "confirmtokenhash",
  "unsubscribetokenhash",
  "refresh_token",
  "access_token",
  "id_token",
  "session_token",
  "token_hash",
]);

export function isDeniedExportKey(key: string): boolean {
  if (key.endsWith("Masked")) return false;
  if (EXPORT_DENIED_KEYS.has(key.toLowerCase())) return true;
  return isExportSecretKey(key);
}

function maskIntegrationSecret(
  _field: IntegrationSecretField,
  plain: string | null,
): string | null {
  // Tail only ("…abcd"). In-app key display keeps its own prefix.
  return maskApiKey(plain, { prefix: "" });
}

/**
 * Masks integration secrets in GDPR exports. Every column in
 * INTEGRATION_SECRET_FIELDS is dropped and replaced by `<field>Masked`, and
 * any other secret-looking key is dropped. Neither ciphertext nor plaintext
 * ever leaves; an undecryptable value masks to null.
 */
export function sanitizeSettingsForExport<T extends UserSettingsRow>(
  rows: T[],
): Array<Omit<T, IntegrationSecretField> & MaskedSecretFields> {
  const safeDecrypt = (stored: unknown): string | null => {
    if (typeof stored !== "string") return null;
    try {
      return decryptIntegrationSecret(stored);
    } catch {
      return null;
    }
  };

  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      if ((INTEGRATION_SECRET_FIELDS as readonly string[]).includes(key)) {
        continue;
      }
      if (isExportSecretKey(key)) continue;
      out[key] = value;
    }
    for (const field of INTEGRATION_SECRET_FIELDS) {
      out[`${field}Masked`] = maskIntegrationSecret(
        field,
        safeDecrypt(row[field]),
      );
    }
    return out as Omit<T, IntegrationSecretField> & MaskedSecretFields;
  });
}

function omitExportSecretValue(value: unknown): unknown {
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    return EXPORT_SECRET_VALUE.test(value) ? null : value;
  }
  if (Array.isArray(value)) return value.map(omitExportSecretValue);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (isDeniedExportKey(key)) continue;
    out[key] = omitExportSecretValue(child);
  }
  return out;
}

/** Drops secret keys and ciphertext anywhere in an export payload. */
export function omitExportSecrets<T>(value: T): T {
  return omitExportSecretValue(value) as T;
}
