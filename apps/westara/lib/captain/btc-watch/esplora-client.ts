import "server-only";

/**
 * Bitcoin Esplora HTTP vendor adapter (mempool / Blockstream-compatible).
 * Bitcoin mainnet only.
 */

import type { BtcChainIndexer } from "@/lib/captain/btc-watch/btc-chain-indexer";
import {
  btcWatchLogInfo,
  btcWatchLogWarn,
} from "@/lib/captain/btc-watch/btc-watch-log";
import type {
  BtcChainTx,
  BtcChainUtxo,
} from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import {
  attachEsploraFailoverHost,
  buildPlatformEsploraFailoverUrls,
  createEsploraFailoverSession,
  type EsploraFailoverSession,
  esploraFailoverHostname,
  isBitcoinEsploraFallbackError,
  isXbtEsploraFallbackError,
  runEsploraWithFailover,
} from "@/lib/captain/btc-watch/esplora-failover-shared";
import {
  BTC_ESPLORA_NO_PUBLIC_FALLBACK_ENV,
  isEsploraNoPublicFallback,
  resolveEsploraFallbackHosts,
} from "@/lib/captain/btc-watch/esplora-hosts-config";
import {
  ESPLORA_TRANSIENT_MAX_RETRIES,
  esploraRetryDelayMs,
  esploraTransportRetryLimit,
  isEsploraTransientStatus,
} from "@/lib/captain/btc-watch/esplora-retry-shared";
import { assertEsploraHostIsPublic } from "@/lib/captain/btc-watch/esplora-url-guard";
import { isSovereign } from "@/lib/deployment/mode";
import {
  policyBtcWatchCustomIndexerAllowed,
  policyBtcWatchSyncEnabled,
  policyPlatformEsploraBaseUrl,
  policyXbtPlatformEsploraBaseUrl,
} from "@/lib/ops/platform-policy";

const DEFAULT_TIMEOUT_MS = 12_000;
/**
 * Address lookups on a platform list. The Bitcoin XBT primary answers
 * `/blocks/tip/height` and then holds `/address` open until the socket dies.
 * Four seconds is enough for mempool.guide and mempool.kilombino.com, and
 * short enough that one hung host does not eat the sync budget.
 */
const FAILOVER_ADDRESS_TIMEOUT_MS = 4_000;
/** Hard cap per address to bound sync cost. */
const MAX_TXS_PER_ADDRESS = 500;
/**
 * Electrum-backed mempool pages (10 txs, a full get_history and 10 prevout
 * lookups each) measured 1.1 s min, 2.6 s median, 4.7 s max. Older pages get
 * more room than the 4 s address timeout so one slow page does not demote
 * the host for the whole run.
 */
const AFTER_TXID_PAGE_TIMEOUT_MS = 8_000;
/** How long a base is remembered as having no /txs/chain route. */
const CHAIN_ROUTE_MEMO_TTL_MS = 15 * 60_000;
/** Bases whose /txs/chain answered 404/405/501, value = expiry (epoch ms). */
const chainRouteUnsupportedUntil = new Map<string, number>();
/** Per-response cap; a 25-tx page with prevouts stays well below this. */
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

function joinUrl(base: string, path: string): string {
  const b = base.replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function readCappedText(res: Response): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    await res.body?.cancel();
    throw new Error("ESPLORA_RESPONSE_TOO_LARGE");
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error("ESPLORA_RESPONSE_TOO_LARGE");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function isEsploraTerminalError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.message.startsWith("ESPLORA_HTTP_") ||
      err.message === "ESPLORA_REDIRECT_BLOCKED" ||
      err.message === "ESPLORA_RESPONSE_TOO_LARGE" ||
      err.message === "ESPLORA_JSON_INVALID")
  );
}

/**
 * GET with abort timeout + retries on 429/503 (public mempool rate limits).
 * Redirects are refused so a custom host cannot bounce requests elsewhere.
 */
async function esploraGet<T>(
  baseUrl: string,
  path: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  networkRetries = ESPLORA_TRANSIENT_MAX_RETRIES,
): Promise<T> {
  let lastStatus = 0;
  for (let attempt = 0; attempt <= ESPLORA_TRANSIENT_MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(joinUrl(baseUrl, path), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
        redirect: "manual",
        credentials: "omit",
      });
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel();
        throw attachEsploraFailoverHost(
          new Error("ESPLORA_REDIRECT_BLOCKED"),
          baseUrl,
        );
      }
      if (res.ok) {
        const text = await readCappedText(res);
        try {
          return JSON.parse(text) as T;
        } catch {
          throw attachEsploraFailoverHost(
            new Error("ESPLORA_JSON_INVALID"),
            baseUrl,
          );
        }
      }
      lastStatus = res.status;
      if (
        isEsploraTransientStatus(res.status) &&
        attempt < ESPLORA_TRANSIENT_MAX_RETRIES
      ) {
        await sleep(
          esploraRetryDelayMs(attempt, res.headers.get("retry-after")),
        );
        continue;
      }
      throw attachEsploraFailoverHost(
        new Error(`ESPLORA_HTTP_${res.status}`),
        baseUrl,
      );
    } catch (err) {
      const hosted = attachEsploraFailoverHost(err, baseUrl);
      if (isEsploraTerminalError(hosted)) throw hosted;
      // Abort / network — one more retry for transient transport errors
      if (attempt < networkRetries) {
        await sleep(esploraRetryDelayMs(attempt, null));
        continue;
      }
      throw hosted instanceof Error
        ? hosted
        : attachEsploraFailoverHost(new Error("ESPLORA_FETCH_FAILED"), baseUrl);
    } finally {
      clearTimeout(timer);
    }
  }
  throw attachEsploraFailoverHost(
    new Error(
      lastStatus > 0 ? `ESPLORA_HTTP_${lastStatus}` : "ESPLORA_FETCH_FAILED",
    ),
    baseUrl,
  );
}

type EsploraUtxo = {
  txid: string;
  vout: number;
  value: number;
  status: { confirmed: boolean; block_time?: number };
};

type EsploraTx = {
  txid: string;
  status: { confirmed: boolean; block_time?: number };
  vin: Array<{
    txid?: string;
    vout?: number;
    prevout?: {
      scriptpubkey_address?: string;
      value?: number;
    } | null;
  }>;
  vout: Array<{
    scriptpubkey_address?: string;
    value?: number;
  }>;
};

function mapUtxo(u: EsploraUtxo): BtcChainUtxo {
  return {
    txid: u.txid,
    vout: u.vout,
    valueSats: u.value,
    status: {
      confirmed: !!u.status?.confirmed,
      blockTime: u.status?.block_time ?? null,
    },
  };
}

function mapTx(t: EsploraTx): BtcChainTx {
  return {
    txid: t.txid,
    status: {
      confirmed: !!t.status?.confirmed,
      blockTime: t.status?.block_time ?? null,
    },
    vin: t.vin ?? [],
    vout: t.vout ?? [],
  };
}

/** 404/405/501 on /txs/chain means end of history, not a failed request. */
function isEsploraChainHistoryEndError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.message === "ESPLORA_HTTP_404" ||
      err.message === "ESPLORA_HTTP_405" ||
      err.message === "ESPLORA_HTTP_501")
  );
}

function chainRouteIsUnsupported(base: string): boolean {
  const until = chainRouteUnsupportedUntil.get(base);
  if (until === undefined) return false;
  if (until <= Date.now()) {
    chainRouteUnsupportedUntil.delete(base);
    return false;
  }
  return true;
}

type EsploraAddressStats = {
  chain_stats?: { tx_count?: number };
  mempool_stats?: { tx_count?: number };
};

/**
 * Full history length (confirmed + mempool) from GET /address/:a. Electrum
 * mode derives both counts from get_history. Null when the call fails or the
 * body has no usable counts; the other stop rules then apply.
 */
async function readExpectedTxCount(
  base: string,
  enc: string,
  timeoutMs: number,
): Promise<number | null> {
  try {
    const stats = await esploraGet<EsploraAddressStats>(
      base,
      `/address/${enc}`,
      timeoutMs,
      0,
    );
    const chain = stats?.chain_stats?.tx_count;
    const mempool = stats?.mempool_stats?.tx_count ?? 0;
    if (
      typeof chain !== "number" ||
      !Number.isFinite(chain) ||
      typeof mempool !== "number" ||
      !Number.isFinite(mempool)
    ) {
      return null;
    }
    return Math.max(0, chain + mempool);
  } catch {
    return null;
  }
}

/**
 * Paginate address history: first page is /txs (mempool + chain), then
 * Esplora's /txs/chain/{last}. A host that answers 404/405/501 there (stock
 * mempool 3.3.2 in Electrum mode has no such route) is paged with
 * /txs?after_txid={last tx of the previous page} instead, 10 per page. That
 * parameter is only tried after the chain route 404s: real Esplora ignores it
 * and would repeat page one. In after_txid mode paging stops on the
 * tx_count from /address/:a, an empty page, a page with no new txid, a
 * repeated tail (Electrum's `if (pos)` echo), the sync deadline, or
 * MAX_TXS_PER_ADDRESS. A 404/405/501 on an after_txid page ends history and
 * keeps what was fetched. A 404 on the first /txs call still throws.
 */
export async function fetchEsploraAddressTxs(
  baseUrl: string,
  address: string,
  networkRetries = ESPLORA_TRANSIENT_MAX_RETRIES,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  options?: { deadlineMs?: number },
): Promise<BtcChainTx[]> {
  const base = baseUrl.replace(/\/+$/, "");
  const enc = encodeURIComponent(address);
  const seen = new Set<string>();
  const out: BtcChainTx[] = [];

  const first = await esploraGet<EsploraTx[]>(
    base,
    `/address/${enc}/txs`,
    timeoutMs,
    networkRetries,
  );
  const page0 = Array.isArray(first) ? first : [];
  for (const t of page0) {
    if (!t?.txid || seen.has(t.txid)) continue;
    seen.add(t.txid);
    out.push(mapTx(t));
  }

  let afterMode = chainRouteIsUnsupported(base);
  let lastTxid = page0[page0.length - 1]?.txid;
  let cursor = afterMode
    ? lastTxid
    : [...page0].reverse().find((t) => t.status?.confirmed)?.txid;
  let expected: number | null | undefined;
  let stopReason: "cap" | "budget" | "ended" = "ended";
  const pageTimeoutMs = Math.max(timeoutMs, AFTER_TXID_PAGE_TIMEOUT_MS);

  while (cursor) {
    if (out.length >= MAX_TXS_PER_ADDRESS) {
      stopReason = "cap";
      break;
    }
    if (afterMode) {
      if (expected === undefined) {
        expected = await readExpectedTxCount(base, enc, timeoutMs);
      }
      if (expected !== null && out.length >= expected) break;
      if (
        options?.deadlineMs !== undefined &&
        Date.now() >= options.deadlineMs
      ) {
        stopReason = "budget";
        break;
      }
    }
    let next: EsploraTx[];
    try {
      next = await esploraGet<EsploraTx[]>(
        base,
        afterMode
          ? `/address/${enc}/txs?after_txid=${encodeURIComponent(cursor)}`
          : `/address/${enc}/txs/chain/${cursor}`,
        afterMode ? pageTimeoutMs : timeoutMs,
        networkRetries,
      );
    } catch (err) {
      if (!isEsploraChainHistoryEndError(err)) throw err;
      if (afterMode || !lastTxid) break;
      chainRouteUnsupportedUntil.set(
        base,
        Date.now() + CHAIN_ROUTE_MEMO_TTL_MS,
      );
      afterMode = true;
      cursor = lastTxid;
      continue;
    }
    const page = Array.isArray(next) ? next : [];
    if (page.length === 0) break;
    const tail = page[page.length - 1];
    const tailWasSeen = afterMode && !!tail?.txid && seen.has(tail.txid);
    let added = 0;
    for (const t of page) {
      if (!t?.txid || seen.has(t.txid)) continue;
      seen.add(t.txid);
      out.push(mapTx(t));
      added++;
      if (out.length >= MAX_TXS_PER_ADDRESS) break;
    }
    if (added === 0 || tailWasSeen) break;
    if (!tail?.txid || tail.txid === cursor) break;
    lastTxid = tail.txid;
    cursor = tail.txid;
  }

  if (afterMode && typeof expected === "number" && out.length < expected) {
    btcWatchLogWarn("history_truncated", {
      expected,
      got: out.length,
      reason: stopReason,
    });
  }

  return out;
}

type LogicalGet = <T>(fn: (baseUrl: string) => Promise<T>) => Promise<T>;

function esploraIndexerMethods(
  readBaseUrl: () => string,
  logical: LogicalGet,
  networkRetries = ESPLORA_TRANSIENT_MAX_RETRIES,
  addressTimeoutMs = DEFAULT_TIMEOUT_MS,
): BtcChainIndexer {
  return {
    kind: "esplora",
    get baseUrl() {
      return readBaseUrl();
    },
    async getTipHeight() {
      return logical(async (base) => {
        const n = await esploraGet<number>(
          base,
          "/blocks/tip/height",
          DEFAULT_TIMEOUT_MS,
          networkRetries,
        );
        if (typeof n !== "number" || !Number.isFinite(n)) {
          throw new Error("ESPLORA_TIP_INVALID");
        }
        return n;
      });
    },
    async getAddressUtxos(address: string) {
      return logical(async (base) => {
        const rows = await esploraGet<EsploraUtxo[]>(
          base,
          `/address/${encodeURIComponent(address)}/utxo`,
          addressTimeoutMs,
          networkRetries,
        );
        return Array.isArray(rows) ? rows.map(mapUtxo) : [];
      });
    },
    async getAddressTxs(address: string, options?: { deadlineMs?: number }) {
      return logical((base) =>
        fetchEsploraAddressTxs(
          base,
          address,
          networkRetries,
          addressTimeoutMs,
          options,
        ),
      );
    },
  };
}

/**
 * DNS-check every host except the already-resolved platform primary.
 * A rejected host is left out of the list — it is not a busy failover.
 */
async function approvePlatformFailoverHosts(
  candidates: readonly string[],
  trustedPrimary: string,
  runId: string | undefined,
): Promise<string[]> {
  const trusted = trustedPrimary.replace(/\/+$/, "");
  const ok = await Promise.all(
    candidates.map(async (base) => {
      if (base === trusted) return true;
      try {
        await assertEsploraHostIsPublic(base);
        return true;
      } catch (err) {
        if (err instanceof Error && err.message === "SSRF_BLOCKED") {
          btcWatchLogWarn("esplora_failover_host_rejected", {
            runId,
            host: esploraFailoverHostname(base),
          });
          return false;
        }
        throw err;
      }
    }),
  );
  const approved: string[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const base = candidates[i];
    if (ok[i] && base) approved.push(base);
  }
  return approved;
}

function createPlatformFailoverIndexer(
  candidates: readonly string[],
  trustedPrimary: string,
  runId: string | undefined,
  isFallbackError?: (err: unknown) => boolean,
): BtcChainIndexer {
  let pending: Promise<EsploraFailoverSession> | null = null;
  const loadSession = (): Promise<EsploraFailoverSession> => {
    pending ??= approvePlatformFailoverHosts(
      candidates,
      trustedPrimary,
      runId,
    ).then((hosts) => createEsploraFailoverSession(hosts));
    return pending;
  };
  let active = candidates[0] ?? trustedPrimary;
  let announcedSkip = false;
  const failoverNetworkRetries = esploraTransportRetryLimit(
    candidates.length > 1,
  );
  return esploraIndexerMethods(
    () => active,
    async (fn) => {
      const session = await loadSession();
      const current = session.hosts[session.activeIndex] ?? "";
      if (current) active = current;
      if (!announcedSkip) {
        announcedSkip = true;
        const host = esploraFailoverHostname(current);
        const trustedHost = esploraFailoverHostname(trustedPrimary);
        if (host && trustedHost && host !== trustedHost) {
          btcWatchLogInfo("esplora_failover", { runId, host });
        }
      }
      return runEsploraWithFailover(
        session,
        fn,
        ({ fromHost, toHost }) => {
          active = session.hosts[session.activeIndex] ?? active;
          btcWatchLogInfo("esplora_failover", {
            runId,
            host: toHost,
            fromHost,
          });
        },
        isFallbackError,
      );
    },
    failoverNetworkRetries,
    FAILOVER_ADDRESS_TIMEOUT_MS,
  );
}

/** Only a self-hosted install may point a custom indexer at a LAN host. */
function customEsploraAllowsPrivateHosts(): boolean {
  return isSovereign();
}

/**
 * Parse options for a captain's custom Esplora URL, at connect and at sync.
 * SaaS: https + public hosts only (http in local development). Self-hosted:
 * the admin's explicitly entered LAN / Start9 explorer may use http and a
 * private host. Metadata hosts, credentials, and other schemes stay blocked.
 */
export function customEsploraUrlParseOptions(): {
  allowHttp: boolean;
  allowPrivateHosts: boolean;
} {
  const allowPrivateHosts = customEsploraAllowsPrivateHosts();
  return {
    allowHttp: allowPrivateHosts || process.env.NODE_ENV === "development",
    allowPrivateHosts,
  };
}

/**
 * A base other than the resolved SHA-256 or BLAKE2b platform indexer is
 * user-supplied and gets a DNS-resolved public-address check before the
 * first request. `platformFailover` is the SHA-256 mirror list only.
 */
export function createEsploraIndexer(
  baseUrl: string,
  options?: {
    platformFailover?: boolean;
    xbtFailover?: boolean;
    runId?: string;
  },
): BtcChainIndexer {
  const base = baseUrl.replace(/\/+$/, "");
  const allowPrivatePrimary =
    isSovereign() || process.env.NODE_ENV === "development";
  const primaryOnly = isEsploraNoPublicFallback(
    process.env[BTC_ESPLORA_NO_PUBLIC_FALLBACK_ENV],
  );
  if (options?.platformFailover) {
    const hosts = buildPlatformEsploraFailoverUrls({
      primary: base,
      failoverUrlsEnv: process.env.BTC_ESPLORA_FAILOVER_URLS,
      defaults: resolveEsploraFallbackHosts(
        "bitcoin",
        process.env.ESPLORA_FALLBACK_HOSTS,
      ),
      allowPrivatePrimary,
      primaryOnly,
    });
    const primaryHost = esploraFailoverHostname(base);
    const trusted =
      hosts.find((host) => esploraFailoverHostname(host) === primaryHost) ?? "";
    return createPlatformFailoverIndexer(
      hosts,
      trusted,
      options.runId,
      isBitcoinEsploraFallbackError,
    );
  }
  if (options?.xbtFailover) {
    const hosts = buildPlatformEsploraFailoverUrls({
      primary: base,
      defaults: resolveEsploraFallbackHosts(
        "xbt",
        process.env.XBT_ESPLORA_FALLBACK_HOSTS,
        process.env.ESPLORA_FALLBACK_HOSTS,
        process.env.BTC_ESPLORA_URL,
      ),
      allowPrivatePrimary,
      primaryOnly,
    });
    const primaryHost = esploraFailoverHostname(base);
    const trusted =
      hosts.find((host) => esploraFailoverHostname(host) === primaryHost) ?? "";
    return createPlatformFailoverIndexer(
      hosts,
      trusted,
      options.runId,
      isXbtEsploraFallbackError,
    );
  }

  const trustedPlatform = new Set([
    platformEsploraBaseUrl().replace(/\/+$/, ""),
    xbtPlatformEsploraBaseUrl().replace(/\/+$/, ""),
  ]);
  const isPlatform = trustedPlatform.has(base);
  let guard: Promise<void> | null = isPlatform ? Promise.resolve() : null;
  // Custom indexer: one host, never a failover tail. A self-hosted admin may
  // point it at a LAN explorer; metadata addresses stay blocked.
  const ensureGuard = (): Promise<void> => {
    guard ??= assertEsploraHostIsPublic(base, {
      allowPrivate: customEsploraAllowsPrivateHosts(),
    });
    return guard;
  };
  return esploraIndexerMethods(
    () => base,
    async (fn) => {
      await ensureGuard();
      return fn(base);
    },
  );
}

/**
 * Effective platform Esplora base.
 * Prefers Ops DB override when set, else `BTC_ESPLORA_URL`, else mempool default.
 * Call `ensurePlatformRuntimeSettingsLoaded()` on async request paths so Ops
 * overrides are warm.
 */
export function platformEsploraBaseUrl(): string {
  return policyPlatformEsploraBaseUrl();
}

/**
 * BLAKE2b Esplora. Ops override, else `XBT_ESPLORA_URL`, else xbt.westara.io.
 * Call `ensurePlatformRuntimeSettingsLoaded()` on async request paths so Ops
 * overrides are warm. SHA-256 failover never uses this host.
 */
export function xbtPlatformEsploraBaseUrl(): string {
  return policyXbtPlatformEsploraBaseUrl();
}

export { probeEsploraTipHeight } from "@/lib/captain/btc-watch/esplora-probe-shared";

export function isBtcWatchSyncEnabled(): boolean {
  return policyBtcWatchSyncEnabled();
}

export function isCustomIndexerAllowed(): boolean {
  return policyBtcWatchCustomIndexerAllowed();
}

/** @deprecated Use requireBtcWatchEncryptionOrThrow from btc-watch-secrets (always required). */
export { requireBtcWatchEncryptionOrThrow } from "@/lib/captain/btc-watch/btc-watch-secrets";
