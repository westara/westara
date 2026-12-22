/**
 * Bitcoin mainnet SLIP-0132 extended public key parse + normalize.
 * Rejects private keys, seeds, WIF, and non-Bitcoin (testnet / altcoin) prefixes.
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { base58check } from "@scure/base";

import type {
  BtcWatchExtendedKeyPrefix,
  BtcWatchScriptType,
} from "@/lib/captain/btc-watch/btc-watch-shared";

const b58c = base58check(sha256);

/** Bitcoin mainnet version bytes (big-endian u32). */
const VERSION = {
  xpub: 0x04_88_b2_1e,
  ypub: 0x04_9d_7c_b2,
  zpub: 0x04_b2_47_46,
  xprv: 0x04_88_ad_e4,
  yprv: 0x04_9d_78_78,
  zprv: 0x04_b2_43_0c,
} as const;

const PRIVATE_VERSIONS = new Set<number>([
  VERSION.xprv,
  VERSION.yprv,
  VERSION.zprv,
]);

/**
 * Exact base58 prefixes we refuse (case-sensitive — `zpub` ≠ `Zpub`).
 * Mainnet single-sig: xpub / ypub / zpub only.
 * Capital Z/Y/V pubs are multi-sig SLIP-132; out of MVP.
 * t/u/v* = Bitcoin testnet — not accepted.
 */
const REJECTED_PREFIXES = [
  "tpub",
  "tprv",
  "upub",
  "uprv",
  "vpub",
  "vprv",
  "Vpub",
  "Vprv",
  "Ypub",
  "Zpub",
  "xprv",
  "yprv",
  "zprv",
] as const;

export type ParseBtcExtendedPublicKeyOk = {
  ok: true;
  prefix: BtcWatchExtendedKeyPrefix;
  /** Standard bip32 xpub serialization (version 0x0488B21E). */
  normalizedXpub: string;
  /** Forced script for zpub/ypub; null for bare xpub (caller must supply). */
  forcedScriptType: BtcWatchScriptType | null;
  raw: string;
};

export type ParseBtcExtendedPublicKeyErr = {
  ok: false;
  code:
    | "EMPTY"
    | "PRIVATE_KEY"
    | "SEED_OR_WIF"
    | "UNSUPPORTED_NETWORK"
    | "INVALID_CHECKSUM"
    | "INVALID_LENGTH"
    | "UNKNOWN_PREFIX";
  message: string;
};

export type ParseBtcExtendedPublicKeyResult =
  | ParseBtcExtendedPublicKeyOk
  | ParseBtcExtendedPublicKeyErr;

function versionToBytes(v: number): Uint8Array {
  return new Uint8Array([
    (v >>> 24) & 0xff,
    (v >>> 16) & 0xff,
    (v >>> 8) & 0xff,
    v & 0xff,
  ]);
}

function readVersion(payload: Uint8Array): number {
  return (
    ((payload[0] ?? 0) << 24) |
    ((payload[1] ?? 0) << 16) |
    ((payload[2] ?? 0) << 8) |
    (payload[3] ?? 0)
  );
}

function looksLikeSeedOrWif(s: string): boolean {
  const t = s.trim();
  // 12/15/18/21/24 BIP39 words (must contain spaces — single base58 tokens are not seeds)
  if (/\s/.test(t)) {
    const words = t.toLowerCase().split(/\s+/).filter(Boolean);
    if (
      words.length >= 12 &&
      words.length <= 24 &&
      words.every((w) => /^[a-z]+$/.test(w))
    ) {
      return true;
    }
  }
  // WIF-ish (mainnet uncompressed starts 5, compressed K/L)
  if (/^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(t)) return true;
  // Hex private key 32 bytes
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(t)) return true;
  return false;
}

function prefixFromVersion(version: number): BtcWatchExtendedKeyPrefix | null {
  if (version === VERSION.zpub) return "zpub";
  if (version === VERSION.ypub) return "ypub";
  if (version === VERSION.xpub) return "xpub";
  return null;
}

function forcedScript(
  prefix: BtcWatchExtendedKeyPrefix,
): BtcWatchScriptType | null {
  if (prefix === "zpub") return "p2wpkh";
  if (prefix === "ypub") return "p2sh-p2wpkh";
  return null;
}

/**
 * Parse a Bitcoin mainnet extended **public** key.
 * Normalizes ypub/zpub → bip32 xpub bytes with standard version for HDKey.
 */
export function parseBtcExtendedPublicKey(
  input: string,
): ParseBtcExtendedPublicKeyResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: "EMPTY",
      message: "Extended public key is required.",
    };
  }

  // Detect seed/WIF on the original string (before stripping spaces).
  if (looksLikeSeedOrWif(trimmed)) {
    return {
      ok: false,
      code: "SEED_OR_WIF",
      message: "Never enter a seed phrase or private key. Paste a zpub only.",
    };
  }

  const raw = trimmed.replace(/\s+/g, "");

  for (const p of REJECTED_PREFIXES) {
    if (!raw.startsWith(p)) continue;
    if (p.endsWith("prv")) {
      return {
        ok: false,
        code: "PRIVATE_KEY",
        message: "Private keys are not accepted. Paste a zpub (public) only.",
      };
    }
    return {
      ok: false,
      code: "UNSUPPORTED_NETWORK",
      message: "Only Bitcoin mainnet zpub / ypub / xpub are supported.",
    };
  }

  let payload: Uint8Array;
  try {
    payload = new Uint8Array(b58c.decode(raw));
  } catch {
    return {
      ok: false,
      code: "INVALID_CHECKSUM",
      message: "Invalid extended public key (checksum failed).",
    };
  }

  // bip32 payload is 78 bytes
  if (payload.length !== 78) {
    return {
      ok: false,
      code: "INVALID_LENGTH",
      message: "Invalid extended public key length.",
    };
  }

  const version = readVersion(payload) >>> 0;

  if (PRIVATE_VERSIONS.has(version)) {
    return {
      ok: false,
      code: "PRIVATE_KEY",
      message: "Private keys are not accepted. Paste a zpub (public) only.",
    };
  }

  const prefix = prefixFromVersion(version);
  if (!prefix) {
    return {
      ok: false,
      code: "UNKNOWN_PREFIX",
      message:
        "Unknown key version. Use a Bitcoin mainnet zpub (recommended), ypub, or xpub.",
    };
  }

  const normalized = new Uint8Array(payload);
  // Rewrite version to standard bip32 xpub for HDKey
  normalized.set(versionToBytes(VERSION.xpub).subarray(0, 4), 0);

  let normalizedXpub: string;
  try {
    normalizedXpub = b58c.encode(normalized);
  } catch {
    return {
      ok: false,
      code: "INVALID_CHECKSUM",
      message: "Failed to normalize extended public key.",
    };
  }

  return {
    ok: true,
    prefix,
    normalizedXpub,
    forcedScriptType: forcedScript(prefix),
    raw,
  };
}

/**
 * Resolve final script type after parse.
 * zpub → p2wpkh, ypub → p2sh-p2wpkh, xpub → requires explicit selection.
 */
export function resolveBtcWatchScriptType(
  parsed: ParseBtcExtendedPublicKeyOk,
  explicit?: BtcWatchScriptType | null,
):
  | { ok: true; scriptType: BtcWatchScriptType }
  | { ok: false; message: string } {
  if (parsed.forcedScriptType) {
    return { ok: true, scriptType: parsed.forcedScriptType };
  }
  if (!explicit) {
    return {
      ok: false,
      message:
        "xpub requires a script type (Native SegWit BIP84 suggested). Export a zpub when possible.",
    };
  }
  return { ok: true, scriptType: explicit };
}
