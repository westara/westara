/**
 * BIP32 key fingerprint for a Bitcoin extended public key node.
 * First 4 bytes of HASH160(compressed pubkey), 8 lowercase hex.
 */

import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { HDKey } from "@scure/bip32";

function hash160(data: Uint8Array): Uint8Array {
  return ripemd160(sha256(data));
}

/**
 * Compute BIP32 fingerprint of the public key at the imported node
 * (account-level zpub/xpub). 8 lowercase hex characters.
 */
export function bip32FingerprintFromXpub(normalizedXpub: string): string {
  const key = HDKey.fromExtendedKey(normalizedXpub);
  if (!key.publicKey) {
    throw new Error("XPUB_MISSING_PUBLIC_KEY");
  }
  const h = hash160(key.publicKey);
  const fp =
    (((h[0] ?? 0) << 24) |
      ((h[1] ?? 0) << 16) |
      ((h[2] ?? 0) << 8) |
      (h[3] ?? 0)) >>>
    0;
  return fp.toString(16).padStart(8, "0");
}

/** Prefer HDKey.fingerprint when available (same definition). */
export function bip32FingerprintFromHdKey(key: HDKey): string {
  const fp = (key.fingerprint >>> 0).toString(16).padStart(8, "0");
  return fp;
}
