import { createCipheriv, randomBytes } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
} from "@/lib/crypto/integration-secrets-core";

const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const originalIntegrationSecretsKey = process.env.INTEGRATION_SECRETS_KEY;

describe("integration-secrets", () => {
  afterEach(() => {
    if (originalIntegrationSecretsKey === undefined) {
      delete process.env.INTEGRATION_SECRETS_KEY;
    } else {
      process.env.INTEGRATION_SECRETS_KEY = originalIntegrationSecretsKey;
    }
  });

  it("passes through plaintext when encryption key is unset", () => {
    delete process.env.INTEGRATION_SECRETS_KEY;
    expect(encryptIntegrationSecret("polygon-live-key")).toBe(
      "polygon-live-key",
    );
    expect(decryptIntegrationSecret("polygon-live-key")).toBe(
      "polygon-live-key",
    );
  });

  it("round-trips with AES-256-GCM when key is set", () => {
    process.env.INTEGRATION_SECRETS_KEY = TEST_KEY;
    const encrypted = encryptIntegrationSecret("xai-secret-key-12345");
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(decryptIntegrationSecret(encrypted)).toBe("xai-secret-key-12345");
  });

  it("does not double-encrypt", () => {
    process.env.INTEGRATION_SECRETS_KEY = TEST_KEY;
    const once = encryptIntegrationSecret("polygon-api-token");
    const twice = encryptIntegrationSecret(once);
    expect(twice).toBe(once);
  });

  it("decrypts ciphertext sealed with Node's default 16-byte tag", () => {
    process.env.INTEGRATION_SECRETS_KEY = TEST_KEY;
    const iv = randomBytes(12);
    const cipher = createCipheriv(
      "aes-256-gcm",
      Buffer.from(TEST_KEY, "base64"),
      iv,
    );
    const body = Buffer.concat([
      cipher.update("legacy", "utf8"),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    expect(tag.length).toBe(16);
    const stored = `enc:v1:${Buffer.concat([iv, tag, body]).toString("base64")}`;
    expect(decryptIntegrationSecret(stored)).toBe("legacy");
  });

  it("rejects payloads with a truncated auth tag", () => {
    process.env.INTEGRATION_SECRETS_KEY = TEST_KEY;
    const encrypted = encryptIntegrationSecret("xai-secret-key-12345") ?? "";
    const raw = Buffer.from(encrypted.slice("enc:v1:".length), "base64");
    const truncated = `enc:v1:${raw.subarray(0, 12 + 8).toString("base64")}`;
    expect(() => decryptIntegrationSecret(truncated)).toThrow(
      "INTEGRATION_SECRET_INVALID",
    );
  });
});
