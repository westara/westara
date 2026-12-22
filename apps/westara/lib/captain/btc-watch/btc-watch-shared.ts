/**
 * Watch-only connection — client-safe types.
 *
 * The account chain is `accounts.network`: Bitcoin BTC or Bitcoin XBT.
 * No Lightning, Liquid, or other coins. Extended public keys (zpub preferred).
 */

export const BTC_WATCH_NETWORK = "bitcoin" as const;

/** BIP script families we derive for Bitcoin mainnet. */
export type BtcWatchScriptType = "p2wpkh" | "p2sh-p2wpkh" | "p2pkh";

export type BtcWatchIndexerType = "platform" | "esplora";

export type BtcWatchConnectionStatus = "active" | "error" | "disconnected";

export type BtcWatchExtendedKeyPrefix = "zpub" | "ypub" | "xpub";

export const BTC_WATCH_DEFAULT_GAP_LIMIT = 20;
/** Hard ceiling per chain (receive / change) — DoS bound. */
export const BTC_WATCH_MAX_ADDRESS_INDEX = 200;
export const BTC_WATCH_MAX_ACCOUNTS_PER_USER_DEFAULT = 5;

export const BTC_WATCH_SCRIPT_TYPES = [
  "p2wpkh",
  "p2sh-p2wpkh",
  "p2pkh",
] as const satisfies readonly BtcWatchScriptType[];

/** Captain-facing script labels (EN source; i18n wraps later). */
export const BTC_WATCH_SCRIPT_LABELS: Record<BtcWatchScriptType, string> = {
  p2wpkh: "Native SegWit (BIP84)",
  "p2sh-p2wpkh": "Nested SegWit (BIP49)",
  p2pkh: "Legacy (BIP44)",
};

export type BtcWatchConnectionPublic = {
  id: string;
  accountId: string;
  /** BIP32 key fingerprint — 8 lowercase hex. Never the full extended key. */
  fingerprint: string;
  scriptType: BtcWatchScriptType;
  accountIndex: number;
  gapLimit: number;
  indexerType: BtcWatchIndexerType;
  /** Hostname only when custom Esplora; null for platform default. */
  indexerDisplayHost: string | null;
  status: BtcWatchConnectionStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  highestReceiveIndex: number;
  highestChangeIndex: number;
  balanceSats: string;
  createdAt: string;
  updatedAt: string;
};

export type BtcWatchConnectInput = {
  accountId: string;
  /** Raw zpub / ypub / xpub string (trimmed by parser). */
  extendedPublicKey: string;
  /**
   * Required when prefix is `xpub`. Ignored for zpub (forced p2wpkh) and ypub
   * (forced p2sh-p2wpkh).
   */
  scriptType?: BtcWatchScriptType;
  accountIndex?: number;
  gapLimit?: number;
  /** Omit or null → platform `BTC_ESPLORA_URL`. */
  customEsploraUrl?: string | null;
  /**
   * When true, delete all BTC Logbook rows on this account before connect
   * (manual + imports) so on-chain history is the sole ledger.
   */
  replaceBtcLedger?: boolean;
};

/** Soft lastError when multi-tick history scan will continue on next run. */
export const BTC_WATCH_PARTIAL_SYNC_MESSAGE =
  "Large wallet — history sync continuing on next run";

/**
 * Soft lastError when history finished but UTXO balance pass timed out.
 * Distinct from history partial so resume cannot skip history by mistake
 * (e.g. budget hit at cursor 0 before any address was scanned).
 */
export const BTC_WATCH_BALANCE_PARTIAL_MESSAGE =
  "Large wallet — balance sync continuing on next run";

export function isBtcWatchScriptType(v: unknown): v is BtcWatchScriptType {
  return v === "p2wpkh" || v === "p2sh-p2wpkh" || v === "p2pkh";
}

export function isBtcWatchIndexerType(v: unknown): v is BtcWatchIndexerType {
  return v === "platform" || v === "esplora";
}

export function isBtcWatchConnectionStatus(
  v: unknown,
): v is BtcWatchConnectionStatus {
  return v === "active" || v === "error" || v === "disconnected";
}

const SATS_PER_BTC = BigInt(100_000_000);
const ZERO = BigInt(0);

/** Sats → BTC quantity string suitable for logbook numeric fields. */
export function satsToBtcQuantity(sats: number | bigint): string {
  const n = typeof sats === "bigint" ? sats : BigInt(Math.trunc(sats));
  if (n < ZERO) throw new Error("NEGATIVE_SATS");
  const whole = n / SATS_PER_BTC;
  const frac = n % SATS_PER_BTC;
  if (frac === ZERO) return whole.toString();
  return `${whole}.${frac.toString().padStart(8, "0").replace(/0+$/, "")}`;
}

export function btcQuantityToSats(qty: string | number): bigint {
  const s = typeof qty === "number" ? qty.toFixed(8) : qty.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error("INVALID_BTC_QUANTITY");
  const [w, f = ""] = s.split(".");
  const frac = `${f}00000000`.slice(0, 8);
  return BigInt(w) * SATS_PER_BTC + BigInt(frac);
}
