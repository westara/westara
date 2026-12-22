import "server-only";

/**
 * Thin eToro public API adapter. Headers only. Never log keys.
 */

import { createHash, randomUUID } from "node:crypto";
import { parseRetryAfterMs } from "@/lib/captain/core/retry-after-shared";
import { etoroConnectPaceMs } from "@/lib/captain/etoro-connect/etoro-connect-enabled";
import {
  type EtoroInstrumentMeta,
  parseEtoroInstrumentDisplay,
  parseEtoroInstrumentTypes,
} from "@/lib/captain/etoro-connect/etoro-connect-vendor-shared";
import { logger } from "@/lib/logger";

export type { EtoroInstrumentMeta };

/** Last GET per API key (sha256) — keys have independent vendor quotas. */
const lastGetAtByKey = new Map<string, number>();

const ETORO_API_BASE = "https://public-api.etoro.com";
const ETORO_FETCH_TIMEOUT_MS = 15_000;
/** Without a caller deadline, never park a request longer than this on 429. */
const ETORO_MAX_RATE_LIMIT_SLEEP_MS = 15_000;
const ETORO_DEFAULT_RETRY_AFTER_SEC = 60;

export type EtoroClientKeys = {
  apiKey: string;
  userKey: string;
  /** Optional epoch-ms budget; 429 waits and timeouts never run past it. */
  deadlineMs?: number;
};

export type EtoroHttpError = Error & {
  code: string;
  status: number;
  retryAfterSec?: number;
};

function httpError(status: number, retryAfterSec?: number): EtoroHttpError {
  const code =
    status === 401
      ? "ETORO_HTTP_401"
      : status === 403
        ? "ETORO_HTTP_403"
        : status === 429
          ? "ETORO_HTTP_429"
          : `ETORO_HTTP_${status}`;
  const err = new Error(code) as EtoroHttpError;
  err.code = code;
  err.status = status;
  err.retryAfterSec = retryAfterSec;
  return err;
}

function etoroPaceKey(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex");
}

async function waitVendorPace(paceKey: string): Promise<void> {
  const pace = etoroConnectPaceMs();
  const wait = (lastGetAtByKey.get(paceKey) ?? 0) + pace - Date.now();
  if (wait > 0) await sleepMs(wait);
  lastGetAtByKey.set(paceKey, Date.now());
}

/**
 * Decide whether a 429 may be retried in-process. Returns the sleep in ms,
 * or null when waiting would exceed the caller deadline / the local cap.
 */
export function etoroRateLimitSleepMs(input: {
  retryAfterMs: number;
  nowMs: number;
  deadlineMs?: number;
}): number | null {
  const wait = Math.max(input.retryAfterMs, 1_000);
  if (input.deadlineMs != null) {
    return input.nowMs + wait < input.deadlineMs ? wait : null;
  }
  return wait <= ETORO_MAX_RATE_LIMIT_SLEEP_MS ? wait : null;
}

function etoroRequestSignal(deadlineMs?: number): AbortSignal {
  const remaining =
    deadlineMs != null ? deadlineMs - Date.now() : ETORO_FETCH_TIMEOUT_MS;
  return AbortSignal.timeout(
    Math.max(1, Math.min(ETORO_FETCH_TIMEOUT_MS, remaining)),
  );
}

function isAbortOrTimeout(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === "TimeoutError" || err.name === "AbortError")
  );
}

async function etoroGet<T>(
  path: string,
  keys: EtoroClientKeys,
  options?: {
    query?: Record<string, string | number | undefined>;
    headers?: Record<string, string>;
    attempt?: number;
  },
): Promise<T> {
  const attempt = options?.attempt ?? 0;
  const url = new URL(path, ETORO_API_BASE);
  if (options?.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v == null || v === "") continue;
      url.searchParams.set(k, String(v));
    }
  }
  if (keys.deadlineMs != null && Date.now() >= keys.deadlineMs) {
    throw httpError(504);
  }
  await waitVendorPace(etoroPaceKey(keys.apiKey));
  const requestId = randomUUID();
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: {
        accept: "application/json",
        "x-api-key": keys.apiKey,
        "x-user-key": keys.userKey,
        "x-request-id": requestId,
        ...options?.headers,
      },
      cache: "no-store",
      signal: etoroRequestSignal(keys.deadlineMs),
    });
  } catch (err) {
    if (isAbortOrTimeout(err)) {
      logger.warn("etoro_connect.vendor_timeout", { path, requestId });
      throw httpError(504);
    }
    throw err;
  }
  if (res.status === 429) {
    const retryAfterMs =
      parseRetryAfterMs(res.headers.get("retry-after")) ??
      ETORO_DEFAULT_RETRY_AFTER_SEC * 1000;
    const retryAfterSec = Math.ceil(retryAfterMs / 1000);
    const sleep =
      attempt < 1
        ? etoroRateLimitSleepMs({
            retryAfterMs,
            nowMs: Date.now(),
            deadlineMs: keys.deadlineMs,
          })
        : null;
    if (sleep != null) {
      await sleepMs(sleep);
      return etoroGet(path, keys, { ...options, attempt: attempt + 1 });
    }
    throw httpError(429, retryAfterSec);
  }
  if (res.status === 502 && attempt < 1) {
    await sleepMs(1000);
    return etoroGet(path, keys, { ...options, attempt: attempt + 1 });
  }
  if (!res.ok) {
    logger.warn("etoro_connect.vendor_http", {
      status: res.status,
      path,
      requestId,
    });
    throw httpError(res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export type EtoroMeResponse = {
  gcid?: number;
  realCid?: number;
  demoCid?: number;
  username?: string | null;
  scopes?: string[];
};

export function fetchEtoroMe(keys: EtoroClientKeys): Promise<EtoroMeResponse> {
  return etoroGet<EtoroMeResponse>("/api/v1/me", keys);
}

export type EtoroTradeHistoryRow = {
  positionId?: number;
  instrumentId?: number;
  isBuy?: boolean;
  leverage?: number;
  openRate?: number;
  closeRate?: number;
  openTimestamp?: string;
  closeTimestamp?: string;
  units?: number;
  fees?: number;
  socialTradeId?: number;
  parentPositionId?: number;
  /** Opening order. Partial closes of one position share this id and get a new positionId. */
  orderId?: number;
  netProfit?: number;
};

export async function fetchEtoroTradeHistory(
  keys: EtoroClientKeys,
  input: { minDate: string; page?: number; pageSize?: number },
): Promise<EtoroTradeHistoryRow[]> {
  const data = await etoroGet<
    EtoroTradeHistoryRow[] | { items?: EtoroTradeHistoryRow[] }
  >("/api/v1/trading/info/trade/history", keys, {
    query: {
      minDate: input.minDate,
      page: input.page,
      pageSize: input.pageSize ?? 100,
    },
  });
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.items)) return data.items;
  return [];
}

const INSTRUMENT_ID_CHUNK = 50;

export async function fetchEtoroInstruments(
  keys: EtoroClientKeys,
  instrumentIds: number[],
): Promise<Map<number, EtoroInstrumentMeta>> {
  const ids = [
    ...new Set(instrumentIds.filter((id) => Number.isFinite(id) && id > 0)),
  ];
  const out = new Map<number, EtoroInstrumentMeta>();
  if (ids.length === 0) return out;

  let typeNames = new Map<number, string>();
  try {
    const types = await etoroGet<unknown>(
      "/api/v1/market-data/instrument-types",
      keys,
    );
    typeNames = parseEtoroInstrumentTypes(types);
  } catch (err) {
    const status = (err as EtoroHttpError).status;
    if (status !== 404) throw err;
  }

  for (let i = 0; i < ids.length; i += INSTRUMENT_ID_CHUNK) {
    const chunk = ids.slice(i, i + INSTRUMENT_ID_CHUNK);
    try {
      const data = await etoroGet<unknown>(
        "/api/v1/market-data/instruments",
        keys,
        { query: { instrumentIds: chunk.join(",") } },
      );
      for (const [id, meta] of parseEtoroInstrumentDisplay(data, typeNames)) {
        out.set(id, meta);
      }
    } catch (err) {
      const status = (err as EtoroHttpError).status;
      if (status === 404) continue;
      throw err;
    }
  }
  return out;
}

export async function fetchEtoroInstrument(
  keys: EtoroClientKeys,
  instrumentId: number,
): Promise<EtoroInstrumentMeta | null> {
  const catalog = await fetchEtoroInstruments(keys, [instrumentId]);
  return catalog.get(instrumentId) ?? null;
}

export type EtoroInstrumentBreakdownPosition = {
  positionId?: number;
  symbol?: string;
  instrumentId?: number;
  leverage?: number;
  direction?: string;
  units?: number;
  settlementType?: string;
  isin?: string;
  openRate?: number;
  openTime?: string;
  assetCurrency?: string;
  socialTradeId?: number;
};

export type EtoroInstrumentBreakdown = {
  accountCurrency?: string;
  instruments?: Array<{
    instrumentId?: number;
    symbol?: string;
    positions?: EtoroInstrumentBreakdownPosition[];
  }>;
};

export async function fetchEtoroInstrumentBreakdown(
  keys: EtoroClientKeys,
  input?: { cid?: string | number | null },
): Promise<EtoroInstrumentBreakdown | null> {
  const cid = String(input?.cid ?? "").trim();
  try {
    return await etoroGet<EtoroInstrumentBreakdown>(
      "/api/v2/trading/info/instrument-breakdown",
      keys,
      cid ? { headers: { CID: cid } } : undefined,
    );
  } catch (err) {
    const status = (err as EtoroHttpError).status;
    if (status === 404) return null;
    throw err;
  }
}

export type EtoroCashTxRow = {
  transactionId?: string | number;
  date?: string;
  timestamp?: string;
  amount?: number;
  type?: string;
  description?: string;
  currency?: string;
};

/**
 * eToro Money Cash accounts (IBAN / local).
 * 403 when the key lacks money.balance:read — caller skips without failing Holen.
 */
export function fetchEtoroCashBalances(
  keys: EtoroClientKeys,
): Promise<unknown> {
  return etoroGet<unknown>("/api/v1/balances", keys, {
    query: {
      accountTypes: "Cash",
      expand: "equityDetails",
      includeZeroBalances: "true",
    },
  });
}

/**
 * Trading cash (`equityDetails.available` + `frozenCash`). Path type is lowercase.
 * Never use totalBalance or totalUsedMargin — those include invested positions.
 */
export function fetchEtoroTradingBalances(
  keys: EtoroClientKeys,
): Promise<unknown> {
  return etoroGet<unknown>("/api/v1/balances/trading", keys, {
    query: {
      expand: "equityDetails",
      includeZeroBalances: "true",
    },
  });
}

/** Aggregated Trading list when the by-type path is empty or 404. */
export function fetchEtoroTradingBalancesList(
  keys: EtoroClientKeys,
): Promise<unknown> {
  return etoroGet<unknown>("/api/v1/balances", keys, {
    query: {
      accountTypes: "Trading",
      expand: "equityDetails",
      includeZeroBalances: "true",
    },
  });
}

/** Same Cash rows via the by-type path when the aggregated list is empty. */
export function fetchEtoroCashBalancesByType(
  keys: EtoroClientKeys,
  accountIds?: readonly string[],
): Promise<unknown> {
  const ids = accountIds?.map((id) => id.trim()).filter(Boolean) ?? [];
  return etoroGet<unknown>("/api/v1/balances/cash", keys, {
    query: {
      expand: "equityDetails",
      includeZeroBalances: "true",
      ...(ids.length > 0 ? { accountIds: ids.join(",") } : {}),
    },
  });
}

/** eToro Money IBAN / local Cash account catalog. Scope: money.accounts:read. */
export function fetchEtoroCashAccountListing(
  keys: EtoroClientKeys,
): Promise<unknown> {
  return etoroGet<unknown>("/api/v1/money/accounts/cash", keys);
}

export function fetchEtoroCashBalanceForAccount(
  keys: EtoroClientKeys,
  accountId: string,
): Promise<unknown> {
  const id = encodeURIComponent(accountId.trim());
  return etoroGet<unknown>(`/api/v1/balances/cash/${id}`, keys, {
    query: { expand: "equityDetails" },
  });
}

/**
 * eToro Money crypto wallets (`accountType: Crypto`). Native coin units in
 * equityDetails.spendableBalance — never *InFiat as quantity.
 */
export function fetchEtoroCryptoBalances(
  keys: EtoroClientKeys,
): Promise<unknown> {
  return etoroGet<unknown>("/api/v1/balances/crypto", keys, {
    query: {
      expand: "equityDetails",
      includeZeroBalances: "true",
    },
  });
}

/** Aggregated Crypto list when the by-type path is empty or 404. */
export function fetchEtoroCryptoBalancesList(
  keys: EtoroClientKeys,
): Promise<unknown> {
  return etoroGet<unknown>("/api/v1/balances", keys, {
    query: {
      accountTypes: "Crypto",
      expand: "equityDetails",
      includeZeroBalances: "true",
    },
  });
}

export async function fetchEtoroCashTransactions(
  keys: EtoroClientKeys,
  minDate: string,
): Promise<EtoroCashTxRow[]> {
  try {
    const data = await etoroGet<
      | EtoroCashTxRow[]
      | { items?: EtoroCashTxRow[]; transactions?: EtoroCashTxRow[] }
    >("/api/v1/money/cash-transactions", keys, { query: { minDate } });
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.items)) return data.items;
    if (data && Array.isArray(data.transactions)) return data.transactions;
    return [];
  } catch (err) {
    const status = (err as EtoroHttpError).status;
    if (status === 404) return [];
    throw err;
  }
}

export function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
