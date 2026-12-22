/**
 * Datenstand panel (Einstellungen → Integrationen). Client-safe and pure.
 *
 * Answers "are my feeds current?" for five sources. Snapshots and rows carry
 * timestamps and status codes only: no host, provider, bank, IBAN, error text
 * or count ever enters this module's output types.
 */

import { BTC_WATCH_BALANCE_RESUME_MAX_MS } from "@/lib/captain/btc-watch/btc-watch-sync-resume-shared";
import { FX_DB_MAX_GAP_DAYS } from "@/lib/captain/fx/fx-shared";
import {
  isEuEquitySessionOpen,
  isUsEquitySessionOpen,
} from "@/lib/captain/pricing/market-session-shared";
import {
  parsePriceTimestamp,
  priceCacheTtlMs,
} from "@/lib/captain/pricing/price-ttl-shared";

export type DataStatusState =
  | "live"
  | "delayed"
  | "down"
  | "noPrice"
  | "error"
  | "notConnected";

export type DataStatusRowId =
  | "equities"
  | "fx"
  | "btcPrice"
  | "btcChain"
  | "bank";

/** Feed counts as down after this age while it should be running. */
export const DATENSTAND_DOWN_AFTER_MS = 2 * 60 * 60 * 1000;
/** ECB reference older than this many calendar days reads Verzögert. */
export const DATENSTAND_FX_DELAYED_AFTER_DAYS = 4;
/** FX reference older than this reads Down (matches the DB gap limit). */
export const DATENSTAND_FX_DOWN_AFTER_DAYS = FX_DB_MAX_GAP_DAYS;
export const DATENSTAND_CHAIN_MAX_AGE_MS = BTC_WATCH_BALANCE_RESUME_MAX_MS;
export const DATENSTAND_BANK_MAX_AGE_MS = 48 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Minimal chain connection: status and last good sync only. */
export type DataStatusChainInput = {
  status: string;
  lastSuccessSyncedAt: string | null;
};

/** Minimal bank connection: status and last sync only. */
export type DataStatusBankInput = {
  status: string;
  lastSyncedAt: string | null;
};

export type DataStatusSnapshot = {
  /** Newest price_cache mark with asset_class <> bitcoin (ISO). */
  equitiesFetchedAt: string | null;
  /** Newest price_cache mark with asset_class = bitcoin (ISO). */
  bitcoinFetchedAt: string | null;
  /** Freshest trusted (non-fallback) FX row. */
  fx: { fetchedAt: string; asOfDate: string } | null;
  chain: readonly DataStatusChainInput[];
  bank: readonly DataStatusBankInput[];
};

export type DataStatusRow = {
  id: DataStatusRowId;
  state: DataStatusState;
  /** ISO time of the newest good update, or null. */
  updatedAt: string | null;
  /** FX only: ECB reference day (YYYY-MM-DD). */
  referenceDate: string | null;
};

export type DataStatusClassification = Pick<
  DataStatusRow,
  "state" | "updatedAt" | "referenceDate"
>;

export const EMPTY_DATA_STATUS_SNAPSHOT: DataStatusSnapshot = {
  equitiesFetchedAt: null,
  bitcoinFetchedAt: null,
  fx: null,
  chain: [],
  bank: [],
};

function result(
  state: DataStatusState,
  updatedAt: string | null,
  referenceDate: string | null = null,
): DataStatusClassification {
  return { state, updatedAt, referenceDate };
}

function newestIso(values: readonly (string | null | undefined)[]): {
  iso: string;
  ts: number;
} | null {
  let best: { iso: string; ts: number } | null = null;
  for (const value of values) {
    const ts = parsePriceTimestamp(value);
    if (ts == null || value == null) continue;
    if (best == null || ts > best.ts) best = { iso: value, ts };
  }
  return best;
}

/** Equities (session-aware) and Bitcoin BTC price (always running). */
export function classifyPriceFeed(input: {
  kind: "equities" | "bitcoin";
  newestFetchedAt: string | null;
  now: number;
}): DataStatusClassification {
  const ts = parsePriceTimestamp(input.newestFetchedAt);
  if (ts == null || input.newestFetchedAt == null) {
    return result("noPrice", null);
  }
  const age = Math.max(0, input.now - ts);
  const at = new Date(input.now);
  const shouldRun =
    input.kind === "bitcoin" ||
    isEuEquitySessionOpen(at) ||
    isUsEquitySessionOpen(at);

  if (shouldRun && age > DATENSTAND_DOWN_AFTER_MS) {
    return result("down", input.newestFetchedAt);
  }
  const withinLive =
    age <= priceCacheTtlMs(input.kind === "bitcoin" ? "bitcoin" : "stock");
  // A closed equity session never reads live (same rule as the badge).
  if (withinLive && shouldRun) return result("live", input.newestFetchedAt);
  return result("delayed", input.newestFetchedAt);
}

function utcDayStart(ms: number): number {
  return Math.floor(ms / DAY_MS) * DAY_MS;
}

/**
 * ECB is a daily reference. `live` here means "reference current"; the panel
 * labels it as a reference, never as a live feed.
 */
export function classifyFx(input: {
  fx: DataStatusSnapshot["fx"];
  now: number;
}): DataStatusClassification {
  if (input.fx == null) return result("noPrice", null);
  const asOf = Date.parse(`${input.fx.asOfDate}T00:00:00Z`);
  if (!Number.isFinite(asOf)) return result("noPrice", null);
  const days = Math.max(
    0,
    Math.floor((utcDayStart(input.now) - asOf) / DAY_MS),
  );
  const state: DataStatusState =
    days > DATENSTAND_FX_DOWN_AFTER_DAYS
      ? "down"
      : days > DATENSTAND_FX_DELAYED_AFTER_DAYS
        ? "delayed"
        : "live";
  return result(state, input.fx.fetchedAt, input.fx.asOfDate);
}

export function classifyChain(input: {
  connections: readonly DataStatusChainInput[];
  now: number;
}): DataStatusClassification {
  const active = input.connections.filter((c) => c.status !== "disconnected");
  if (active.length === 0) return result("notConnected", null);
  const newest = newestIso(active.map((c) => c.lastSuccessSyncedAt));
  const recent =
    newest != null && input.now - newest.ts <= DATENSTAND_CHAIN_MAX_AGE_MS;
  if (recent) return result("live", newest.iso);
  if (active.some((c) => c.status === "error")) {
    return result("error", newest?.iso ?? null);
  }
  return result("delayed", newest?.iso ?? null);
}

export function classifyBank(input: {
  connections: readonly DataStatusBankInput[];
  now: number;
}): DataStatusClassification {
  const active = input.connections.filter((c) => c.status !== "revoked");
  if (active.length === 0) return result("notConnected", null);
  const newest = newestIso(active.map((c) => c.lastSyncedAt));
  const within = (iso: string | null) => {
    const ts = parsePriceTimestamp(iso);
    return ts != null && input.now - ts <= DATENSTAND_BANK_MAX_AGE_MS;
  };
  const linkedRecent = active.some(
    (c) => c.status === "linked" && within(c.lastSyncedAt),
  );
  if (linkedRecent) return result("live", newest?.iso ?? null);
  if (active.some((c) => c.status === "error")) {
    return result("error", newest?.iso ?? null);
  }
  if (newest != null && within(newest.iso)) return result("live", newest.iso);
  return result("delayed", newest?.iso ?? null);
}

/** Strip bank rows to status + last sync. Drops names, IBANs, errors, ids. */
export function toBankStatusInputs(
  connections: readonly { status: string; lastSyncedAt: string | null }[],
): DataStatusBankInput[] {
  return connections.map((c) => ({
    status: c.status,
    lastSyncedAt: c.lastSyncedAt ?? null,
  }));
}

/** Fixed order: equities, fx, btcPrice, btcChain, bank. */
export function buildDataStatusRows(
  snapshot: DataStatusSnapshot,
  now: number,
): DataStatusRow[] {
  return [
    {
      id: "equities",
      ...classifyPriceFeed({
        kind: "equities",
        newestFetchedAt: snapshot.equitiesFetchedAt,
        now,
      }),
    },
    { id: "fx", ...classifyFx({ fx: snapshot.fx, now }) },
    {
      id: "btcPrice",
      ...classifyPriceFeed({
        kind: "bitcoin",
        newestFetchedAt: snapshot.bitcoinFetchedAt,
        now,
      }),
    },
    {
      id: "btcChain",
      ...classifyChain({ connections: snapshot.chain, now }),
    },
    { id: "bank", ...classifyBank({ connections: snapshot.bank, now }) },
  ];
}
