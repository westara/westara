import { describe, expect, it } from "vitest";

import {
  BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
  BTC_WATCH_PARTIAL_SYNC_MESSAGE,
} from "@/lib/captain/btc-watch/btc-watch-shared";
import {
  BTC_WATCH_BALANCE_RESUME_MAX_MS,
  btcWatchBalanceCheckpoint,
  btcWatchPartialBalanceSats,
  planBtcWatchBalanceScan,
  shouldResumeBalanceOnly,
  shouldResumeChangeOnly,
} from "@/lib/captain/btc-watch/btc-watch-sync-resume-shared";

describe("btcWatchPartialBalanceSats", () => {
  it("publishes the last stored balance when the walk stops early", () => {
    expect(btcWatchPartialBalanceSats(BigInt(50_000))).toBe("50000");
    expect(btcWatchPartialBalanceSats(BigInt(0))).toBe("0");
  });
});

describe("planBtcWatchBalanceScan", () => {
  const now = 1_700_000_000_000;
  const recent = new Date(now - 60_000).toISOString();

  it("starts over unless this is a balance resume", () => {
    expect(
      planBtcWatchBalanceScan({
        resumeBalance: false,
        receiveCursor: 12,
        changeCursor: 4,
        partialSats: BigInt(50),
        lastSyncedAt: recent,
        nowMs: now,
      }),
    ).toEqual({ sats: BigInt(0), receiveIndex: 0, changeIndex: 0 });
  });

  it("keeps the failed change address and the confirmed sum", () => {
    expect(
      planBtcWatchBalanceScan({
        resumeBalance: true,
        receiveCursor: 39,
        changeCursor: 31,
        partialSats: "12345",
        lastSyncedAt: recent,
        nowMs: now,
      }),
    ).toEqual({ sats: BigInt(12345), receiveIndex: 39, changeIndex: 31 });
  });

  it("discards a partial older than a day", () => {
    expect(
      planBtcWatchBalanceScan({
        resumeBalance: true,
        receiveCursor: 39,
        changeCursor: 31,
        partialSats: BigInt(99),
        lastSyncedAt: new Date(now - BTC_WATCH_BALANCE_RESUME_MAX_MS - 1),
        nowMs: now,
      }),
    ).toEqual({ sats: BigInt(0), receiveIndex: 0, changeIndex: 0 });
  });

  it("discards a sum that still points at the first address", () => {
    expect(
      planBtcWatchBalanceScan({
        resumeBalance: true,
        receiveCursor: 0,
        changeCursor: 0,
        partialSats: BigInt(99),
        lastSyncedAt: recent,
        nowMs: now,
      }),
    ).toEqual({ sats: BigInt(0), receiveIndex: 0, changeIndex: 0 });
  });

  it("discards a change cursor that does not mark receive finished", () => {
    expect(
      planBtcWatchBalanceScan({
        resumeBalance: true,
        receiveCursor: 0,
        changeCursor: 31,
        partialSats: BigInt(99),
        lastSyncedAt: recent,
        nowMs: now,
      }),
    ).toEqual({ sats: BigInt(0), receiveIndex: 0, changeIndex: 0 });
  });
});

describe("btcWatchBalanceCheckpoint", () => {
  it("records the receive address that failed", () => {
    expect(
      btcWatchBalanceCheckpoint({
        chain: 0,
        index: 4,
        confirmedSats: BigInt(10),
        receiveThrough: 38,
      }),
    ).toEqual({ sats: BigInt(10), receiveIndex: 4, changeIndex: 0 });
  });

  it("marks receive done when change fails", () => {
    expect(
      btcWatchBalanceCheckpoint({
        chain: 1,
        index: 31,
        confirmedSats: BigInt(80),
        receiveThrough: 38,
      }),
    ).toEqual({ sats: BigInt(80), receiveIndex: 39, changeIndex: 31 });
  });
});

describe("shouldResumeChangeOnly", () => {
  it("is true when receive done and change mid-pass", () => {
    expect(shouldResumeChangeOnly(0, 12)).toBe(true);
    expect(shouldResumeChangeOnly(0, 1)).toBe(true);
  });

  it("is false on full fresh pass or receive mid-pass", () => {
    expect(shouldResumeChangeOnly(0, 0)).toBe(false);
    expect(shouldResumeChangeOnly(5, 0)).toBe(false);
    expect(shouldResumeChangeOnly(5, 12)).toBe(false);
  });

  it("treats negative cursors as zero", () => {
    expect(shouldResumeChangeOnly(-1, 3)).toBe(true);
    expect(shouldResumeChangeOnly(-1, -1)).toBe(false);
  });
});

describe("shouldResumeBalanceOnly", () => {
  it("is true only for balance-specific partial message", () => {
    expect(
      shouldResumeBalanceOnly({
        scanReceiveCursor: 0,
        scanChangeCursor: 0,
        lastError: BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
        lastSyncedAt: new Date().toISOString(),
        balancePartialMessage: BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
      }),
    ).toBe(true);
  });

  it("rejects history partial at cursor 0 (would skip history forever)", () => {
    expect(
      shouldResumeBalanceOnly({
        scanReceiveCursor: 0,
        scanChangeCursor: 0,
        lastError: BTC_WATCH_PARTIAL_SYNC_MESSAGE,
        lastSyncedAt: new Date(),
        balancePartialMessage: BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
      }),
    ).toBe(false);
  });

  it("is false for mid history or fresh connect", () => {
    expect(
      shouldResumeBalanceOnly({
        scanReceiveCursor: 0,
        scanChangeCursor: 0,
        lastError: null,
        lastSyncedAt: null,
        balancePartialMessage: BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
      }),
    ).toBe(false);
    expect(
      shouldResumeBalanceOnly({
        scanReceiveCursor: 0,
        scanChangeCursor: 4,
        lastError: BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
        lastSyncedAt: new Date(),
        balancePartialMessage: BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
      }),
    ).toBe(false);
  });
});
