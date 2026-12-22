import "server-only";

/**
 * Thin WealthAPI partner adapter. fetch only. Never log secrets.
 * Connect-Webview: POST /v2/tppWebForms with WEALTH_API — never FIN_API.
 */

import { parseRetryAfterMs } from "@/lib/captain/core/retry-after-shared";
import {
  joinWealthapiUrl,
  parseWealthapiEnv,
  WEALTHAPI_MULTIBANKING_PROVIDER,
  type WealthapiEnv,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-env-shared";
import {
  buildWealthApiTppWebFormBody,
  mapWealthApiBanks,
  type WealthApiBankRow,
  type WealthApiTppWebFormParams,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-vendor-shared";
import { logger } from "@/lib/logger";

export type WealthapiHttpError = Error & {
  code: string;
  status: number;
  /** Set on WEALTHAPI_RATE_LIMITED when the vendor sent Retry-After. */
  retryAfterMs?: number;
};

export const WEALTHAPI_RATE_LIMITED = "WEALTHAPI_RATE_LIMITED";
const WEALTHAPI_FETCH_TIMEOUT_MS = 20_000;

export type WealthapiLoginToken = {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number | null;
  tokenType: string | null;
};

export type WealthapiTppWebForm = {
  id: string;
  startWebFormFlowUrl: string;
  bankSlug: string | null;
  bankConnectionId: number | null;
};

function httpError(status: number, retryAfterMs?: number): WealthapiHttpError {
  const code =
    status === 401
      ? "WEALTHAPI_HTTP_401"
      : status === 403
        ? "WEALTHAPI_HTTP_403"
        : status === 429
          ? WEALTHAPI_RATE_LIMITED
          : `WEALTHAPI_HTTP_${status}`;
  const err = new Error(code) as WealthapiHttpError;
  err.code = code;
  err.status = status;
  if (retryAfterMs != null) err.retryAfterMs = retryAfterMs;
  return err;
}

function httpErrorFromResponse(res: Response): WealthapiHttpError {
  if (res.status !== 429) return httpError(res.status);
  return httpError(
    429,
    parseRetryAfterMs(res.headers.get("retry-after")) ?? undefined,
  );
}

/** fetch with a hard timeout; timeouts surface as WEALTHAPI_HTTP_504. */
async function wealthapiFetch(
  url: URL,
  init: RequestInit,
  path: string,
): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(WEALTHAPI_FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError")
    ) {
      logger.warn("wealthapi_connect.vendor_timeout", { path });
      throw httpError(504);
    }
    throw err;
  }
}

export function readWealthapiEnv(): WealthapiEnv | null {
  return parseWealthapiEnv({
    clientId: process.env.WEALTHAPI_CLIENT_ID,
    clientSecret: process.env.WEALTHAPI_CLIENT_SECRET,
    apiBase: process.env.WEALTHAPI_API_BASE,
    mandatorPublicId: process.env.WEALTHAPI_MANDATOR_PUBLIC_ID,
  });
}

export function isWealthapiSecretsPresent(): boolean {
  return readWealthapiEnv() !== null;
}

function requireWealthapiEnv(): WealthapiEnv {
  const env = readWealthapiEnv();
  if (!env) throw new Error("WEALTHAPI_NOT_CONFIGURED");
  return env;
}

async function wealthapiJson<T>(input: {
  env: WealthapiEnv;
  method: "GET" | "POST";
  path: string;
  query?: Record<string, string | undefined>;
  body?: unknown;
  accessToken?: string;
}): Promise<T> {
  const url = joinWealthapiUrl(input.env.apiBase, input.path);
  if (input.query) {
    for (const [key, value] of Object.entries(input.query)) {
      if (value == null || value === "") continue;
      url.searchParams.set(key, value);
    }
  }
  const headers: Record<string, string> = {
    accept: "application/json",
  };
  if (input.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (input.accessToken) {
    headers.authorization = `Bearer ${input.accessToken}`;
  }
  const res = await wealthapiFetch(
    url,
    {
      method: input.method,
      headers,
      body: input.body === undefined ? undefined : JSON.stringify(input.body),
      cache: "no-store",
    },
    input.path,
  );
  if (!res.ok) {
    logger.warn("wealthapi_connect.vendor_http", {
      status: res.status,
      path: input.path,
    });
    throw httpErrorFromResponse(res);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function fetchWealthapiAccessToken(input: {
  grantType: "password" | "refresh_token" | "client_credentials";
  username?: string;
  password?: string;
  refreshToken?: string;
}): Promise<WealthapiLoginToken> {
  const env = requireWealthapiEnv();
  const body: Record<string, string> = {
    grant_type: input.grantType,
    client_id: env.clientId,
    client_secret: env.clientSecret,
  };
  if (input.grantType === "password") {
    if (!input.username?.trim() || !input.password) {
      throw new Error("WEALTHAPI_OAUTH_CREDENTIALS_REQUIRED");
    }
    body.username = input.username.trim();
    body.password = input.password;
  }
  if (input.grantType === "refresh_token") {
    if (!input.refreshToken?.trim()) {
      throw new Error("WEALTHAPI_OAUTH_REFRESH_REQUIRED");
    }
    body.refresh_token = input.refreshToken.trim();
  }
  const data = await wealthapiJson<{
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    token_type?: string;
  }>({
    env,
    method: "POST",
    path: "oauth/access_token",
    body,
  });
  const accessToken = data.access_token?.trim() ?? "";
  if (!accessToken) throw new Error("WEALTHAPI_OAUTH_EMPTY");
  return {
    accessToken,
    refreshToken: data.refresh_token?.trim() || null,
    expiresIn:
      typeof data.expires_in === "number" && Number.isFinite(data.expires_in)
        ? data.expires_in
        : null,
    tokenType: data.token_type?.trim() || null,
  };
}

export async function listWealthApiBanks(input: {
  accessToken: string;
  search: string;
}): Promise<WealthApiBankRow[]> {
  const env = requireWealthapiEnv();
  const search = input.search.trim();
  if (!search) throw new Error("WEALTHAPI_BANK_SEARCH_REQUIRED");
  const data = await wealthapiJson<unknown>({
    env,
    method: "GET",
    path: "v1/banks",
    accessToken: input.accessToken,
    query: {
      search,
      multibankingProvider: WEALTHAPI_MULTIBANKING_PROVIDER,
    },
  });
  return mapWealthApiBanks(data);
}

export async function createWealthApiTppWebForm(input: {
  accessToken: string;
  bankSlug: string;
  redirectUrl?: string;
  operation?: WealthApiTppWebFormParams["operation"];
}): Promise<WealthapiTppWebForm> {
  const env = requireWealthapiEnv();
  const body = buildWealthApiTppWebFormBody({
    bankSlug: input.bankSlug,
    multibankingApiProvider: WEALTHAPI_MULTIBANKING_PROVIDER,
    redirectUrl: input.redirectUrl,
    operation: input.operation ?? "CREATE",
  });
  const data = await wealthapiJson<{
    id?: string;
    startWebFormFlowUrl?: string;
    bankSlug?: string;
    bankConnectionId?: number;
  }>({
    env,
    method: "POST",
    path: "v2/tppWebForms",
    accessToken: input.accessToken,
    body,
  });
  const id = data.id?.trim() ?? "";
  const startWebFormFlowUrl = data.startWebFormFlowUrl?.trim() ?? "";
  if (!id || !startWebFormFlowUrl) {
    throw new Error("WEALTHAPI_WEBFORM_EMPTY");
  }
  return {
    id,
    startWebFormFlowUrl,
    bankSlug: data.bankSlug?.trim() || body.bankSlug,
    bankConnectionId:
      typeof data.bankConnectionId === "number" ? data.bankConnectionId : null,
  };
}

export async function signupWealthapiUser(input: {
  email: string;
  password: string;
  mandatorPublicId: string;
}): Promise<{ id: string }> {
  const env = requireWealthapiEnv();
  const mandatorPublicId =
    input.mandatorPublicId.trim() || env.mandatorPublicId || "";
  if (!mandatorPublicId) throw new Error("WEALTHAPI_NOT_CONFIGURED");
  const url = joinWealthapiUrl(env.apiBase, "v1/signup");
  url.searchParams.set("skipSessionLogin", "true");
  const res = await wealthapiFetch(
    url,
    {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: input.email,
        password: input.password,
        acceptedAgb: true,
        mandatorPublicId,
        mandatorClientSecret: env.clientSecret,
      }),
      cache: "no-store",
    },
    "v1/signup",
  );
  if (!res.ok) {
    logger.warn("wealthapi_connect.vendor_http", {
      status: res.status,
      path: "v1/signup",
    });
    throw httpErrorFromResponse(res);
  }
  const data = (await res.json()) as { id?: number | string };
  const id = data.id != null ? String(data.id) : "";
  if (!id) throw new Error("WEALTHAPI_SIGNUP_EMPTY");
  return { id };
}

export async function getWealthApiTppWebForm(input: {
  accessToken: string;
  webformId: string;
}): Promise<WealthapiTppWebForm & { status: string | null }> {
  const env = requireWealthapiEnv();
  const data = await wealthapiJson<{
    id?: string;
    startWebFormFlowUrl?: string;
    bankSlug?: string;
    bankConnectionId?: number;
    bankConnectionInterfaceStatus?: string;
  }>({
    env,
    method: "GET",
    path: `v2/tppWebForms/${encodeURIComponent(input.webformId)}`,
    accessToken: input.accessToken,
  });
  return {
    id: data.id?.trim() || input.webformId,
    startWebFormFlowUrl: data.startWebFormFlowUrl?.trim() || "",
    bankSlug: data.bankSlug?.trim() || null,
    bankConnectionId:
      typeof data.bankConnectionId === "number" ? data.bankConnectionId : null,
    status: data.bankConnectionInterfaceStatus?.trim() || null,
  };
}

export async function completeWealthApiWebForm(input: {
  accessToken: string;
  webformId: string;
}): Promise<{ bankConnectionId: string | null }> {
  const env = requireWealthapiEnv();
  const data = await wealthapiJson<{
    bankConnection?: { id?: number };
    id?: number;
  }>({
    env,
    method: "POST",
    path: `v2/bankConnections/webFormFlow/${encodeURIComponent(input.webformId)}`,
    accessToken: input.accessToken,
    body: {},
  });
  const id = data.bankConnection?.id ?? data.id;
  return { bankConnectionId: id != null ? String(id) : null };
}

export type WealthapiVendorAccount = {
  id: string;
  type: string;
  name: string;
  currency: string;
  balance: number | null;
  iban: string | null;
};

function mapVendorAccounts(payload: unknown): WealthapiVendorAccount[] {
  const list = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === "object" &&
        Array.isArray((payload as { accounts?: unknown }).accounts)
      ? (payload as { accounts: unknown[] }).accounts
      : [];
  const out: WealthapiVendorAccount[] = [];
  for (const row of list) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const id = rec.id != null ? String(rec.id) : "";
    if (!id) continue;
    const type = typeof rec.type === "string" ? rec.type : "";
    out.push({
      id,
      type,
      name:
        typeof rec.accountName === "string"
          ? rec.accountName
          : typeof rec.name === "string"
            ? rec.name
            : id,
      currency:
        typeof rec.currency === "string" ? rec.currency.toUpperCase() : "EUR",
      balance: typeof rec.balance === "number" ? rec.balance : null,
      iban: typeof rec.iban === "string" ? rec.iban : null,
    });
  }
  return out;
}

export async function listWealthApiAccounts(input: {
  accessToken: string;
  bankConnectionId?: string;
}): Promise<WealthapiVendorAccount[]> {
  const env = requireWealthapiEnv();
  const data = await wealthapiJson<unknown>({
    env,
    method: "GET",
    path: "v1/accounts",
    accessToken: input.accessToken,
    query: input.bankConnectionId
      ? { bankConnectionId: input.bankConnectionId }
      : undefined,
  });
  return mapVendorAccounts(data);
}

export async function importWealthApiRemoteDepot(input: {
  accessToken: string;
  remoteDepotId: string;
}): Promise<void> {
  const env = requireWealthapiEnv();
  await wealthapiJson<unknown>({
    env,
    method: "POST",
    path: `v1/remoteDepots/${encodeURIComponent(input.remoteDepotId)}`,
    accessToken: input.accessToken,
    body: {},
  });
}

export async function listWealthApiBookings(input: {
  accessToken: string;
  accountId: string;
  minDate?: string;
}): Promise<unknown[]> {
  const env = requireWealthapiEnv();
  const rows: unknown[] = [];
  for (let page = 0; page < 20; page += 1) {
    const data = await wealthapiJson<unknown>({
      env,
      method: "GET",
      path: "v1/bookings",
      accessToken: input.accessToken,
      query: {
        accountId: input.accountId,
        minDate: input.minDate,
        page: String(page),
        perPage: "500",
      },
    });
    const chunk = Array.isArray(data)
      ? data
      : data &&
          typeof data === "object" &&
          Array.isArray((data as { content?: unknown }).content)
        ? (data as { content: unknown[] }).content
        : data &&
            typeof data === "object" &&
            Array.isArray((data as { bookings?: unknown }).bookings)
          ? (data as { bookings: unknown[] }).bookings
          : [];
    rows.push(...chunk);
    if (chunk.length < 500) break;
  }
  return rows;
}

export async function listWealthApiInvestments(input: {
  accessToken: string;
  depotId: string;
}): Promise<Array<{ numberOfLots: number; isin?: string; ticker?: string }>> {
  const env = requireWealthapiEnv();
  const data = await wealthapiJson<unknown>({
    env,
    method: "GET",
    path: "v1/investments",
    accessToken: input.accessToken,
    query: { depotId: input.depotId },
  });
  const list = Array.isArray(data)
    ? data
    : data &&
        typeof data === "object" &&
        Array.isArray((data as { content?: unknown }).content)
      ? (data as { content: unknown[] }).content
      : [];
  const out: Array<{ numberOfLots: number; isin?: string; ticker?: string }> =
    [];
  for (const row of list) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const lots = Number(rec.numberOfLots ?? 0);
    out.push({
      numberOfLots: Number.isFinite(lots) ? lots : 0,
      isin: typeof rec.isin === "string" ? rec.isin : undefined,
      ticker:
        typeof rec.tickerSymbol === "string" ? rec.tickerSymbol : undefined,
    });
  }
  return out;
}
