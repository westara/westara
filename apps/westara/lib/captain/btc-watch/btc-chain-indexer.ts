/**
 * Bitcoin chain indexer interface (Esplora HTTP).
 * Bitcoin mainnet only — no multi-chain.
 */

import type {
  BtcChainTx,
  BtcChainUtxo,
} from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";

export type BtcChainIndexer = {
  readonly kind: "esplora";
  readonly baseUrl: string;
  getTipHeight(): Promise<number>;
  getAddressUtxos(address: string): Promise<BtcChainUtxo[]>;
  /**
   * `deadlineMs` lets a long Electrum history walk stop paging near the sync
   * budget and keep the txs it already has.
   */
  getAddressTxs(
    address: string,
    options?: { deadlineMs?: number },
  ): Promise<BtcChainTx[]>;
};
