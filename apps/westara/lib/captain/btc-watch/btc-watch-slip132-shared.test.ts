import { describe, expect, it } from "vitest";

import {
  parseBtcExtendedPublicKey,
  resolveBtcWatchScriptType,
} from "@/lib/captain/btc-watch/btc-watch-slip132-shared";

/** BIP-0084 account 0 zpub (abandon…about). */
const BIP84_ZPUB =
  "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";

/** BIP-0032 test vector 1 master xpub. */
const BIP32_XPUB =
  "xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8";

describe("parseBtcExtendedPublicKey (Bitcoin mainnet only)", () => {
  it("accepts zpub and forces p2wpkh", () => {
    const r = parseBtcExtendedPublicKey(BIP84_ZPUB);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.prefix).toBe("zpub");
    expect(r.forcedScriptType).toBe("p2wpkh");
    expect(r.normalizedXpub.startsWith("xpub")).toBe(true);
  });

  it("accepts xpub without forced script", () => {
    const r = parseBtcExtendedPublicKey(BIP32_XPUB);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.prefix).toBe("xpub");
    expect(r.forcedScriptType).toBeNull();
  });

  it("rejects private zprv-style material by prefix", () => {
    const r = parseBtcExtendedPublicKey(
      "zprvAWgYBBk7JR8Gjrh4UJQ2uJdG1r3WNRBdpJDStyG6UUbS2e4bN4xqKjKjKjKjKjKjKjKjKjKjKjKjKjKjKjKjKjKjKjKj",
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code === "PRIVATE_KEY" || r.code === "INVALID_CHECKSUM").toBe(
      true,
    );
  });

  it("rejects seed phrases", () => {
    const r = parseBtcExtendedPublicKey(
      "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("SEED_OR_WIF");
  });

  it("rejects testnet tpub prefix", () => {
    const r = parseBtcExtendedPublicKey(
      "tpubD6NzVbkrYhZ4XgiXtGrdW5XDAPFCL9h7we1vwNCpn8tGbBcgfVYjXyhWo4E1xkh56hjod1RhGjxkaSVqJzRGwM4H5y8bS6mKqH8kP7r",
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(
      r.code === "UNSUPPORTED_NETWORK" || r.code === "INVALID_CHECKSUM",
    ).toBe(true);
  });

  it("trims whitespace", () => {
    const r = parseBtcExtendedPublicKey(`  ${BIP84_ZPUB}  `);
    expect(r.ok).toBe(true);
  });
});

describe("resolveBtcWatchScriptType", () => {
  it("locks BIP84 for zpub", () => {
    const parsed = parseBtcExtendedPublicKey(BIP84_ZPUB);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const s = resolveBtcWatchScriptType(parsed, "p2pkh");
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(s.scriptType).toBe("p2wpkh");
  });

  it("requires script type for xpub", () => {
    const parsed = parseBtcExtendedPublicKey(BIP32_XPUB);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const missing = resolveBtcWatchScriptType(parsed, null);
    expect(missing.ok).toBe(false);
    const ok = resolveBtcWatchScriptType(parsed, "p2wpkh");
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.scriptType).toBe("p2wpkh");
  });
});
