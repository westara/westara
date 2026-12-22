import "server-only";

import type { BtcChainIndexer } from "@/lib/captain/btc-watch/btc-chain-indexer";
import {
  deriveBtcAddressAt,
  gapScanThrough,
  nextHighestUsed,
  openBtcAccountHdKey,
} from "@/lib/captain/btc-watch/btc-watch-derive-shared";
import { btcWatchLogWarn } from "@/lib/captain/btc-watch/btc-watch-log";
import type { BtcChainTx } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import {
  BTC_WATCH_MAX_ADDRESS_INDEX,
  type BtcWatchScriptType,
} from "@/lib/captain/btc-watch/btc-watch-shared";
import {
  esploraPaceMs,
  sleep,
} from "@/lib/captain/btc-watch/btc-watch-sync-lease";
import {
  btcWatchAddressScanFailure,
  esploraTransportLogFields,
} from "@/lib/captain/btc-watch/esplora-balance-busy-shared";

export type HistoryChainResult = {
  highest: number;
  scanned: number;
  /** Next index to resume from; 0 when chain history is complete for this pass. */
  nextCursor: number;
  complete: boolean;
};

/**
 * Electrum-style iterative history scan for one chain (0=receive, 1=change).
 * Resumes from startIndex; always needed from 0 for a full pass (cursor reset).
 */
export async function scanHistoryChain(input: {
  indexer: BtcChainIndexer;
  normalizedXpub: string;
  scriptType: BtcWatchScriptType;
  chain: 0 | 1;
  gapLimit: number;
  initialHighest: number;
  startIndex: number;
  txById: Map<string, BtcChainTx>;
  deadlineMs: number;
}): Promise<HistoryChainResult> {
  const {
    indexer,
    normalizedXpub,
    scriptType,
    chain,
    gapLimit,
    initialHighest,
    startIndex,
    txById,
    deadlineMs,
  } = input;

  const accountKey = openBtcAccountHdKey(normalizedXpub);
  let highest = initialHighest;
  const used = new Set<number>();
  let scanned = 0;
  let i = Math.max(0, startIndex);
  let consecutiveFailures = 0;

  while (i <= BTC_WATCH_MAX_ADDRESS_INDEX) {
    if (Date.now() > deadlineMs) {
      return {
        highest: nextHighestUsed(initialHighest, used),
        scanned,
        nextCursor: i,
        complete: false,
      };
    }

    const through = gapScanThrough(
      highest,
      gapLimit,
      BTC_WATCH_MAX_ADDRESS_INDEX,
    );
    if (i > through) break;

    const d = deriveBtcAddressAt(
      normalizedXpub,
      scriptType,
      chain,
      i,
      accountKey,
    );
    let activity = false;
    try {
      // History only this phase — UTXOs collected in a final balance pass.
      const txs = await indexer.getAddressTxs(d.address, { deadlineMs });
      for (const t of txs) {
        txById.set(t.txid, t);
        activity = true;
      }
      // Cheap activity probe for empty history but funded UTXOs
      if (!activity) {
        const utxos = await indexer.getAddressUtxos(d.address);
        if (utxos.some((u) => u.valueSats > 0)) activity = true;
      }
      consecutiveFailures = 0;
    } catch (err) {
      consecutiveFailures++;
      btcWatchLogWarn("address_scan_failed", {
        chain,
        index: i,
        consecutiveFailures,
        ...esploraTransportLogFields(err),
      });
      const action = btcWatchAddressScanFailure(
        err,
        consecutiveFailures,
        Date.now(),
        deadlineMs,
      );
      if (action === "partial") {
        // Inner client already retried and failed over. Yield the cursor.
        return {
          highest: nextHighestUsed(initialHighest, used),
          scanned,
          nextCursor: i,
          complete: false,
        };
      }
      if (action === "hard") {
        throw Object.assign(new Error("INDEXER_UNRELIABLE"), { cause: err });
      }
      // Do not advance past a failed index — retry next loop iteration.
      await sleep(esploraPaceMs("retry"));
      continue;
    }

    scanned++;
    if (activity) {
      used.add(i);
      if (i > highest) highest = i;
    }

    i++;
    await sleep(esploraPaceMs("history"));
  }

  return {
    highest: nextHighestUsed(initialHighest, used),
    scanned,
    nextCursor: 0,
    complete: true,
  };
}
