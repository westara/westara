import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ENC_PREFIX = "enc:v1:";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Columns in user_settings that hold third-party credentials. */
export const INTEGRATION_SECRET_FIELDS = [
  "xaiApiKey",
  "polygonApiKey",
  "finnhubApiKey",
  "coingeckoApiKey",
] as const;

export type IntegrationSecretField = (typeof INTEGRATION_SECRET_FIELDS)[number];

function encryptionKey(): Buffer | null {
  const raw = process.env.INTEGRATION_SECRETS_KEY?.trim();
  if (!raw) return null;
  const buf = Buffer.from(raw, raw.length === 64 ? "hex" : "base64");
  if (buf.length !== 32) {
    throw new Error(
      "INTEGRATION_SECRETS_KEY must decode to 32 bytes (use: openssl rand -base64 32)",
    );
  }
  return buf;
}

export function integrationSecretsEncryptionEnabled(): boolean {
  return encryptionKey() !== null;
}

/** Encrypt a user integration secret for storage. Plaintext passthrough when key unset (dev). */
export function encryptIntegrationSecret(
  plaintext: string | null | undefined,
): string | null {
  const value = plaintext?.trim() || null;
  if (!value) return null;
  if (value.startsWith(ENC_PREFIX)) return value;

  const key = encryptionKey();
  if (!key) return value;

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_BYTES,
  });
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  const payload = Buffer.concat([iv, tag, encrypted]).toString("base64");
  return `${ENC_PREFIX}${payload}`;
}

/** Decrypt a stored secret. Legacy plaintext values pass through unchanged. */
export function decryptIntegrationSecret(
  stored: string | null | undefined,
): string | null {
  const value = stored?.trim() || null;
  if (!value) return null;
  if (!value.startsWith(ENC_PREFIX)) return value;

  const key = encryptionKey();
  if (!key) {
    throw new Error(
      "INTEGRATION_SECRETS_KEY is required to decrypt stored integration secrets",
    );
  }

  const raw = Buffer.from(value.slice(ENC_PREFIX.length), "base64");
  if (raw.length < IV_BYTES + TAG_BYTES) {
    throw new Error("INTEGRATION_SECRET_INVALID");
  }
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = raw.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_BYTES,
  });
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
