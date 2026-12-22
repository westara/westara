import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  decryptBtcWatchSecret,
  encryptBtcWatchSecret,
  isBtcWatchEncryptedBlob,
  requireBtcWatchEncryptionOrThrow,
} from "@/lib/captain/btc-watch/btc-watch-secrets";

// 32-byte key as base64
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const originalKey = process.env.INTEGRATION_SECRETS_KEY;

describe("btc-watch-secrets (always encrypted)", () => {
  beforeEach(() => {
    process.env.INTEGRATION_SECRETS_KEY = TEST_KEY;
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.INTEGRATION_SECRETS_KEY;
    } else {
      process.env.INTEGRATION_SECRETS_KEY = originalKey;
    }
  });

  it("require throws when key missing", () => {
    delete process.env.INTEGRATION_SECRETS_KEY;
    expect(() => requireBtcWatchEncryptionOrThrow()).toThrow(
      "ENCRYPTION_REQUIRED",
    );
  });

  it("encrypt produces enc:v1 blob and round-trips", () => {
    const plain =
      "xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8";
    const enc = encryptBtcWatchSecret(plain);
    expect(isBtcWatchEncryptedBlob(enc)).toBe(true);
    expect(enc.includes(plain)).toBe(false);
    expect(enc.startsWith("xpub")).toBe(false);
    expect(decryptBtcWatchSecret(enc)).toBe(plain);
  });

  it("encrypt refuses empty", () => {
    expect(() => encryptBtcWatchSecret("   ")).toThrow("ENCRYPT_FAILED");
  });

  it("decrypt refuses plaintext storage", () => {
    expect(() =>
      decryptBtcWatchSecret(
        "xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8",
      ),
    ).toThrow("PLAINTEXT_SECRET_REFUSED");
  });

  it("encrypt works for Esplora URL", () => {
    const url = "https://mempool.home.example/api";
    const enc = encryptBtcWatchSecret(url);
    expect(isBtcWatchEncryptedBlob(enc)).toBe(true);
    expect(decryptBtcWatchSecret(enc)).toBe(url);
  });
});
