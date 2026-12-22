import { describe, expect, it } from "vitest";

import {
  btcWatchConnectVoice,
  btcWatchIndexerCaption,
  buildBtcWatchCopy,
  mapBtcWatchClientError,
  mapBtcWatchLastError,
} from "@/lib/captain/btc-watch/btc-watch-copy-shared";
import {
  BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
  BTC_WATCH_PARTIAL_SYNC_MESSAGE,
} from "@/lib/captain/btc-watch/btc-watch-shared";

describe("mapBtcWatchLastError", () => {
  const en = buildBtcWatchCopy("en");
  const de = buildBtcWatchCopy("de");

  it("returns null for empty", () => {
    expect(mapBtcWatchLastError(null, en)).toBeNull();
    expect(mapBtcWatchLastError("  ", en)).toBeNull();
  });

  it("never surfaces INDEXER_UNRELIABLE raw", () => {
    const display = mapBtcWatchLastError("INDEXER_UNRELIABLE", en);
    expect(display?.severity).toBe("hard");
    expect(display?.text).toBe(en.errorIndexer);
    expect(display?.text).not.toContain("INDEXER");
  });

  it("localizes indexer error in DE", () => {
    const display = mapBtcWatchLastError("INDEXER_UNRELIABLE", de);
    expect(display?.text).toBe(de.errorIndexer);
    expect(display?.text).toMatch(/Indexer|Abgleich|Sync/i);
  });

  it("maps soft partial history and balance messages", () => {
    expect(mapBtcWatchLastError(BTC_WATCH_PARTIAL_SYNC_MESSAGE, en)).toEqual({
      text: en.partialHistory,
      severity: "soft",
    });
    expect(mapBtcWatchLastError(BTC_WATCH_BALANCE_PARTIAL_MESSAGE, de)).toEqual(
      {
        text: de.partialBalance,
        severity: "soft",
      },
    );
  });

  it("maps other machine codes without leaking them", () => {
    expect(mapBtcWatchLastError("STALE_CONNECTION", en)?.text).toBe(
      en.lastErrorStale,
    );
    expect(mapBtcWatchLastError("SYNC_IN_PROGRESS", en)?.severity).toBe("soft");
    expect(mapBtcWatchLastError("SOME_NEW_CODE", en)?.text).toBe(
      en.lastErrorGeneric,
    );
    expect(mapBtcWatchLastError("SOME_NEW_CODE", en)?.text).not.toBe(
      "SOME_NEW_CODE",
    );
  });
});

describe("mapBtcWatchClientError", () => {
  const en = buildBtcWatchCopy("en");

  it("maps INDEXER_UNRELIABLE on sync failure status", () => {
    expect(mapBtcWatchClientError("INDEXER_UNRELIABLE", 502, en)).toBe(
      en.errorIndexer,
    );
  });

  it("still maps encryption 503", () => {
    expect(mapBtcWatchClientError("encryption required", 503, en)).toBe(
      en.errorEncryption,
    );
  });

  it("names Bitcoin XBT when that wallet is busy", () => {
    expect(mapBtcWatchClientError("INDEXER_UNRELIABLE", 502, en, "xbt")).toBe(
      en.errorIndexerXbt,
    );
    expect(en.errorIndexerXbt).toContain("Bitcoin XBT");
    expect(en.errorIndexerXbt).not.toMatch(/busy/i);
    expect(en.connectedScanFailedXbt).toMatch(/not in the table/);
    expect(en.errorIndexerXbt).not.toContain("XBT*");
    expect(en.replaceLedgerLabelXbt).toBe(
      "Replace existing Bitcoin XBT history",
    );
    expect(en.zpubHelperXbt).toMatch(/Blake2b/);
  });
});

describe("btcWatchConnectVoice", () => {
  const en = buildBtcWatchCopy("en");

  it("follows the account chain and shows a typed indexer host", () => {
    const voice = btcWatchConnectVoice(en, "xbt");
    expect(voice.eyebrow).toBe("Bitcoin XBT");
    expect(voice.eyebrow).not.toContain("XBT*");
    expect(voice.platformIndexer).toBe(en.indexerXbt);
    expect(voice.helper).toMatch(/Blake2b/);
    expect(btcWatchIndexerCaption(en, "xbt", "https://mempool.guide/api")).toBe(
      "mempool.guide",
    );
    expect(btcWatchIndexerCaption(en, "bitcoin", "not a url")).toBe(
      "not a url",
    );
    expect(btcWatchIndexerCaption(en, "bitcoin", "  ")).toBe(
      en.indexerPlatform,
    );
    expect(btcWatchConnectVoice(en, "bitcoin").replaceLedger).toBe(
      en.replaceLedgerLabel,
    );
  });
});
