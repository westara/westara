import { describe, expect, it } from "vitest";

import {
  BTC_WATCH_RECONCILE_NOTES,
  type BtcChainTx,
  btcWatchLedgerSatsFromEvents,
  buildBtcExternalRef,
  buildBtcLegacyLegExternalRef,
  buildBtcReconcileExternalRef,
  buildWalletAddressSet,
  dedupeBtcLogbookDrafts,
  isBtcWatchImportExternalRef,
  isBtcWatchNonRealizingExit,
  isBtcWatchReconcileExternalRef,
  isBtcWatchReconcileRow,
  mapBtcChainTxToLogbookDrafts,
  parseBtcWatchChainTxRef,
  planBtcWatchGrossLegHeal,
  sumWalletUtxoSats,
} from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";

const ADDR_A = "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu";
const ADDR_B = "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g";

describe("buildBtcExternalRef", () => {
  it("formats stable netted Bitcoin ref", () => {
    const txid = "a".repeat(64);
    expect(buildBtcExternalRef(txid, "in")).toBe(`btc:${txid}:in`);
    expect(buildBtcExternalRef(txid.toUpperCase(), "out")).toBe(
      `btc:${txid}:out`,
    );
  });

  it("rejects bad txid", () => {
    expect(() => buildBtcExternalRef("nope", "in")).toThrow();
  });

  it("builds legacy per-leg refs for heal/wipe", () => {
    const txid = "a".repeat(64);
    expect(buildBtcLegacyLegExternalRef(txid, "in", 1)).toBe(
      `btc:${txid}:in:1`,
    );
  });

  it("builds stable per-account reconcile ref", () => {
    const id = "11111111-1111-1111-1111-111111111111";
    expect(buildBtcReconcileExternalRef(id)).toBe(`btc:reconcile:${id}`);
  });

  it("detects wipeable watch-only external_refs (strict)", () => {
    const txid = "a".repeat(64);
    expect(isBtcWatchImportExternalRef(`btc:${txid}:in`)).toBe(true);
    expect(isBtcWatchImportExternalRef(`btc:${txid}:out`)).toBe(true);
    expect(isBtcWatchImportExternalRef(`btc:${txid}:in:0`)).toBe(true);
    expect(isBtcWatchImportExternalRef(`btc:${txid}:out:1`)).toBe(true);
    expect(isBtcWatchImportExternalRef("btc:reconcile:acct")).toBe(true);
    expect(isBtcWatchImportExternalRef("broker-order-1")).toBe(false);
    expect(isBtcWatchImportExternalRef(null)).toBe(false);
    expect(isBtcWatchImportExternalRef("btc:manual-note")).toBe(false);
    expect(isBtcWatchImportExternalRef("btc:short:in:0")).toBe(false);
    expect(isBtcWatchImportExternalRef("btc:reconcile:")).toBe(false);
    expect(isBtcWatchReconcileExternalRef("btc:reconcile:acct")).toBe(true);
    expect(isBtcWatchReconcileExternalRef("btc:reconcile:")).toBe(false);
    expect(
      isBtcWatchReconcileRow({
        externalRef: "btc:reconcile:acct",
        notes: null,
      }),
    ).toBe(true);
    expect(
      isBtcWatchReconcileRow({
        externalRef: null,
        notes: BTC_WATCH_RECONCILE_NOTES,
      }),
    ).toBe(true);
    expect(
      isBtcWatchReconcileRow({
        externalRef: `btc:${"a".repeat(64)}:out`,
        notes: BTC_WATCH_RECONCILE_NOTES,
      }),
    ).toBe(false);
    expect(
      isBtcWatchReconcileRow({
        externalRef: `btc:${"a".repeat(64)}:out`,
        notes: "On-chain spend · aaaaaaaa…",
      }),
    ).toBe(false);
  });

  it("parses netted and legacy chain refs", () => {
    const txid = "ab".repeat(32);
    expect(parseBtcWatchChainTxRef(`btc:${txid}:in`)).toEqual({
      txid,
      direction: "in",
      legacyLeg: null,
    });
    expect(parseBtcWatchChainTxRef(`btc:${txid}:out:3`)).toEqual({
      txid,
      direction: "out",
      legacyLeg: 3,
    });
    expect(parseBtcWatchChainTxRef("btc:reconcile:acct")).toBeNull();
  });
});

describe("isBtcWatchNonRealizingExit", () => {
  const txid = "c".repeat(64);

  it("skips realized P&L only for watch-only transfer_out", () => {
    expect(isBtcWatchNonRealizingExit("transfer_out", `btc:${txid}:out`)).toBe(
      true,
    );
    expect(
      isBtcWatchNonRealizingExit("transfer_out", `btc:${txid}:out:0`),
    ).toBe(true);
    expect(
      isBtcWatchNonRealizingExit("transfer_out", "btc:reconcile:acct"),
    ).toBe(true);
    expect(isBtcWatchNonRealizingExit("transfer_out", null)).toBe(false);
    expect(isBtcWatchNonRealizingExit("sell", `btc:${txid}:out`)).toBe(false);
    expect(isBtcWatchNonRealizingExit("transfer_in", `btc:${txid}:in`)).toBe(
      false,
    );
  });
});

describe("mapBtcChainTxToLogbookDrafts", () => {
  const wallet = buildWalletAddressSet([ADDR_A]);

  it("maps receive to one transfer_in of the wallet net", () => {
    const txid = "b".repeat(64);
    const tx: BtcChainTx = {
      txid,
      status: { confirmed: true, blockTime: 1_700_000_000 },
      vin: [],
      vout: [
        { scriptpubkey_address: ADDR_A, value: 50_000 },
        { scriptpubkey_address: ADDR_B, value: 10_000 },
      ],
    };
    const drafts = mapBtcChainTxToLogbookDrafts(tx, wallet);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.transactionType).toBe("transfer_in");
    expect(drafts[0]?.externalRef).toBe(`btc:${txid}:in`);
    expect(drafts[0]?.quantity).toBe("0.0005");
    expect(drafts[0]?.symbol).toBe("BTC");
  });

  it("books a BLAKE2b wallet as BTCB2 with an xbt ref", () => {
    const txid = "d".repeat(64);
    const tx: BtcChainTx = {
      txid,
      status: { confirmed: true, blockTime: 1_700_000_000 },
      vin: [],
      vout: [{ scriptpubkey_address: ADDR_A, value: 50_000 }],
    };
    const drafts = mapBtcChainTxToLogbookDrafts(tx, wallet, { chain: "xbt" });
    expect(drafts[0]?.symbol).toBe("BTCB2");
    expect(drafts[0]?.externalRef).toBe(`xbt:${txid}:in`);
    expect(isBtcWatchImportExternalRef(drafts[0]?.externalRef)).toBe(true);
  });

  it("maps spend to one transfer_out of the wallet net", () => {
    const txid = "c".repeat(64);
    const tx: BtcChainTx = {
      txid,
      status: { confirmed: true, blockTime: 1_700_000_100 },
      vin: [
        {
          prevout: { scriptpubkey_address: ADDR_A, value: 25_000 },
        },
      ],
      vout: [{ scriptpubkey_address: "bc1qother", value: 20_000 }],
    };
    const drafts = mapBtcChainTxToLogbookDrafts(tx, wallet);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.transactionType).toBe("transfer_out");
    expect(drafts[0]?.externalRef).toBe(`btc:${txid}:out`);
    expect(drafts[0]?.quantity).toBe("0.00025");
  });

  it("nets send-with-change to one transfer_out (not two legs)", () => {
    const txid = "1".repeat(64);
    const walletBoth = buildWalletAddressSet([ADDR_A, ADDR_B]);
    const tx: BtcChainTx = {
      txid,
      status: { confirmed: true, blockTime: 1_700_000_200 },
      vin: [{ prevout: { scriptpubkey_address: ADDR_A, value: 1_411_133 } }],
      vout: [
        {
          scriptpubkey_address: "bc1qexternal0000000000000000000000000",
          value: 14_000,
        },
        { scriptpubkey_address: ADDR_B, value: 1_396_251 },
      ],
    };
    const drafts = mapBtcChainTxToLogbookDrafts(tx, walletBoth);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.transactionType).toBe("transfer_out");
    expect(drafts[0]?.valueSats).toBe(1_411_133 - 1_396_251);
    expect(drafts[0]?.quantity).toBe("0.00014882");
    expect(drafts[0]?.externalRef).toBe(`btc:${txid}:out`);
  });

  it("sums multiple receives in one tx", () => {
    const txid = "2".repeat(64);
    const walletBoth = buildWalletAddressSet([ADDR_A, ADDR_B]);
    const tx: BtcChainTx = {
      txid,
      status: { confirmed: true, blockTime: 1_700_000_200 },
      vin: [],
      vout: [
        { scriptpubkey_address: ADDR_A, value: 10_000 },
        { scriptpubkey_address: ADDR_B, value: 15_000 },
      ],
    };
    const drafts = mapBtcChainTxToLogbookDrafts(tx, walletBoth);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.transactionType).toBe("transfer_in");
    expect(drafts[0]?.valueSats).toBe(25_000);
  });

  it("skips a pure consolidation when net is zero", () => {
    const txid = "3".repeat(64);
    const walletBoth = buildWalletAddressSet([ADDR_A, ADDR_B]);
    const tx: BtcChainTx = {
      txid,
      status: { confirmed: true, blockTime: 1_700_000_200 },
      vin: [{ prevout: { scriptpubkey_address: ADDR_A, value: 50_000 } }],
      vout: [{ scriptpubkey_address: ADDR_B, value: 50_000 }],
    };
    expect(mapBtcChainTxToLogbookDrafts(tx, walletBoth)).toHaveLength(0);
  });

  it("books only the fee on a same-wallet consolidation", () => {
    const txid = "4".repeat(64);
    const walletBoth = buildWalletAddressSet([ADDR_A, ADDR_B]);
    const tx: BtcChainTx = {
      txid,
      status: { confirmed: true, blockTime: 1_700_000_200 },
      vin: [{ prevout: { scriptpubkey_address: ADDR_A, value: 50_000 } }],
      vout: [{ scriptpubkey_address: ADDR_B, value: 49_800 }],
    };
    const drafts = mapBtcChainTxToLogbookDrafts(tx, walletBoth);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.transactionType).toBe("transfer_out");
    expect(drafts[0]?.valueSats).toBe(200);
  });

  it("skips unconfirmed by default", () => {
    const tx: BtcChainTx = {
      txid: "d".repeat(64),
      status: { confirmed: false },
      vin: [],
      vout: [{ scriptpubkey_address: ADDR_A, value: 1 }],
    };
    expect(mapBtcChainTxToLogbookDrafts(tx, wallet)).toHaveLength(0);
  });

  it("matches bech32 case-insensitively", () => {
    const upper = ADDR_A.toUpperCase();
    const set = buildWalletAddressSet([ADDR_A]);
    const txid = "f".repeat(64);
    const tx: BtcChainTx = {
      txid,
      status: { confirmed: true, blockTime: 1_700_000_200 },
      vin: [],
      vout: [{ scriptpubkey_address: upper, value: 1000 }],
    };
    const drafts = mapBtcChainTxToLogbookDrafts(tx, set);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.quantity).toBe("0.00001");
  });

  it("skips invalid txids without throwing", () => {
    const set = buildWalletAddressSet([ADDR_A]);
    const tx: BtcChainTx = {
      txid: "not-a-txid",
      status: { confirmed: true, blockTime: 1_700_000_200 },
      vin: [],
      vout: [{ scriptpubkey_address: ADDR_A, value: 1000 }],
    };
    expect(mapBtcChainTxToLogbookDrafts(tx, set)).toHaveLength(0);
  });
});

describe("planBtcWatchGrossLegHeal", () => {
  const txid = "e".repeat(64);

  it("nets legacy in+out legs into one spend", () => {
    const plans = planBtcWatchGrossLegHeal([
      {
        id: "in-1",
        externalRef: buildBtcLegacyLegExternalRef(txid, "in", 1),
        transactionType: "transfer_in",
        quantity: "0.01396251",
        transactionDate: "2026-08-09",
      },
      {
        id: "out-1",
        externalRef: buildBtcLegacyLegExternalRef(txid, "out", 0),
        transactionType: "transfer_out",
        quantity: "0.01411133",
        transactionDate: "2026-08-09",
      },
    ]);
    expect(plans).toHaveLength(1);
    expect(plans[0]?.deleteIds).toEqual(["in-1", "out-1"]);
    expect(plans[0]?.insert?.transactionType).toBe("transfer_out");
    expect(plans[0]?.insert?.externalRef).toBe(`btc:${txid}:out`);
    expect(plans[0]?.insert?.quantity).toBe("0.00014882");
  });

  it("leaves an already-netted single row alone", () => {
    expect(
      planBtcWatchGrossLegHeal([
        {
          id: "net-1",
          externalRef: buildBtcExternalRef(txid, "in"),
          transactionType: "transfer_in",
          quantity: "0.01",
          transactionDate: "2026-08-01",
        },
      ]),
    ).toEqual([]);
  });

  it("deletes a zero-net consolidation without inserting", () => {
    const plans = planBtcWatchGrossLegHeal([
      {
        id: "in-1",
        externalRef: buildBtcLegacyLegExternalRef(txid, "in", 0),
        transactionType: "transfer_in",
        quantity: "0.01",
        transactionDate: "2026-08-01",
      },
      {
        id: "out-1",
        externalRef: buildBtcLegacyLegExternalRef(txid, "out", 0),
        transactionType: "transfer_out",
        quantity: "0.01",
        transactionDate: "2026-08-01",
      },
    ]);
    expect(plans[0]?.deleteIds).toHaveLength(2);
    expect(plans[0]?.insert).toBeNull();
  });

  it("migrates a single legacy receive to the netted ref", () => {
    const plans = planBtcWatchGrossLegHeal([
      {
        id: "legacy-in",
        externalRef: buildBtcLegacyLegExternalRef(txid, "in", 0),
        transactionType: "transfer_in",
        quantity: "0.5",
        transactionDate: "2026-07-01",
      },
    ]);
    expect(plans[0]?.deleteIds).toEqual(["legacy-in"]);
    expect(plans[0]?.insert?.externalRef).toBe(`btc:${txid}:in`);
    expect(plans[0]?.insert?.quantity).toBe("0.5");
  });

  it("heals a BLAKE2b legacy leg as BTCB2", () => {
    const plans = planBtcWatchGrossLegHeal(
      [
        {
          id: "legacy-in",
          externalRef: `xbt:${txid}:in:0`,
          transactionType: "transfer_in",
          quantity: "0.5",
          transactionDate: "2026-07-01",
        },
      ],
      "xbt",
    );
    expect(plans[0]?.deleteIds).toEqual(["legacy-in"]);
    expect(plans[0]?.insert?.symbol).toBe("BTCB2");
    expect(plans[0]?.insert?.externalRef).toBe(`xbt:${txid}:in`);
  });
});

describe("dedupe + utxo sum", () => {
  it("dedupes by externalRef", () => {
    const txid = "e".repeat(64);
    const d = {
      externalRef: `btc:${txid}:in`,
      transactionType: "transfer_in" as const,
      quantity: "0.1",
      valueSats: 10_000_000,
      transactionDate: "2024-01-01",
      txid,
      direction: "in" as const,
      notes: "x",
      symbol: "BTC" as const,
    };
    expect(dedupeBtcLogbookDrafts([d, { ...d, quantity: "0.2" }])).toHaveLength(
      1,
    );
  });

  it("sums confirmed utxos and dedupes txid:vout", () => {
    const total = sumWalletUtxoSats([
      {
        txid: "a".repeat(64),
        vout: 0,
        valueSats: 100,
        status: { confirmed: true },
      },
      {
        txid: "a".repeat(64),
        vout: 0,
        valueSats: 100,
        status: { confirmed: true },
      },
      {
        txid: "b".repeat(64),
        vout: 0,
        valueSats: 50,
        status: { confirmed: false },
      },
    ]);
    expect(total).toBe(BigInt(100));
  });
});

describe("btcWatchLedgerSatsFromEvents", () => {
  it("sums signed sats without FIFO clipping", () => {
    expect(
      btcWatchLedgerSatsFromEvents([
        { transactionType: "transfer_out", quantity: "0.00100153" },
        { transactionType: "transfer_in", quantity: "0.00704575" },
      ]),
    ).toBe(BigInt(604422));
  });

  it("matches confirmed UTXO when chain rows already net", () => {
    expect(
      btcWatchLedgerSatsFromEvents([
        { transactionType: "transfer_in", quantity: "0.06804883" },
        { transactionType: "transfer_out", quantity: "0.00100153" },
      ]),
    ).toBe(BigInt(6_704_730));
    expect(
      btcWatchLedgerSatsFromEvents([
        { transactionType: "transfer_in", quantity: "0.06804883" },
      ]),
    ).toBe(BigInt(6_804_883));
  });
});
