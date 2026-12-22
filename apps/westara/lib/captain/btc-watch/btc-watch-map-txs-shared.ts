/**
 * Map Bitcoin chain activity → Westara logbook shapes (BTC wallet ledger).
 * Idempotency key: external_ref = btc:{txid}:{in|out} (one net row per tx).
 * Legacy per-leg refs `btc:{txid}:{in|out}:{n}` are still recognised for wipe/heal.
 *
 * Bitcoin only — no other assets.
 */

import {
  type BtcWalletChain,
  btcWalletBookSymbol,
  btcWalletChainOrBitcoin,
  btcWalletLedgerPrefix,
} from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  btcQuantityToSats,
  satsToBtcQuantity,
} from "@/lib/captain/btc-watch/btc-watch-shared";

export type BtcWatchTxDirection = "in" | "out";

export type BtcChainUtxo = {
  txid: string;
  vout: number;
  valueSats: number;
  status: { confirmed: boolean; blockTime?: number | null };
};

/** Minimal Esplora-like tx shape used by the mapper. */
export type BtcChainTx = {
  txid: string;
  status: { confirmed: boolean; blockTime?: number | null };
  vin: Array<{
    txid?: string;
    vout?: number;
    prevout?: { scriptpubkey_address?: string; value?: number } | null;
  }>;
  vout: Array<{
    scriptpubkey_address?: string;
    value?: number;
  }>;
};

export type BtcWatchLogbookDraft = {
  externalRef: string;
  transactionType: "transfer_in" | "transfer_out";
  /** BTC quantity as decimal string */
  quantity: string;
  /** Absolute sats moved for this side */
  valueSats: number;
  transactionDate: string; // YYYY-MM-DD UTC from block time
  txid: string;
  direction: BtcWatchTxDirection;
  notes: string;
  symbol: "BTC" | "BTCB2";
};

export type BtcWatchChainTxRef = {
  txid: string;
  direction: BtcWatchTxDirection;
  /** Set for pre-netting per-vin/vout refs; null for one-row-per-tx refs. */
  legacyLeg: number | null;
};

const CHAIN_TX_REF = /^(btc|xbt):([0-9a-f]{64}):(in|out)(?::(\d+))?$/i;

export function buildBtcExternalRef(
  txid: string,
  direction: BtcWatchTxDirection,
  prefix: "btc" | "xbt" = "btc",
): string {
  const id = txid.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(id)) {
    throw new Error("INVALID_TXID");
  }
  return `${prefix}:${id}:${direction}`;
}

/** Pre-netting per-leg ref — wipe/heal only. */
export function buildBtcLegacyLegExternalRef(
  txid: string,
  direction: BtcWatchTxDirection,
  n: number,
): string {
  const id = txid.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(id)) {
    throw new Error("INVALID_TXID");
  }
  if (!Number.isInteger(n) || n < 0) {
    throw new Error("INVALID_VOUT_VIN");
  }
  return `btc:${id}:${direction}:${n}`;
}

function ledgerPrefix(chain: BtcWalletChain | undefined): "btc" | "xbt" {
  return btcWalletLedgerPrefix(btcWalletChainOrBitcoin(chain));
}

export function parseBtcWatchChainTxRef(
  ref: string | null | undefined,
): BtcWatchChainTxRef | null {
  if (!ref) return null;
  const match = CHAIN_TX_REF.exec(ref.trim());
  if (!match) return null;
  const txid = match[2]?.toLowerCase() ?? "";
  const direction = match[3]?.toLowerCase();
  if (!txid || (direction !== "in" && direction !== "out")) return null;
  const legRaw = match[4];
  return {
    txid,
    direction,
    legacyLeg: legRaw != null ? Number(legRaw) : null,
  };
}

/**
 * Stable per-account reconcile key (one adjustment row, replaced each sync).
 * Chain UTXO balance is source of truth for quantity.
 */
export function buildBtcReconcileExternalRef(
  accountId: string,
  prefix: "btc" | "xbt" = "btc",
): string {
  const id = accountId.trim();
  if (!id) throw new Error("INVALID_ACCOUNT_ID");
  return `${prefix}:reconcile:${id}`;
}

/** Stable notes on the synthetic UTXO plug — not a chain memo. */
export const BTC_WATCH_RECONCILE_NOTES = "On-chain balance reconciliation";

export function isBtcWatchReconcileExternalRef(
  ref: string | null | undefined,
): boolean {
  if (!ref) return false;
  for (const prefix of ["btc", "xbt"] as const) {
    const head = `${prefix}:reconcile:`;
    if (ref.startsWith(head) && ref.length > head.length) return true;
  }
  return false;
}

/**
 * True for watch-only import / reconcile external_ref (safe to wipe on disconnect).
 * Strict shapes only — never match arbitrary `btc:…` broker-style refs.
 *   - `btc:{64hex}:(in|out)` (net per tx)
 *   - `btc:{64hex}:(in|out):{n}` (legacy per-leg)
 *   - `btc:reconcile:{accountId}`
 */
export function isBtcWatchImportExternalRef(
  ref: string | null | undefined,
): boolean {
  if (!ref) return false;
  if (isBtcWatchReconcileExternalRef(ref)) return true;
  return parseBtcWatchChainTxRef(ref) != null;
}

/** Synthetic UTXO plug — never present as a Transfer in/out. */
export function isBtcWatchReconcileRow(input: {
  externalRef?: string | null;
  notes?: string | null;
}): boolean {
  if (isBtcWatchReconcileExternalRef(input.externalRef)) return true;
  if (input.externalRef?.trim()) return false;
  return input.notes?.trim() === BTC_WATCH_RECONCILE_NOTES;
}

/**
 * Signed BTC quantity on a watch-only ledger in integer sats.
 * FIFO open qty can clip a same-day spend and invent a fake transfer — do not
 * use it to decide the UTXO plug.
 */
export function btcWatchLedgerSatsFromEvents(
  rows: readonly {
    transactionType: string;
    quantity: string | number;
  }[],
): bigint {
  let total = BigInt(0);
  for (const row of rows) {
    let qtySats: bigint;
    try {
      const raw =
        typeof row.quantity === "number"
          ? Math.abs(row.quantity).toFixed(8)
          : String(row.quantity).trim().replace(/^-/, "");
      qtySats = btcQuantityToSats(raw);
    } catch {
      continue;
    }
    if (qtySats === BigInt(0)) continue;
    switch (row.transactionType) {
      case "buy":
      case "transfer_in":
      case "opening_balance":
        total += qtySats;
        break;
      case "sell":
      case "transfer_out":
        total -= qtySats;
        break;
      default:
        break;
    }
  }
  return total;
}

/**
 * Watch-only chain/reconcile transfer_out is a location move, not a sale.
 * Manual transfer_out on the same wallet still realizes.
 */
export function isBtcWatchNonRealizingExit(
  transactionType: string,
  externalRef?: string | null,
): boolean {
  return (
    transactionType === "transfer_out" &&
    isBtcWatchImportExternalRef(externalRef)
  );
}

function utcDateFromUnix(sec: number | null | undefined): string | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  return new Date(sec * 1000).toISOString().slice(0, 10);
}

function chainDraftNotes(txid: string, direction: BtcWatchTxDirection): string {
  const short = txid.slice(0, 8);
  return direction === "in"
    ? `On-chain receive · ${short}…`
    : `On-chain spend · ${short}…`;
}

function draftFromNet(input: {
  txid: string;
  netSats: bigint;
  transactionDate: string;
  chain?: BtcWalletChain;
}): BtcWatchLogbookDraft | null {
  const { txid, netSats, transactionDate } = input;
  if (netSats === BigInt(0)) return null;
  const chain = btcWalletChainOrBitcoin(input.chain);
  const direction: BtcWatchTxDirection = netSats > BigInt(0) ? "in" : "out";
  const abs = netSats > BigInt(0) ? netSats : -netSats;
  return {
    externalRef: buildBtcExternalRef(txid, direction, ledgerPrefix(chain)),
    transactionType: direction === "in" ? "transfer_in" : "transfer_out",
    quantity: satsToBtcQuantity(abs),
    valueSats: Number(abs),
    transactionDate,
    txid,
    direction,
    notes: chainDraftNotes(txid, direction),
    symbol: btcWalletBookSymbol(chain),
  };
}

/**
 * Normalize Bitcoin addresses for set membership.
 * Bech32 (bc1…) is case-insensitive; base58 (1… / 3…) is case-sensitive.
 */
export function normalizeBtcAddressForMatch(address: string): string {
  const a = address.trim();
  if (a.length >= 3 && a.slice(0, 3).toLowerCase() === "bc1") {
    return a.toLowerCase();
  }
  return a;
}

/** Build a wallet address set with bech32 lowercasing applied. */
export function buildWalletAddressSet(
  addresses: Iterable<string>,
): Set<string> {
  const set = new Set<string>();
  for (const a of addresses) {
    set.add(normalizeBtcAddressForMatch(a));
  }
  return set;
}

/**
 * Map one confirmed Bitcoin transaction against a set of wallet addresses.
 * Emits **one** draft for the wallet net (change is not a second row).
 * `walletAddresses` should be built via {@link buildWalletAddressSet}.
 */
export function mapBtcChainTxToLogbookDrafts(
  tx: BtcChainTx,
  walletAddresses: ReadonlySet<string>,
  options?: { skipUnconfirmed?: boolean; chain?: BtcWalletChain },
): BtcWatchLogbookDraft[] {
  const skipUnconfirmed = options?.skipUnconfirmed !== false;
  if (skipUnconfirmed && !tx.status.confirmed) return [];

  const date =
    utcDateFromUnix(tx.status.blockTime) ??
    new Date().toISOString().slice(0, 10);

  const rawTxid =
    typeof tx.txid === "string" ? tx.txid.trim().toLowerCase() : "";
  // Never throw out of mapper — one bad Esplora row must not abort whole sync
  if (!/^[0-9a-f]{64}$/.test(rawTxid)) return [];
  const txid = rawTxid;

  let inSats = BigInt(0);
  let outSats = BigInt(0);

  for (const out of tx.vout) {
    const addr = out?.scriptpubkey_address
      ? normalizeBtcAddressForMatch(out.scriptpubkey_address)
      : undefined;
    const value = Math.trunc(Number(out?.value ?? 0));
    if (!addr || !walletAddresses.has(addr) || value <= 0) continue;
    inSats += BigInt(value);
  }

  for (const vin of tx.vin) {
    const rawAddr = vin?.prevout?.scriptpubkey_address;
    const addr = rawAddr ? normalizeBtcAddressForMatch(rawAddr) : undefined;
    const value = Math.trunc(Number(vin?.prevout?.value ?? 0));
    if (!addr || !walletAddresses.has(addr) || value <= 0) continue;
    outSats += BigInt(value);
  }

  const draft = draftFromNet({
    txid,
    netSats: inSats - outSats,
    transactionDate: date,
    chain: options?.chain,
  });
  return draft ? [draft] : [];
}

/** Sum confirmed UTXO value for wallet addresses (dedupe by txid:vout). */
export function sumWalletUtxoSats(
  utxos: readonly BtcChainUtxo[],
  options?: { confirmedOnly?: boolean },
): bigint {
  const confirmedOnly = options?.confirmedOnly !== false;
  const seen = new Set<string>();
  let total = BigInt(0);
  for (const u of utxos) {
    if (confirmedOnly && !u.status.confirmed) continue;
    const sats = Math.trunc(Number(u.valueSats));
    if (!(sats > 0)) continue;
    const txid = typeof u.txid === "string" ? u.txid.toLowerCase() : "";
    if (!/^[0-9a-f]{64}$/.test(txid)) continue;
    const key = `${txid}:${u.vout}`;
    if (seen.has(key)) continue;
    seen.add(key);
    total += BigInt(sats);
  }
  return total;
}

/**
 * Deduplicate drafts by externalRef (stable last-write wins).
 */
export function dedupeBtcLogbookDrafts(
  drafts: readonly BtcWatchLogbookDraft[],
): BtcWatchLogbookDraft[] {
  const map = new Map<string, BtcWatchLogbookDraft>();
  for (const d of drafts) {
    map.set(d.externalRef, d);
  }
  return [...map.values()].sort((a, b) =>
    a.transactionDate === b.transactionDate
      ? a.externalRef.localeCompare(b.externalRef)
      : a.transactionDate.localeCompare(b.transactionDate),
  );
}

export type BtcWatchLedgerHealRow = {
  id: string;
  externalRef: string | null;
  transactionType: string;
  quantity: string | number;
  transactionDate: string;
};

export type BtcWatchHealPlan = {
  txid: string;
  deleteIds: string[];
  insert: BtcWatchLogbookDraft | null;
};

/**
 * Collapse legacy per-leg (or mixed in+out) watch rows for one txid into the
 * netted one-row shape. Already-netted single rows are left alone.
 */
export function planBtcWatchGrossLegHeal(
  rows: readonly BtcWatchLedgerHealRow[],
  chain?: BtcWalletChain,
): BtcWatchHealPlan[] {
  const byTxid = new Map<string, BtcWatchLedgerHealRow[]>();
  for (const row of rows) {
    const parsed = parseBtcWatchChainTxRef(row.externalRef);
    if (!parsed) continue;
    const list = byTxid.get(parsed.txid) ?? [];
    list.push(row);
    byTxid.set(parsed.txid, list);
  }

  const plans: BtcWatchHealPlan[] = [];
  for (const [txid, group] of byTxid) {
    const parsedList = group.flatMap((row) => {
      const parsed = parseBtcWatchChainTxRef(row.externalRef);
      return parsed ? [{ row, parsed }] : [];
    });
    const hasLegacy = parsedList.some((item) => item.parsed.legacyLeg != null);
    if (!hasLegacy && group.length === 1) continue;

    let inSats = BigInt(0);
    let outSats = BigInt(0);
    let date = group[0]?.transactionDate ?? "";
    for (const { row, parsed } of parsedList) {
      let sats = BigInt(0);
      try {
        sats = btcQuantityToSats(row.quantity);
      } catch {
        continue;
      }
      if (parsed.direction === "in") inSats += sats;
      else outSats += sats;
      if (row.transactionDate && (!date || row.transactionDate < date)) {
        date = row.transactionDate;
      }
    }

    plans.push({
      txid,
      deleteIds: group.map((row) => row.id),
      insert: draftFromNet({
        txid,
        netSats: inSats - outSats,
        transactionDate: date || new Date().toISOString().slice(0, 10),
        chain,
      }),
    });
  }
  return plans;
}
