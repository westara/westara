/**
 * Pure multi-tick resume helpers (no server-only).
 */

/** Partial ticks publish the last stored sats. The in-progress sum stays off the book. */
export function btcWatchPartialBalanceSats(storedSats: bigint): string {
  return storedSats.toString();
}

/** Drop an in-progress UTXO sum after this long. Coins may have moved. */
export const BTC_WATCH_BALANCE_RESUME_MAX_MS = 24 * 60 * 60 * 1000;

export type BtcWatchBalanceScan = {
  /** Confirmed sats from addresses already fetched in this pass. */
  sats: bigint;
  /** Next receive index. Past the receive window means receive is done. */
  receiveIndex: number;
  /** Next change index. Used once receive is done. */
  changeIndex: number;
};

const FRESH_BALANCE_SCAN: BtcWatchBalanceScan = {
  sats: BigInt(0),
  receiveIndex: 0,
  changeIndex: 0,
};

function nonNegativeSats(
  value: bigint | number | string | null | undefined,
): bigint | null {
  if (typeof value === "bigint") return value >= BigInt(0) ? value : null;
  if (typeof value === "number" && Number.isFinite(value)) {
    const n = BigInt(Math.trunc(value));
    return n >= BigInt(0) ? n : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  if (value == null) return BigInt(0);
  return null;
}

function nonNegativeIndex(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

/**
 * Where the next UTXO pass starts.
 * A balance partial keeps the confirmed sum and the failed address.
 * A partial older than a day is discarded so the sum is not mixed with new coins.
 */
export function planBtcWatchBalanceScan(input: {
  resumeBalance: boolean;
  receiveCursor: number;
  changeCursor: number;
  partialSats: bigint | number | string | null | undefined;
  lastSyncedAt: Date | string | null | undefined;
  nowMs: number;
  maxAgeMs?: number;
}): BtcWatchBalanceScan {
  if (!input.resumeBalance) return FRESH_BALANCE_SCAN;
  const synced =
    input.lastSyncedAt == null
      ? Number.NaN
      : new Date(input.lastSyncedAt).getTime();
  const maxAge = input.maxAgeMs ?? BTC_WATCH_BALANCE_RESUME_MAX_MS;
  if (!Number.isFinite(synced) || input.nowMs - synced > maxAge) {
    return FRESH_BALANCE_SCAN;
  }
  const sats = nonNegativeSats(input.partialSats);
  if (sats == null) return FRESH_BALANCE_SCAN;
  const receiveIndex = nonNegativeIndex(input.receiveCursor);
  const changeIndex = nonNegativeIndex(input.changeCursor);
  // A sum with the cursor still at the start would be added twice.
  // Change progress always records receive as already finished.
  if (receiveIndex === 0 && sats > BigInt(0)) return FRESH_BALANCE_SCAN;
  if (changeIndex > 0 && receiveIndex === 0) return FRESH_BALANCE_SCAN;
  return { sats, receiveIndex, changeIndex };
}

/** Cursor written when one address fails or the tick budget ends. */
export function btcWatchBalanceCheckpoint(input: {
  chain: 0 | 1;
  index: number;
  confirmedSats: bigint;
  /** Inclusive last receive index in this pass (`gapScanThrough`). */
  receiveThrough: number;
}): BtcWatchBalanceScan {
  const index = nonNegativeIndex(input.index);
  const sats =
    input.confirmedSats >= BigInt(0) ? input.confirmedSats : BigInt(0);
  if (input.chain === 0) {
    return { sats, receiveIndex: index, changeIndex: 0 };
  }
  return {
    sats,
    receiveIndex: nonNegativeIndex(input.receiveThrough) + 1,
    changeIndex: index,
  };
}

/**
 * After receive finished and change is still mid-pass, cursors are
 * (receive=0, change>0). The next tick must not re-scan receive.
 */
export function shouldResumeChangeOnly(
  scanReceiveCursor: number,
  scanChangeCursor: number,
): boolean {
  return (
    Math.max(0, scanReceiveCursor) === 0 && Math.max(0, scanChangeCursor) > 0
  );
}

/**
 * History finished but UTXO balance pass timed out.
 * Requires the **balance-specific** soft error (not the history partial message)
 * so a history tick that hit the budget at cursor 0 is never mistaken for
 * "history complete — only balance left".
 */
export function shouldResumeBalanceOnly(input: {
  scanReceiveCursor: number;
  scanChangeCursor: number;
  lastError: string | null | undefined;
  lastSyncedAt: Date | string | null | undefined;
  /** Must be BTC_WATCH_BALANCE_PARTIAL_MESSAGE */
  balancePartialMessage: string;
}): boolean {
  if (Math.max(0, input.scanReceiveCursor) !== 0) return false;
  if (Math.max(0, input.scanChangeCursor) !== 0) return false;
  if (input.lastError !== input.balancePartialMessage) return false;
  return input.lastSyncedAt != null;
}
