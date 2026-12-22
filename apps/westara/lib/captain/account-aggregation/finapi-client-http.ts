import "server-only";

/**
 * finAPI Access HTTP, tokens, paging, silent refresh.
 * Adapter surface lives in finapi-client.ts.
 */

import { createHash, createHmac } from "node:crypto";

import {
  ACCOUNT_AGGREGATION_NOT_CONFIGURED,
  type AggregationRemoteRefresh,
  type FetchTransactionsInput,
  mergeRemoteSecuritiesTxFetch,
  type RemoteInstitution,
  type RemoteSecuritiesTransaction,
  type RemoteSecuritiesTransactionsResult,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import type { FinapiEnv } from "@/lib/captain/account-aggregation/finapi-env-shared";
import { parseFinapiEnv } from "@/lib/captain/account-aggregation/finapi-env-shared";
import {
  FINAPI_TRANSACTION_VIEWS,
  type FinapiTransactionView,
  filterFinapiTransactionListPayload,
  finapiTransactionsSearchParams,
} from "@/lib/captain/account-aggregation/finapi-map-json-shared";
import {
  aggregationRefreshFromBackgroundUpdate,
  FINAPI_BANK_CONNECTION_EXISTS,
  FINAPI_LIST_MAX_PAGES,
  finapiBackgroundUpdateOutcome,
  finapiListPagesToFetch,
  finapiSilentRefreshShouldCache,
  isFinapiBadSecuritiesQuery,
  isFinapiDepotTradeMiss,
  isFinapiDuplicateBankConnection,
  isFinapiOptionalEndpointMiss,
  mapFinapiBankList,
  mapFinapiSecuritiesTransactionList,
  readFinapiPaging,
  readFinapiTaskPayload,
  readFinapiWebFormPayload,
} from "@/lib/captain/account-aggregation/finapi-map-shared";
import {
  finapiPsuHeaders,
  finapiSilentRefreshHeaders,
  finapiStoredTaskResume,
} from "@/lib/captain/account-aggregation/finapi-map-webform-shared";
import { createSilentRefreshGate } from "@/lib/captain/account-aggregation/finapi-silent-refresh-shared";
import { parseRetryAfterMs } from "@/lib/captain/core/retry-after-shared";
import { logger } from "@/lib/logger";

type TokenCache = { access: string; expiresAt: number };

export const FINAPI_RATE_LIMITED = "FINAPI_RATE_LIMITED";
export type FinapiRateLimitedError = Error & { retryAfterMs?: number };
const FINAPI_FETCH_TIMEOUT_MS = 20_000;

const clientTokenCache = new Map<string, TokenCache>();
const userTokenCache = new Map<string, TokenCache>();

export function readFinapiEnv() {
  return parseFinapiEnv({
    clientId: process.env.FINAPI_CLIENT_ID,
    clientSecret: process.env.FINAPI_CLIENT_SECRET,
    baseUrl: process.env.FINAPI_BASE_URL,
    webformBaseUrl: process.env.FINAPI_WEBFORM_BASE_URL,
  });
}

export function isFinapiSecretsPresent(): boolean {
  return readFinapiEnv() !== null;
}

export function requireFinapiEnv(): FinapiEnv {
  const env = readFinapiEnv();
  if (!env) throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  return env;
}

function cacheKey(env: FinapiEnv): string {
  return `${env.baseUrl}::${env.clientId}`;
}

function finapiUserId(westaraUserId: string): string {
  const digest = createHash("sha256")
    .update(westaraUserId)
    .digest("hex")
    .slice(0, 20);
  return `wst${digest}`;
}

function finapiUserPassword(westaraUserId: string, env: FinapiEnv): string {
  const pepper =
    process.env.INTEGRATION_SECRETS_KEY?.trim() || env.clientSecret;
  return createHmac("sha256", pepper)
    .update(`finapi-user:${westaraUserId}`)
    .digest("base64url")
    .slice(0, 32);
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export async function finapiFetch(
  env: FinapiEnv,
  path: string,
  init: RequestInit & {
    token?: string;
    api?: "access" | "webform";
    psu?: { ip?: string | null; userAgent?: string | null };
    requestId?: string | null;
  },
): Promise<unknown> {
  const {
    token,
    api = "access",
    psu,
    requestId: givenRequestId,
    ...rest
  } = init;
  const headers = new Headers(rest.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  const requestId = givenRequestId?.trim() || crypto.randomUUID();
  headers.set("X-Request-Id", requestId);
  if (psu) {
    for (const [name, value] of Object.entries(finapiPsuHeaders(psu))) {
      headers.set(name, value);
    }
  }
  const host = api === "webform" ? env.webformBaseUrl : env.baseUrl;
  const timeout = AbortSignal.timeout(FINAPI_FETCH_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${host}${path}`, {
      ...rest,
      headers,
      signal: rest.signal ? AbortSignal.any([rest.signal, timeout]) : timeout,
    });
  } catch (err) {
    if (timeout.aborted) {
      logger.warn("finapi.http_timeout", { path, host, requestId });
      throw new Error("FINAPI_HTTP_504");
    }
    throw err;
  }
  const body = await readJson(res);
  if (!res.ok) {
    const record =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    const errors = Array.isArray(record?.errors) ? record.errors : [];
    const firstError =
      errors[0] && typeof errors[0] === "object" && !Array.isArray(errors[0])
        ? (errors[0] as Record<string, unknown>)
        : null;
    logger.warn("finapi.http_error", {
      path,
      host,
      status: res.status,
      requestId,
      code:
        typeof record?.code === "string"
          ? record.code
          : typeof firstError?.code === "string"
            ? firstError.code
            : undefined,
    });
    if (isFinapiDuplicateBankConnection(body, res.status, path)) {
      throw new Error(FINAPI_BANK_CONNECTION_EXISTS);
    }
    if (res.status === 429) {
      const err = new Error(FINAPI_RATE_LIMITED) as FinapiRateLimitedError;
      const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
      if (retryAfterMs != null) err.retryAfterMs = retryAfterMs;
      throw err;
    }
    throw new Error(`FINAPI_HTTP_${res.status}`);
  }
  return body;
}

/** Missing securities endpoints vary by bank / license — treat as empty. */
async function finapiFetchOptional(
  env: FinapiEnv,
  path: string,
  init: RequestInit & { token?: string; api?: "access" | "webform" },
): Promise<unknown | null> {
  try {
    return await finapiFetch(env, path, init);
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (isFinapiOptionalEndpointMiss(message)) return null;
    throw err;
  }
}

export async function getClientToken(env: FinapiEnv): Promise<string> {
  const key = cacheKey(env);
  const hit = clientTokenCache.get(key);
  if (hit && hit.expiresAt > Date.now() + 15_000) return hit.access;

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: env.clientId,
    client_secret: env.clientSecret,
  });
  const payload = (await finapiFetch(env, "/api/v2/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  })) as { access_token?: string; expires_in?: number } | null;
  const access = payload?.access_token?.trim();
  if (!access) throw new Error("FINAPI_TOKEN_FAILED");
  const expiresIn = Number(payload?.expires_in);
  clientTokenCache.set(key, {
    access,
    expiresAt:
      Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3000) * 1000,
  });
  return access;
}

export async function getUserToken(
  env: FinapiEnv,
  westaraUserId: string,
): Promise<string> {
  const cacheId = `${cacheKey(env)}::${westaraUserId}`;
  const hit = userTokenCache.get(cacheId);
  if (hit && hit.expiresAt > Date.now() + 15_000) return hit.access;

  const username = finapiUserId(westaraUserId);
  const password = finapiUserPassword(westaraUserId, env);
  const clientToken = await getClientToken(env);

  try {
    await finapiFetch(env, "/api/v2/users", {
      method: "POST",
      token: clientToken,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: username,
        password,
        isAutoUpdateEnabled: false,
      }),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (!message.startsWith("FINAPI_HTTP_4")) throw err;
  }

  const body = new URLSearchParams({
    grant_type: "password",
    client_id: env.clientId,
    client_secret: env.clientSecret,
    username,
    password,
  });
  const payload = (await finapiFetch(env, "/api/v2/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  })) as { access_token?: string; expires_in?: number } | null;
  const access = payload?.access_token?.trim();
  if (!access) throw new Error("FINAPI_USER_TOKEN_FAILED");
  const expiresIn = Number(payload?.expires_in);
  userTokenCache.set(cacheId, {
    access,
    expiresAt:
      Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3000) * 1000,
  });
  return access;
}

export async function resolveBankConnectionId(
  env: FinapiEnv,
  token: string,
  sessionOrConnectionRef: string,
): Promise<string | null> {
  const trimmed = sessionOrConnectionRef.trim();
  if (/^\d+$/.test(trimmed)) return trimmed;
  const form = readFinapiWebFormPayload(
    await finapiFetch(env, `/api/webForms/${encodeURIComponent(trimmed)}`, {
      token,
      api: "webform",
    }),
  );
  if (form.status === "COMPLETED" && form.bankConnectionId != null) {
    return String(form.bankConnectionId);
  }
  return null;
}

const SILENT_REFRESH_TTL_MS = 120_000;
/** Leave room under the 120s sync isolate for the cache GET and persist. */
const SILENT_REFRESH_POLL_MS = 90_000;
const silentRefreshGate = createSilentRefreshGate(SILENT_REFRESH_TTL_MS);

async function readFinapiUpdateTask(
  env: FinapiEnv,
  token: string,
  taskId: string,
) {
  return readFinapiTaskPayload(
    await finapiFetch(env, `/api/tasks/${encodeURIComponent(taskId)}`, {
      token,
      api: "webform",
    }),
  );
}

async function writeFinapiUpdateTaskId(
  write: ((taskId: string | null) => Promise<void>) | undefined,
  taskId: string | null,
): Promise<void> {
  if (!write) return;
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await write(taskId);
      return;
    } catch (error) {
      last = error;
    }
  }
  logger.warn("finapi.silent_refresh_task_store_failed", {
    clearing: taskId == null,
    message: last instanceof Error ? last.message : "error",
  });
}

/** Pull new booked days into finAPI without opening a Web Form. */
export async function silentRefreshFinapiBank(
  env: FinapiEnv,
  token: string,
  vendorRef: string,
  actorUserId: string,
  options?: {
    customerIp?: string | null;
    userAgent?: string | null;
    updateTaskId?: string | null;
    onUpdateTask?: (taskId: string | null) => Promise<void>;
    pollMs?: number;
  },
): Promise<AggregationRemoteRefresh> {
  const cacheKey = `${actorUserId}:${vendorRef.trim()}`;
  return silentRefreshGate.run(cacheKey, Date.now(), async () => {
    try {
      const bankConnectionId = await resolveBankConnectionId(
        env,
        token,
        vendorRef,
      );
      if (!bankConnectionId) {
        logger.warn("finapi.silent_refresh_no_connection", {
          vendorRef: vendorRef.slice(0, 12),
        });
        return { result: "unchanged", cache: false };
      }
      const psuHeaders = finapiSilentRefreshHeaders({
        customerIp: options?.customerIp,
        userAgent: options?.userAgent,
      });
      const psu =
        Object.keys(psuHeaders).length > 0
          ? {
              ip: options?.customerIp,
              userAgent: options?.userAgent,
            }
          : undefined;
      const storedTaskId = options?.updateTaskId?.trim() || "";
      let task: ReturnType<typeof readFinapiTaskPayload> | null = null;
      let readError: unknown = null;
      if (storedTaskId) {
        try {
          task = await readFinapiUpdateTask(env, token, storedTaskId);
        } catch (error) {
          readError = error;
        }
      }
      const resume = finapiStoredTaskResume({
        storedTaskId,
        readError,
        taskId: task?.id ?? null,
      });
      if (resume === "keep") {
        logger.warn("finapi.silent_refresh_resume_kept", {
          vendorRef: vendorRef.slice(0, 12),
        });
        return { result: "unchanged", cache: false };
      }
      if (resume === "post") {
        task = readFinapiTaskPayload(
          await finapiFetch(env, "/api/tasks/backgroundUpdate", {
            method: "POST",
            token,
            api: "webform",
            psu,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              bankConnectionId: Number(bankConnectionId),
              importNewAccounts: false,
              importNewAccountsMode: "SKIP",
            }),
          }),
        );
        if (task.id) {
          await writeFinapiUpdateTaskId(options?.onUpdateTask, task.id);
        }
      }
      if (!task?.id) {
        logger.warn("finapi.silent_refresh_no_task", {
          vendorRef: vendorRef.slice(0, 12),
        });
        return { result: "unchanged", cache: false };
      }
      const deadline = Date.now() + (options?.pollMs ?? SILENT_REFRESH_POLL_MS);
      while (
        finapiBackgroundUpdateOutcome(task) === "open" &&
        task.id &&
        Date.now() < deadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        task = await readFinapiUpdateTask(env, token, task.id);
      }
      const outcome = finapiBackgroundUpdateOutcome(task);
      if (outcome !== "open") {
        await writeFinapiUpdateTaskId(options?.onUpdateTask, null);
      }
      const result = aggregationRefreshFromBackgroundUpdate(outcome);
      logger.info("finapi.silent_refresh", {
        vendorRef: vendorRef.slice(0, 12),
        outcome,
        result,
        resumed: Boolean(storedTaskId),
        userPresent: Boolean(psu),
      });
      return {
        result,
        cache: finapiSilentRefreshShouldCache(outcome),
      };
    } catch (error) {
      logger.warn("finapi.silent_refresh_failed", {
        vendorRef: vendorRef.slice(0, 12),
        message: error instanceof Error ? error.message : "error",
      });
      return { result: "unchanged", cache: false };
    }
  });
}

const FINAPI_BANK_PAGE_SIZE = 500;
const FINAPI_BANK_MAX_PAGES = FINAPI_LIST_MAX_PAGES;
const FINAPI_LIST_PAGE_SIZE = 500;

export async function fetchFinapiPagedPayloads(
  env: FinapiEnv,
  path: string,
  input: {
    token: string;
    params: URLSearchParams;
    optional?: boolean;
  },
): Promise<unknown[]> {
  const firstParams = new URLSearchParams(input.params);
  firstParams.set("perPage", String(FINAPI_LIST_PAGE_SIZE));
  firstParams.set("page", "1");
  const fetchPage = input.optional ? finapiFetchOptional : finapiFetch;
  const firstPayload = await fetchPage(env, `${path}?${firstParams}`, {
    token: input.token,
  });
  if (firstPayload == null) return [];
  const pages = finapiListPagesToFetch(
    readFinapiPaging(firstPayload).pageCount,
  );
  if (pages.length <= 1) return [firstPayload];

  const rest = await Promise.all(
    pages.slice(1).map((page) => {
      const params = new URLSearchParams(input.params);
      params.set("perPage", String(FINAPI_LIST_PAGE_SIZE));
      params.set("page", String(page));
      return fetchPage(env, `${path}?${params}`, { token: input.token });
    }),
  );
  const out: unknown[] = [firstPayload];
  for (const payload of rest) {
    if (payload != null) out.push(payload);
  }
  return out;
}

/**
 * Official Access has no `/securitiesTransactions`. Depotumsätze land on
 * GET /api/v2/transactions — `view` is required (SDK default userView).
 * Never call this with a sibling Giro accountRef.
 */
export async function fetchFinapiDepotAccountTransactions(
  env: FinapiEnv,
  token: string,
  input: FetchTransactionsInput,
): Promise<RemoteSecuritiesTransactionsResult> {
  const fetchOnce = async (
    since: string | null,
    view: FinapiTransactionView,
    scopedToAccount: boolean,
  ): Promise<RemoteSecuritiesTransactionsResult | "retry"> => {
    const params = finapiTransactionsSearchParams({
      view,
      accountIds: scopedToAccount ? input.accountRef : null,
      minBankBookingDate: since,
    });
    let payloads: unknown[];
    try {
      payloads = await fetchFinapiPagedPayloads(env, "/api/v2/transactions", {
        token,
        params,
        optional: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (since && isFinapiBadSecuritiesQuery(message)) {
        logger.warn("finapi.depot_account_transactions_bad_query_retry", {
          accountRef: input.accountRef.slice(0, 12),
          view,
        });
        return "retry";
      }
      if (isFinapiDepotTradeMiss(message)) {
        logger.warn("finapi.depot_account_transactions_miss", {
          accountRef: input.accountRef.slice(0, 12),
          view,
          message,
        });
        return {
          rows: [],
          unmapped: 0,
          source: "account",
          vendorMiss: true,
        };
      }
      throw error;
    }
    if (payloads.length === 0) {
      logger.warn("finapi.depot_account_transactions_miss", {
        accountRef: input.accountRef.slice(0, 12),
        view,
        message: "empty_optional",
      });
      return {
        rows: [],
        unmapped: 0,
        source: "account",
        vendorMiss: true,
      };
    }
    let unmapped = 0;
    const rows: RemoteSecuritiesTransaction[] = [];
    const unmappedTypes: string[] = [];
    for (const payload of payloads) {
      const scoped = scopedToAccount
        ? payload
        : filterFinapiTransactionListPayload(payload, input.accountRef);
      const mapped = mapFinapiSecuritiesTransactionList(scoped);
      rows.push(...mapped.rows);
      unmapped += mapped.unmapped;
      if (mapped.unmappedTypes) unmappedTypes.push(...mapped.unmappedTypes);
    }
    return {
      rows,
      unmapped,
      source: "account",
      ...(unmappedTypes.length > 0
        ? { unmappedTypes: [...new Set(unmappedTypes)] }
        : {}),
    };
  };

  const run = async (view: FinapiTransactionView, scopedToAccount: boolean) => {
    let result = await fetchOnce(input.since ?? null, view, scopedToAccount);
    if (result === "retry") {
      result = await fetchOnce(null, view, scopedToAccount);
    }
    if (result === "retry") {
      return {
        rows: [],
        unmapped: 0,
        source: "account" as const,
        vendorMiss: true,
      };
    }
    return result;
  };

  let result: RemoteSecuritiesTransactionsResult = {
    rows: [],
    unmapped: 0,
    source: "account",
    vendorMiss: true,
  };
  for (const view of FINAPI_TRANSACTION_VIEWS) {
    const next = await run(view, true);
    if (next.rows.length > 0 || next.unmapped > 0) {
      logger.info("finapi.depot_account_transactions_view", {
        accountRef: input.accountRef.slice(0, 12),
        view,
        mapped: next.rows.length,
        unmapped: next.unmapped,
      });
      return next;
    }
    result = mergeRemoteSecuritiesTxFetch(result, next);
  }
  const unfiltered = await run("userView", false);
  if (unfiltered.rows.length > 0 || unfiltered.unmapped > 0) {
    logger.info("finapi.depot_account_transactions_unfiltered", {
      accountRef: input.accountRef.slice(0, 12),
      mapped: unfiltered.rows.length,
      unmapped: unfiltered.unmapped,
    });
  }
  return mergeRemoteSecuritiesTxFetch(result, unfiltered);
}

export async function fetchAllFinapiBanks(
  env: FinapiEnv,
  token: string,
  input: {
    country?: string | null;
    search: string;
    groupId?: string | null;
    testBanksOnly: boolean;
    excludeTestBanks: boolean;
    firstPageOnly?: boolean;
  },
): Promise<RemoteInstitution[]> {
  const firstParams = new URLSearchParams({
    perPage: String(FINAPI_BANK_PAGE_SIZE),
    page: "1",
    order: input.search ? "name,asc" : "popularity,desc",
  });
  const country = input.country?.trim().toUpperCase() ?? "";
  if (country && !input.testBanksOnly && !input.search) {
    firstParams.set("location", country);
  }
  const groupId = input.groupId?.trim() ?? "";
  if (groupId) firstParams.set("bankGroupIds", groupId);
  if (input.search) firstParams.set("search", input.search.slice(0, 80));
  if (input.testBanksOnly) firstParams.set("isTestBank", "true");
  if (input.excludeTestBanks) firstParams.set("isTestBank", "false");

  const firstPayload = await finapiFetch(env, `/api/v2/banks?${firstParams}`, {
    token,
  });
  const firstPage = mapFinapiBankList(firstPayload, country || null);
  if (input.firstPageOnly) return firstPage;
  const { pageCount } = readFinapiPaging(firstPayload);
  const extraPages = Math.min(pageCount, FINAPI_BANK_MAX_PAGES);
  if (extraPages <= 1) return firstPage;

  const rest = await Promise.all(
    Array.from({ length: extraPages - 1 }, (_, index) => {
      const params = new URLSearchParams(firstParams);
      params.set("page", String(index + 2));
      return finapiFetch(env, `/api/v2/banks?${params}`, { token });
    }),
  );
  const out = [...firstPage];
  for (const payload of rest) {
    out.push(...mapFinapiBankList(payload, country || null));
  }
  return out;
}

export function __resetFinapiTokenCacheForTests(): void {
  clientTokenCache.clear();
  userTokenCache.clear();
}
