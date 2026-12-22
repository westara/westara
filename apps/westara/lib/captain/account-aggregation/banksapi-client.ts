import "server-only";

/**
 * BANKSapi BANKS/Connect vendor — secrets and HTTP only.
 * Auth: POST /auth/oauth2/token (client + user). Customer: /customer/v2/bankzugaenge.
 * REG/Protect webform via 451 Location. No PIS.
 */

import { createHash, createHmac, randomUUID } from "node:crypto";

import type {
  AccountAggregationAdapter,
  AggregationActor,
  AggregationRemoteRefresh,
  ConnectionResult,
  ConnectionSession,
  ConnectionStatusView,
  ConsentStatus,
  CreateConnectionSessionInput,
  FetchTransactionsInput,
  HandleCallbackInput,
  RemoteAccount,
  RemoteAccountDetails,
  RemoteBalance,
  RemoteHolding,
  RemoteInstitution,
  RemoteSecuritiesTransactionsResult,
  RemoteTransaction,
  UpdateConnectionSessionInput,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { ACCOUNT_AGGREGATION_NOT_CONFIGURED } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import type { BanksapiEnv } from "@/lib/captain/account-aggregation/banksapi-env-shared";
import {
  banksapiOAuthBasicUser,
  isBanksapiBrowserCallback,
  parseBanksapiEnv,
} from "@/lib/captain/account-aggregation/banksapi-env-shared";
import {
  banksapiAccessFromMap,
  banksapiAccessNeedsSca,
  banksapiAccessProviderId,
  banksapiIssuesIndicateSca,
  banksapiPathFromHref,
  banksapiRelationHref,
  isBanksapiAuthFailure,
  isBanksapiBadSecuritiesQuery,
  isBanksapiBaReentryFailure,
  isBanksapiOptionalEndpointMiss,
  isBanksapiStartConsentPath,
  mapBanksapiBalance,
  mapBanksapiConnectionStatus,
  mapBanksapiHoldingList,
  mapBanksapiProduct,
  mapBanksapiProducts,
  mapBanksapiProvider,
  mapBanksapiProviderList,
  mapBanksapiSecuritiesTransactionList,
  mapBanksapiTokenExpiresInMs,
  mapBanksapiTransactionList,
  parseBanksapiAccountRef,
  parseBanksapiWebformLocation,
  withBanksapiCallbackUrl,
  withBanksapiDemoProvider,
  withBanksapiFullHistory,
} from "@/lib/captain/account-aggregation/banksapi-map-shared";
import {
  banksapiCustomerIpHeader,
  banksapiLogPath,
  banksapiProductFallbackPath,
  banksapiWebformAuthorizeUrl,
  filterBanksapiInstitutions,
} from "@/lib/captain/account-aggregation/banksapi-session-shared";
import { logger } from "@/lib/logger";

type TokenCache = { access: string; expiresAt: number };

const clientTokenCache = new Map<string, TokenCache>();
const userTokenCache = new Map<string, TokenCache>();

const BANKSAPI_FETCH_TIMEOUT_MS = 20_000;
/** refresh=true blocks while BANKSapi talks to the bank. */
const BANKSAPI_REFRESH_TIMEOUT_MS = 45_000;
/** Local abort — not the vendor 504, which BANKSapi uses to signal pending SCA. */
const BANKSAPI_HTTP_TIMEOUT = "BANKSAPI_HTTP_599";

export function readBanksapiEnv() {
  return parseBanksapiEnv({
    clientId: process.env.BANKSAPI_CLIENT_ID,
    clientSecret: process.env.BANKSAPI_CLIENT_SECRET,
    tenant: process.env.BANKSAPI_TENANT,
    baseUrl: process.env.BANKSAPI_BASE_URL,
    apiKey: process.env.BANKSAPI_API_KEY,
  });
}

export function isBanksapiSecretsPresent(): boolean {
  return readBanksapiEnv() !== null;
}

export function __resetBanksapiTokenCacheForTests(): void {
  clientTokenCache.clear();
  userTokenCache.clear();
}

function requireBanksapiEnv(): BanksapiEnv {
  const env = readBanksapiEnv();
  if (!env) throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  return env;
}

function cacheKey(env: BanksapiEnv): string {
  return `${env.baseUrl}::${env.tenant}::${env.clientId}`;
}

function banksapiUsername(westaraUserId: string): string {
  const digest = createHash("sha256")
    .update(westaraUserId)
    .digest("hex")
    .slice(0, 20);
  return `wst${digest}`;
}

function banksapiUserPassword(westaraUserId: string, env: BanksapiEnv): string {
  const pepper =
    process.env.INTEGRATION_SECRETS_KEY?.trim() || env.clientSecret;
  const hmac = createHmac("sha256", pepper)
    .update(`banksapi-user:${westaraUserId}`)
    .digest("base64url")
    .slice(0, 24);
  return `${hmac}Aa!1`;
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

async function banksapiFetch(
  env: BanksapiEnv,
  path: string,
  opts: {
    method?: string;
    token?: string;
    basic?: boolean;
    headers?: Record<string, string>;
    body?: string;
    form?: URLSearchParams;
    optional?: boolean;
    customerIp?: string | null;
    timeoutMs?: number;
  } = {},
): Promise<{ status: number; location: string | null; body: unknown }> {
  const url = `${env.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    ...banksapiCustomerIpHeader(opts.customerIp),
    ...(opts.headers ?? {}),
  };
  if (opts.basic) {
    headers.Authorization = `Basic ${Buffer.from(
      `${banksapiOAuthBasicUser(env.clientId, env.tenant)}:${env.clientSecret}`,
    ).toString("base64")}`;
  } else if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }
  if (opts.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? "GET",
      headers,
      body: opts.form ? opts.form.toString() : opts.body,
      signal: AbortSignal.timeout(opts.timeoutMs ?? BANKSAPI_FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError")
    ) {
      logger.warn("banksapi.http_timeout", { path: banksapiLogPath(path) });
      throw new Error(BANKSAPI_HTTP_TIMEOUT);
    }
    throw err;
  }
  const location = res.headers.get("location");
  if (res.status === 451) {
    return { status: 451, location, body: null };
  }
  if (!res.ok) {
    const message = `BANKSAPI_HTTP_${res.status}`;
    if (opts.optional && res.status === 404) {
      return { status: 404, location: null, body: null };
    }
    // 409 on create-user means the technical user already exists.
    if (res.status !== 409) {
      logger.warn("banksapi.http_rejected", {
        path: banksapiLogPath(path),
        status: res.status,
      });
    }
    throw new Error(message);
  }
  return { status: res.status, location, body: await readJson(res) };
}

async function getClientToken(env: BanksapiEnv): Promise<string> {
  const key = cacheKey(env);
  const cached = clientTokenCache.get(key);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.access;
  const form = new URLSearchParams({
    grant_type: "client_credentials",
  });
  const { body } = await banksapiFetch(env, "/auth/oauth2/token", {
    method: "POST",
    basic: true,
    form,
  });
  const rec =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const access = typeof rec.access_token === "string" ? rec.access_token : "";
  if (!access) throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  clientTokenCache.set(key, {
    access,
    expiresAt: Date.now() + mapBanksapiTokenExpiresInMs(body),
  });
  return access;
}

async function ensureBanksapiUser(
  env: BanksapiEnv,
  westaraUserId: string,
): Promise<void> {
  const token = await getClientToken(env);
  const username = banksapiUsername(westaraUserId);
  const password = banksapiUserPassword(westaraUserId, env);
  try {
    await banksapiFetch(
      env,
      `/auth/mgmt/v1/tenants/${encodeURIComponent(env.tenant)}/users`,
      {
        method: "POST",
        token,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message === "BANKSAPI_HTTP_409") return;
    throw err;
  }
}

async function getUserToken(
  env: BanksapiEnv,
  westaraUserId: string,
): Promise<string> {
  const key = `${cacheKey(env)}::${westaraUserId}`;
  const cached = userTokenCache.get(key);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.access;
  await ensureBanksapiUser(env, westaraUserId);
  const form = new URLSearchParams({
    grant_type: "password",
    username: banksapiUsername(westaraUserId),
    password: banksapiUserPassword(westaraUserId, env),
  });
  const { body } = await banksapiFetch(env, "/auth/oauth2/token", {
    method: "POST",
    basic: true,
    form,
  });
  const rec =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const access = typeof rec.access_token === "string" ? rec.access_token : "";
  if (!access) throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  userTokenCache.set(key, {
    access,
    expiresAt: Date.now() + mapBanksapiTokenExpiresInMs(body),
  });
  return access;
}

/** A leftover REG/Protect session makes the next empty create return HTTP 400. */
async function clearBanksapiFormSessions(
  env: BanksapiEnv,
  token: string,
  customerIp?: string | null,
): Promise<void> {
  try {
    await banksapiFetch(env, "/customer/regshield/sessions", {
      method: "DELETE",
      token,
      customerIp,
    });
  } catch (err) {
    logger.warn("banksapi.regprotect_sessions_clear_failed", {
      message: err instanceof Error ? err.message.slice(0, 40) : "error",
    });
  }
}

async function followStartScaAuthorizeUrl(
  env: BanksapiEnv,
  token: string,
  access: unknown,
  redirectUri: string,
  customerIp?: string | null,
): Promise<string> {
  const href = banksapiRelationHref(access, "start_sca");
  const path = banksapiPathFromHref(href, env.baseUrl);
  if (!path) return "";
  if (path.includes("/webform")) {
    return isBanksapiBrowserCallback(redirectUri)
      ? withBanksapiCallbackUrl(href ?? path, redirectUri)
      : (href ?? path);
  }
  await clearBanksapiFormSessions(env, token, customerIp);
  const scaPath = isBanksapiStartConsentPath(path)
    ? withBanksapiFullHistory(path)
    : path;
  const { status, location } = await banksapiFetch(env, scaPath, {
    method: "POST",
    token,
    customerIp,
  });
  if (status === 451 && location) {
    return banksapiWebformAuthorizeUrl(location, env, redirectUri);
  }
  return "";
}

async function productRelPath(
  env: BanksapiEnv,
  token: string,
  accessId: string,
  productId: string,
  rel: string,
  fallbackSuffix: string,
  customerIp?: string | null,
): Promise<string> {
  try {
    const { body } = await banksapiFetch(
      env,
      banksapiProductFallbackPath(accessId, productId, ""),
      { token, optional: true, customerIp },
    );
    const href = banksapiRelationHref(body, rel);
    const path = banksapiPathFromHref(href, env.baseUrl);
    if (path) return path;
  } catch {
    // fall through to documented path
  }
  return banksapiProductFallbackPath(accessId, productId, fallbackSuffix);
}

async function accessIndicatesSca(
  env: BanksapiEnv,
  token: string,
  access: unknown,
  customerIp?: string | null,
): Promise<boolean> {
  if (banksapiAccessNeedsSca(access)) return true;
  const issuesHref = banksapiRelationHref(access, "get_issues");
  const issuesPath = banksapiPathFromHref(issuesHref, env.baseUrl);
  if (!issuesPath) return false;
  try {
    const { body } = await banksapiFetch(env, issuesPath, {
      token,
      optional: true,
      customerIp,
    });
    return banksapiIssuesIndicateSca(body);
  } catch {
    return false;
  }
}

export function createBanksapiAdapter(): AccountAggregationAdapter {
  return {
    provider: "banksapi",

    async getInstitution(
      institutionId: string,
    ): Promise<RemoteInstitution | null> {
      const env = requireBanksapiEnv();
      const token = await getClientToken(env);
      const id = institutionId.trim();
      if (!id) return null;
      try {
        const { body } = await banksapiFetch(
          env,
          `/providers/v2/${encodeURIComponent(id)}`,
          { token },
        );
        return mapBanksapiProvider(body);
      } catch {
        return null;
      }
    },

    async listInstitutions(
      _country?: string | null,
      query?: string | null,
      groupId?: string | null,
    ): Promise<readonly RemoteInstitution[]> {
      const env = requireBanksapiEnv();
      const fallback = () => withBanksapiDemoProvider([], query, groupId);
      try {
        const token = await getClientToken(env);
        let mapped: readonly RemoteInstitution[] = [];
        try {
          const { body } = await banksapiFetch(env, "/providers/v2/coredata", {
            token,
          });
          mapped = mapBanksapiProviderList(body);
        } catch {
          const { body } = await banksapiFetch(env, "/providers/v2", {
            token,
          });
          mapped = mapBanksapiProviderList(body);
        }
        return withBanksapiDemoProvider(
          filterBanksapiInstitutions(mapped, query, groupId),
          query,
          groupId,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (isBanksapiAuthFailure(message)) {
          logger.warn("banksapi.providers_unavailable", {
            message: message.slice(0, 40),
          });
          return fallback();
        }
        throw err;
      }
    },

    async createConnectionSession(
      input: CreateConnectionSessionInput,
    ): Promise<ConnectionSession> {
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, input.userId);
      await clearBanksapiFormSessions(env, token, input.customerIp);
      const accessId = randomUUID();
      const { status, location } = await banksapiFetch(
        env,
        withBanksapiFullHistory("/customer/v2/bankzugaenge"),
        {
          method: "POST",
          token,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [accessId]: {} }),
          customerIp: input.customerIp,
        },
      );
      if (status !== 451 || !location) {
        logger.warn("banksapi.webform_missing", {
          status,
          hasLocation: Boolean(location),
        });
        throw new Error("BANKSAPI_WEBFORM_FAILED");
      }
      const authorizeUrl = banksapiWebformAuthorizeUrl(
        location,
        env,
        input.redirectUri,
      );
      if (!authorizeUrl) throw new Error("BANKSAPI_WEBFORM_FAILED");
      return {
        provider: "banksapi",
        sessionId: accessId,
        authorizeUrl,
      };
    },

    async createUpdateSession(
      input: UpdateConnectionSessionInput,
    ): Promise<ConnectionSession> {
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, input.userId);
      await clearBanksapiFormSessions(env, token, input.customerIp);
      const accessId = input.vendorConnectionId.trim();
      const { status, location, body } = await banksapiFetch(
        env,
        withBanksapiFullHistory("/customer/v2/bankzugaenge?refresh=true"),
        {
          method: "POST",
          token,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [accessId]: {} }),
          customerIp: input.customerIp,
        },
      );
      if (status === 451 && location) {
        const parsed = parseBanksapiWebformLocation(location, env.baseUrl);
        const authorizeUrl = banksapiWebformAuthorizeUrl(
          location,
          env,
          input.redirectUri,
        );
        return {
          provider: "banksapi",
          sessionId: parsed?.sessionId || accessId,
          authorizeUrl,
        };
      }
      const access = banksapiAccessFromMap(body, accessId) ?? body;
      const scaUrl = await followStartScaAuthorizeUrl(
        env,
        token,
        access,
        input.redirectUri,
        input.customerIp,
      );
      return {
        provider: "banksapi",
        sessionId: accessId,
        authorizeUrl: scaUrl,
      };
    },

    async handleCallback(
      input: HandleCallbackInput & { actor: AggregationActor },
    ): Promise<ConnectionResult> {
      const env = requireBanksapiEnv();
      const candidates = [input.state, input.code]
        .map((value) => value?.trim() ?? "")
        .filter(
          (value, index, all) =>
            value.length > 0 && all.indexOf(value) === index,
        );
      if (candidates.length === 0)
        throw new Error("BANKSAPI_CALLBACK_MISSING_REF");
      if (isBanksapiBaReentryFailure(input.error)) {
        return {
          connectionId: candidates[0] ?? "",
          status: "error",
          remoteAccountCount: 0,
        };
      }
      const token = await getUserToken(env, input.actor.userId);
      let accessId = candidates[0] ?? "";
      let body: unknown = null;
      for (const candidate of candidates) {
        const fetched = await banksapiFetch(
          env,
          `/customer/v2/bankzugaenge/${encodeURIComponent(candidate)}`,
          { token, optional: true, customerIp: input.actor.customerIp },
        );
        if (fetched.body) {
          accessId = candidate;
          body = fetched.body;
          break;
        }
      }
      if (!body) {
        const all = await banksapiFetch(env, "/customer/v2/bankzugaenge", {
          token,
          customerIp: input.actor.customerIp,
        });
        for (const candidate of candidates) {
          const nested = banksapiAccessFromMap(all.body, candidate);
          if (nested) {
            accessId = candidate;
            body = nested;
            break;
          }
        }
      }
      if (!body) {
        return {
          connectionId: accessId,
          status: "pending",
          remoteAccountCount: 0,
        };
      }
      const status = mapBanksapiConnectionStatus(body);
      const accounts = mapBanksapiProducts(body, accessId);
      return {
        connectionId: accessId,
        status:
          status === "active"
            ? "active"
            : status === "error"
              ? "error"
              : status === "needs_reauth"
                ? "needs_reauth"
                : "pending",
        remoteAccountCount: accounts.length,
        remoteInstitutionId: banksapiAccessProviderId(body),
      };
    },

    async listAccounts(
      sessionOrConnectionRef: string,
      actor: AggregationActor,
    ): Promise<readonly RemoteAccount[]> {
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, actor.userId);
      const accessId = sessionOrConnectionRef.trim();
      const { body } = await banksapiFetch(
        env,
        `/customer/v2/bankzugaenge/${encodeURIComponent(accessId)}`,
        { token, optional: true, customerIp: actor.customerIp },
      );
      if (!body) {
        const all = await banksapiFetch(env, "/customer/v2/bankzugaenge", {
          token,
          customerIp: actor.customerIp,
        });
        const nested = banksapiAccessFromMap(all.body, accessId);
        return mapBanksapiProducts(nested ?? all.body, accessId);
      }
      return mapBanksapiProducts(body, accessId);
    },

    async fetchAccountDetails(
      accountRef: string,
      actor: AggregationActor,
    ): Promise<RemoteAccountDetails | null> {
      const parsed = parseBanksapiAccountRef(accountRef);
      if (!parsed) return null;
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, actor.userId);
      const { body } = await banksapiFetch(
        env,
        `/customer/v2/bankzugaenge/${encodeURIComponent(parsed.accessId)}/${encodeURIComponent(parsed.productId)}`,
        { token, optional: true, customerIp: actor.customerIp },
      );
      return mapBanksapiProduct(body, parsed.accessId);
    },

    async fetchBalances(
      accountRef: string,
      actor: AggregationActor,
    ): Promise<readonly RemoteBalance[]> {
      const parsed = parseBanksapiAccountRef(accountRef);
      if (!parsed) return [];
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, actor.userId);
      const { body } = await banksapiFetch(
        env,
        `/customer/v2/bankzugaenge/${encodeURIComponent(parsed.accessId)}/${encodeURIComponent(parsed.productId)}`,
        { token, optional: true, customerIp: actor.customerIp },
      );
      const balance = mapBanksapiBalance(body, parsed.accessId);
      return balance ? [balance] : [];
    },

    async fetchTransactions(
      input: FetchTransactionsInput,
    ): Promise<readonly RemoteTransaction[]> {
      const parsed = parseBanksapiAccountRef(input.accountRef);
      if (!parsed) return [];
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, input.actor.userId);
      const path = await productRelPath(
        env,
        token,
        parsed.accessId,
        parsed.productId,
        "get_kontoumsaetze",
        "/kontoumsaetze",
        input.actor.customerIp,
      );
      const fetchOnce = async (since: string | null) => {
        const params = new URLSearchParams();
        if (since) params.set("from", `${since}T00:00:00.000Z`);
        const qs = params.toString() ? `?${params}` : "";
        const { body } = await banksapiFetch(env, `${path}${qs}`, {
          token,
          customerIp: input.actor.customerIp,
        });
        return mapBanksapiTransactionList(body);
      };
      try {
        return await fetchOnce(input.since ?? null);
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (input.since && isBanksapiBadSecuritiesQuery(message)) {
          logger.warn("banksapi.transactions_bad_query_retry", {
            accountRef: input.accountRef.slice(0, 12),
          });
          return fetchOnce(null);
        }
        throw err;
      }
    },

    async refreshRemoteData(
      vendorRef: string,
      actor: AggregationActor,
    ): Promise<AggregationRemoteRefresh> {
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, actor.userId);
      const accessId = vendorRef.trim();
      try {
        const { status, body } = await banksapiFetch(
          env,
          `/customer/v2/bankzugaenge?refresh=true`,
          {
            method: "POST",
            token,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ [accessId]: {} }),
            customerIp: actor.customerIp,
            timeoutMs: BANKSAPI_REFRESH_TIMEOUT_MS,
          },
        );
        if (status === 451) return "sca";
        const access = banksapiAccessFromMap(body, accessId) ?? body;
        if (await accessIndicatesSca(env, token, access, actor.customerIp)) {
          return "sca";
        }
        if (!access) {
          const latest = await banksapiFetch(
            env,
            `/customer/v2/bankzugaenge/${encodeURIComponent(accessId)}`,
            { token, optional: true, customerIp: actor.customerIp },
          );
          if (
            await accessIndicatesSca(env, token, latest.body, actor.customerIp)
          ) {
            return "sca";
          }
        }
        return "updated";
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (message === "BANKSAPI_HTTP_504") return "sca";
        logger.warn("banksapi.refresh_failed", {
          message: message.slice(0, 80),
        });
        return "unchanged";
      }
    },

    async fetchHoldings(
      accountRef: string,
      actor: AggregationActor,
    ): Promise<readonly RemoteHolding[]> {
      const parsed = parseBanksapiAccountRef(accountRef);
      if (!parsed) return [];
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, actor.userId);
      const path = await productRelPath(
        env,
        token,
        parsed.accessId,
        parsed.productId,
        "get_depotpositionen",
        "/depotpositionen",
        actor.customerIp,
      );
      try {
        const { body, status } = await banksapiFetch(env, path, {
          token,
          optional: true,
          customerIp: actor.customerIp,
        });
        if (status === 404 || body == null) return [];
        return mapBanksapiHoldingList(body);
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (isBanksapiOptionalEndpointMiss(message)) return [];
        throw err;
      }
    },

    async fetchSecuritiesTransactions(
      input: FetchTransactionsInput,
    ): Promise<RemoteSecuritiesTransactionsResult> {
      const parsed = parseBanksapiAccountRef(input.accountRef);
      if (!parsed) return { rows: [], unmapped: 0 };
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, input.actor.userId);
      const empty: RemoteSecuritiesTransactionsResult = {
        rows: [],
        unmapped: 0,
      };
      const depotPath = await productRelPath(
        env,
        token,
        parsed.accessId,
        parsed.productId,
        "get_depotumsaetze",
        "/depotumsaetze",
        input.actor.customerIp,
      );
      const cashPath = await productRelPath(
        env,
        token,
        parsed.accessId,
        parsed.productId,
        "get_kontoumsaetze",
        "/kontoumsaetze",
        input.actor.customerIp,
      );
      const fetchPath = async (
        path: string,
        since: string | null,
      ): Promise<RemoteSecuritiesTransactionsResult | "retry" | "miss"> => {
        const params = new URLSearchParams();
        if (since) params.set("from", `${since}T00:00:00.000Z`);
        const qs = params.toString() ? `?${params}` : "";
        try {
          const { body, status } = await banksapiFetch(env, `${path}${qs}`, {
            token,
            optional: true,
            customerIp: input.actor.customerIp,
          });
          if (status === 404 || body == null) return "miss";
          const mapped = mapBanksapiSecuritiesTransactionList(body);
          const source = path.endsWith("/kontoumsaetze")
            ? ("kontoumsaetze" as const)
            : ("depotumsaetze" as const);
          return { ...mapped, source };
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (
            isBanksapiBadSecuritiesQuery(message) ||
            message === "BANKSAPI_HTTP_405"
          ) {
            if (since) {
              logger.warn("banksapi.securities_transactions_bad_query_retry", {
                accountRef: input.accountRef.slice(0, 12),
              });
              return "retry";
            }
            return "miss";
          }
          if (isBanksapiOptionalEndpointMiss(message)) return "miss";
          throw error;
        }
      };

      const paths = [depotPath, cashPath];
      let answeredEmpty: RemoteSecuritiesTransactionsResult | null = null;
      let anyMiss = false;
      for (const path of paths) {
        const kontoumsaetzeFallback = path.endsWith("/kontoumsaetze");
        let result = await fetchPath(path, input.since ?? null);
        if (result === "retry") {
          result = await fetchPath(path, null);
        }
        if (result === "miss" || result === "retry") {
          anyMiss = true;
          logger.warn("banksapi.securities_transactions_miss", {
            accountRef: input.accountRef.slice(0, 12),
            path: path.split("/").slice(-1)[0],
            kind: result,
          });
          continue;
        }
        if (kontoumsaetzeFallback && result.rows.length === 0) {
          if (result.unmapped > 0) return result;
          continue;
        }
        if (result.unmapped > 0) {
          logger.warn("banksapi.securities_transactions_unmapped", {
            accountRef: input.accountRef.slice(0, 12),
            unmapped: result.unmapped,
            mapped: result.rows.length,
            types: result.unmappedTypes?.slice(0, 8),
          });
        }
        if (result.rows.length > 0 || result.unmapped > 0) return result;
        answeredEmpty = result;
      }
      if (answeredEmpty) {
        logger.info("banksapi.securities_transactions_empty", {
          accountRef: input.accountRef.slice(0, 12),
          source: answeredEmpty.source,
        });
        return { ...answeredEmpty, vendorMiss: false };
      }
      logger.warn("banksapi.securities_transactions_empty", {
        accountRef: input.accountRef.slice(0, 12),
        vendorMiss: anyMiss,
      });
      return { ...empty, vendorMiss: anyMiss };
    },

    async refreshConsent(
      connectionId: string,
      actor: AggregationActor,
    ): Promise<ConsentStatus> {
      const status = await this.getStatus(connectionId, actor);
      return {
        status: status.status,
        consentExpiresAt: status.consentExpiresAt,
      };
    },

    async deleteRemoteAccount(): Promise<"unsupported"> {
      return "unsupported";
    },

    async revoke(connectionId: string, actor: AggregationActor): Promise<void> {
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, actor.userId);
      await banksapiFetch(
        env,
        `/customer/v2/bankzugaenge/${encodeURIComponent(connectionId)}`,
        {
          method: "DELETE",
          token,
          optional: true,
          customerIp: actor.customerIp,
        },
      );
    },

    async getStatus(
      connectionId: string,
      actor: AggregationActor,
    ): Promise<ConnectionStatusView> {
      const env = requireBanksapiEnv();
      const token = await getUserToken(env, actor.userId);
      const { body } = await banksapiFetch(
        env,
        `/customer/v2/bankzugaenge/${encodeURIComponent(connectionId)}`,
        { token, optional: true, customerIp: actor.customerIp },
      );
      if (!body) {
        return {
          status: "pending",
          consentExpiresAt: null,
          lastSyncedAt: null,
        };
      }
      const rec =
        body && typeof body === "object"
          ? (body as Record<string, unknown>)
          : {};
      const mapped = mapBanksapiConnectionStatus(body);
      const needsSca = await accessIndicatesSca(
        env,
        token,
        body,
        actor.customerIp,
      );
      const timeout = typeof rec.timeout === "string" ? rec.timeout : null;
      const updated =
        typeof rec.aktualisierungszeitpunkt === "string"
          ? rec.aktualisierungszeitpunkt
          : null;
      return {
        status: needsSca ? "needs_reauth" : mapped,
        consentExpiresAt: timeout,
        lastSyncedAt: updated,
      };
    },
  };
}
