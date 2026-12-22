/**
 * Bitcoin mainnet address derivation from account-level extended public keys.
 * Paths relative to the imported account node: m/0/* receive, m/1/* change.
 */

import { HDKey } from "@scure/bip32";
import { p2pkh, p2sh, p2wpkh } from "@scure/btc-signer";

import {
  BTC_WATCH_DEFAULT_GAP_LIMIT,
  BTC_WATCH_MAX_ADDRESS_INDEX,
  type BtcWatchScriptType,
} from "@/lib/captain/btc-watch/btc-watch-shared";

export type BtcDerivedAddress = {
  /** 0 = receive, 1 = change */
  chain: 0 | 1;
  index: number;
  address: string;
  scriptType: BtcWatchScriptType;
};

export function addressFromPublicKey(
  publicKey: Uint8Array,
  scriptType: BtcWatchScriptType,
): string {
  if (scriptType === "p2wpkh") {
    const a = p2wpkh(publicKey);
    if (!a.address) throw new Error("P2WPKH_ADDRESS_FAILED");
    return a.address;
  }
  if (scriptType === "p2sh-p2wpkh") {
    const a = p2sh(p2wpkh(publicKey));
    if (!a.address) throw new Error("P2SH_P2WPKH_ADDRESS_FAILED");
    return a.address;
  }
  const a = p2pkh(publicKey);
  if (!a.address) throw new Error("P2PKH_ADDRESS_FAILED");
  return a.address;
}

/** Cache account-level HD node — avoid re-parsing xpub per index. */
export function openBtcAccountHdKey(normalizedXpub: string): HDKey {
  return HDKey.fromExtendedKey(normalizedXpub);
}

export function deriveBtcAddressAt(
  normalizedXpub: string,
  scriptType: BtcWatchScriptType,
  chain: 0 | 1,
  index: number,
  accountKey?: HDKey,
): BtcDerivedAddress {
  if (index < 0 || index > BTC_WATCH_MAX_ADDRESS_INDEX) {
    throw new Error("ADDRESS_INDEX_OUT_OF_RANGE");
  }
  const account = accountKey ?? HDKey.fromExtendedKey(normalizedXpub);
  const child = account.deriveChild(chain).deriveChild(index);
  if (!child.publicKey) throw new Error("DERIVE_MISSING_PUBLIC_KEY");
  return {
    chain,
    index,
    address: addressFromPublicKey(child.publicKey, scriptType),
    scriptType,
  };
}

/**
 * Derive a contiguous range for one chain (receive or change).
 * Caps at BTC_WATCH_MAX_ADDRESS_INDEX.
 */
export function deriveBtcAddressRange(
  normalizedXpub: string,
  scriptType: BtcWatchScriptType,
  chain: 0 | 1,
  fromIndex: number,
  count: number,
): BtcDerivedAddress[] {
  const start = Math.max(0, fromIndex);
  const n = Math.max(0, count);
  const end = Math.min(start + n - 1, BTC_WATCH_MAX_ADDRESS_INDEX);
  const out: BtcDerivedAddress[] = [];
  for (let i = start; i <= end; i++) {
    out.push(deriveBtcAddressAt(normalizedXpub, scriptType, chain, i));
  }
  return out;
}

export type GapScanPlan = {
  gapLimit: number;
  maxIndex: number;
  /** Inclusive start index (always 0 for full UTXO coverage). */
  receiveFrom: number;
  changeFrom: number;
  /** Inclusive end index to scan this pass (extends as high-water grows). */
  receiveThrough: number;
  changeThrough: number;
};

/**
 * Electrum-style window: scan 0 … highestUsed + gapLimit (or 0…gap-1 if none used).
 * Callers must re-evaluate when highestUsed grows mid-scan (see `gapScanThrough`).
 */
export function planGapScan(input: {
  highestReceiveUsed?: number;
  highestChangeUsed?: number;
  gapLimit?: number;
  maxIndex?: number;
}): GapScanPlan {
  const gapLimit = input.gapLimit ?? BTC_WATCH_DEFAULT_GAP_LIMIT;
  const maxIndex = input.maxIndex ?? BTC_WATCH_MAX_ADDRESS_INDEX;
  const hr = input.highestReceiveUsed ?? -1;
  const hc = input.highestChangeUsed ?? -1;
  return {
    gapLimit,
    maxIndex,
    receiveFrom: 0,
    changeFrom: 0,
    receiveThrough: gapScanThrough(hr, gapLimit, maxIndex),
    changeThrough: gapScanThrough(hc, gapLimit, maxIndex),
  };
}

/**
 * Inclusive end index for one chain given current high-water (-1 = none used yet).
 * Electrum: stop after `gapLimit` consecutive unused past last used.
 */
export function gapScanThrough(
  highestUsed: number,
  gapLimit: number = BTC_WATCH_DEFAULT_GAP_LIMIT,
  maxIndex: number = BTC_WATCH_MAX_ADDRESS_INDEX,
): number {
  const g = Math.max(1, gapLimit);
  const end = highestUsed < 0 ? g - 1 : Math.min(maxIndex, highestUsed + g);
  return Math.min(maxIndex, Math.max(0, end));
}

/**
 * Whether index `i` is still inside the current gap window for `highestUsed`.
 * When activity raises highestUsed, the window extends (iterative scan).
 */
export function indexWithinGapWindow(
  i: number,
  highestUsed: number,
  gapLimit: number = BTC_WATCH_DEFAULT_GAP_LIMIT,
  maxIndex: number = BTC_WATCH_MAX_ADDRESS_INDEX,
): boolean {
  if (i < 0 || i > maxIndex) return false;
  return i <= gapScanThrough(highestUsed, gapLimit, maxIndex);
}

/**
 * After scanning, update high-water given which indices had activity (tx or utxo).
 * Returns next highest used index (-1 if none).
 */
export function nextHighestUsed(
  previous: number,
  usedIndices: Iterable<number>,
): number {
  let max = previous;
  for (const i of usedIndices) {
    if (Number.isInteger(i) && i > max) max = i;
  }
  return max;
}

/**
 * Pure Electrum-style iterative gap walk (no network).
 * Yields indices to scan in order; high-water grows when `isUsed(i)` is true.
 *
 * Guarantees: after finishing, every used index is ≤ final high-water, and we
 * scanned through `gapScanThrough(finalHighWater)` (or maxIndex).
 */
export function collectGapScanIndices(input: {
  /** Called for each candidate index — return true if address has activity. */
  isUsed: (index: number) => boolean;
  gapLimit?: number;
  maxIndex?: number;
  /** Resume high-water from prior sync (-1 = none). */
  initialHighest?: number;
}): { indices: number[]; highestUsed: number } {
  const gapLimit = input.gapLimit ?? BTC_WATCH_DEFAULT_GAP_LIMIT;
  const maxIndex = input.maxIndex ?? BTC_WATCH_MAX_ADDRESS_INDEX;
  let highest = input.initialHighest ?? -1;
  const indices: number[] = [];
  let i = 0;

  while (i <= maxIndex) {
    const through = gapScanThrough(highest, gapLimit, maxIndex);
    if (i > through) break;
    indices.push(i);
    if (input.isUsed(i)) {
      if (i > highest) highest = i;
    }
    i++;
  }

  return { indices, highestUsed: highest };
}

/** Preview first N receive addresses (connect sheet). */
export function previewReceiveAddresses(
  normalizedXpub: string,
  scriptType: BtcWatchScriptType,
  count = 3,
): BtcDerivedAddress[] {
  return deriveBtcAddressRange(
    normalizedXpub,
    scriptType,
    0,
    0,
    Math.min(count, 5),
  );
}
