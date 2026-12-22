/**
 * Pure Neon env sanitizers — keep Authorization / query values ByteString-safe.
 * undici/Node fetch rejects header values with code points > 255.
 */

/** Operator-clear when the key is missing or only non-ASCII after sanitize. */
export const NEON_API_KEY_UNUSABLE_MESSAGE =
  "NEON_API_KEY is missing or contains only non-ASCII characters. Recreate a clean API key in Neon Console → Account settings → API keys and re-paste (plain text).";

export const NEON_API_KEY_BYTESTRING_HINT =
  "Likely non-ASCII characters in NEON_API_KEY — recreate the key in Neon Console and re-paste as plain text.";

/** True when every code unit is ≤ 255 (Latin-1 / ByteString). */
export function isByteStringSafe(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 255) return false;
  }
  return true;
}

/**
 * Strip to Latin-1 / ByteString-safe. Returns empty string if nothing usable remains.
 */
export function sanitizeNeonLatin1(raw: string | undefined | null): string {
  if (raw == null) return "";
  const trimmed = raw.trim().replace(/\r?\n/g, "");
  let out = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed.charCodeAt(i) <= 255) out += trimmed[i];
  }
  return out;
}

/** Strip to Latin-1 / ByteString-safe. Returns empty string if nothing usable remains. */
export function sanitizeNeonApiKey(raw: string | undefined | null): string {
  return sanitizeNeonLatin1(raw);
}

/** Throw if the value cannot be placed in `Authorization: Bearer …`. */
export function requireNeonApiKey(raw: string | undefined | null): string {
  const apiKey = sanitizeNeonApiKey(raw);
  if (!apiKey || !isByteStringSafe(apiKey)) {
    throw new Error(NEON_API_KEY_UNUSABLE_MESSAGE);
  }
  return apiKey;
}

export function neonBearerAuthorization(
  raw: string | undefined | null,
): string {
  return `Bearer ${requireNeonApiKey(raw)}`;
}

export function consumptionErrorLooksLikeHeaderByteString(
  message: string,
): boolean {
  return /bytestring|non-ascii|non ascii|character at index|greater than 255|\bheader\b/i.test(
    message,
  );
}

/** Tip detail: keep the API error, append a recreate-key hint for ByteString failures. */
export function neonConsumptionErrorTipDetail(error: string): string {
  if (!consumptionErrorLooksLikeHeaderByteString(error)) return error;
  if (error.includes(NEON_API_KEY_BYTESTRING_HINT)) return error;
  return `${error} ${NEON_API_KEY_BYTESTRING_HINT}`;
}
