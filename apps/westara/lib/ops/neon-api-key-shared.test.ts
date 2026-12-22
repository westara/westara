import { describe, expect, it } from "vitest";

import {
  consumptionErrorLooksLikeHeaderByteString,
  isByteStringSafe,
  NEON_API_KEY_BYTESTRING_HINT,
  NEON_API_KEY_UNUSABLE_MESSAGE,
  neonBearerAuthorization,
  neonConsumptionErrorTipDetail,
  requireNeonApiKey,
  sanitizeNeonApiKey,
  sanitizeNeonLatin1,
} from "./neon-api-key-shared";

describe("sanitizeNeonApiKey", () => {
  it("returns empty for null, undefined, and blank", () => {
    expect(sanitizeNeonApiKey(null)).toBe("");
    expect(sanitizeNeonApiKey(undefined)).toBe("");
    expect(sanitizeNeonApiKey("")).toBe("");
    expect(sanitizeNeonApiKey("   ")).toBe("");
  });

  it("trims whitespace and strips newlines", () => {
    expect(sanitizeNeonApiKey("  napi_abc\nxyz\r\n  ")).toBe("napi_abcxyz");
  });

  it("strips arrows and smart quotes (code points > 255)", () => {
    expect(sanitizeNeonApiKey("napi_ab→cd")).toBe("napi_abcd");
    expect(sanitizeNeonApiKey("\u201Cnapi_abc\u201D")).toBe("napi_abc");
    expect(sanitizeNeonApiKey("napi_\u2018key\u2019")).toBe("napi_key");
  });

  it("returns empty when only non-ASCII remains", () => {
    expect(sanitizeNeonApiKey("→→")).toBe("");
    expect(sanitizeNeonApiKey("\u201C\u201D")).toBe("");
  });

  it("keeps valid Base64 / URL-safe keys", () => {
    const key = "napi_AZaz09-_=+/.";
    expect(sanitizeNeonApiKey(key)).toBe(key);
    expect(sanitizeNeonApiKey(`  ${key}  `)).toBe(key);
  });
});

describe("sanitizeNeonLatin1", () => {
  it("sanitizes org / project ids the same way", () => {
    expect(sanitizeNeonLatin1(" org-123 \n")).toBe("org-123");
    expect(sanitizeNeonLatin1("proj→ect")).toBe("project");
  });
});

describe("requireNeonApiKey / Authorization", () => {
  it("returns the sanitized key", () => {
    expect(requireNeonApiKey("  napi_ok\n  ")).toBe("napi_ok");
    expect(neonBearerAuthorization("napi_ok")).toBe("Bearer napi_ok");
  });

  it("throws when missing or only non-ASCII", () => {
    expect(() => requireNeonApiKey(undefined)).toThrow(
      NEON_API_KEY_UNUSABLE_MESSAGE,
    );
    expect(() => requireNeonApiKey("→")).toThrow(NEON_API_KEY_UNUSABLE_MESSAGE);
    expect(() => neonBearerAuthorization("")).toThrow(
      NEON_API_KEY_UNUSABLE_MESSAGE,
    );
  });

  it("is ByteString-safe after sanitize", () => {
    const cleaned = sanitizeNeonApiKey("napi_ab→cd");
    expect(isByteStringSafe(cleaned)).toBe(true);
    expect(cleaned.charCodeAt(0)).toBeLessThanOrEqual(255);
  });
});

describe("consumption ByteString tip hint", () => {
  it("detects undici ByteString header errors", () => {
    const undici =
      "Cannot convert argument to a ByteString because the character at index 229 has a value of 8594 (→) which is greater than 255";
    expect(consumptionErrorLooksLikeHeaderByteString(undici)).toBe(true);
    expect(neonConsumptionErrorTipDetail(undici)).toContain(
      NEON_API_KEY_BYTESTRING_HINT,
    );
  });

  it("leaves unrelated API errors unchanged", () => {
    expect(neonConsumptionErrorTipDetail("Neon API 403: forbidden")).toBe(
      "Neon API 403: forbidden",
    );
  });
});
