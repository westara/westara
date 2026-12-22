import "server-only";

import {
  noteLogoDevResponse,
  spendLogoDevCredit,
} from "@/lib/captain/merchants/merchant-logo-budget";
import { logoDevSearchFallbackOn } from "@/lib/captain/merchants/merchant-logo-budget-shared";
import {
  canonicalMerchantDomain,
  merchantLogoBrandQuery,
  merchantLogoSearchAccepts,
} from "@/lib/captain/merchants/merchant-logo-query-shared";
import { merchantLogoLabelText } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import {
  MERCHANT_LOGO_SEARCH_LIMIT,
  type MerchantLogoSearchMethod,
  type MerchantLogoSearchResponse,
  parseMerchantLogoSearchCandidates,
} from "@/lib/captain/merchants/merchant-logo-search-shared";
import {
  logoImageContentType,
  MERCHANT_LOGO_MAX_BYTES,
  type MerchantLogoTheme,
} from "@/lib/captain/merchants/merchant-logo-shared";
import { logger } from "@/lib/logger";

const LOGO_ENDPOINT = "https://api.logo.dev/v2/brands/logo";
const SEARCH_ENDPOINT = "https://api.logo.dev/v2/search";
/** Transaction beta lives on this host, not on api.logo.dev. */
const TRANSACTION_ENDPOINT = "https://www.logo.dev/api/transaction";

export type LogoDevImage = {
  bytes: Uint8Array;
  contentType: string;
  etag: string;
};

export type LogoDevPair = {
  light: LogoDevImage;
  /** Null when the dark file did not download. Never a copy of the light file. */
  dark: LogoDevImage | null;
};

export function logoDevSecret(): string | null {
  const value = process.env.LOGO_DEV_SECRET_KEY?.trim();
  return value || null;
}

/** Publishable token for img.logo.dev. The secret key is not accepted there. */
export function logoDevPublishableKey(): string | null {
  const value = process.env.LOGO_DEV_PUBLISHABLE_KEY?.trim();
  return value || null;
}

/** Direct image for one domain. The token stays in the query string. */
export function logoDevImageUrl(
  domain: string,
  token: string,
  theme: MerchantLogoTheme,
): string {
  const url = new URL(`https://img.logo.dev/${domain}`);
  url.searchParams.set("token", token);
  url.searchParams.set("format", "webp");
  url.searchParams.set("size", "128");
  url.searchParams.set("theme", theme);
  return url.toString();
}

export function isLogoDevAssetUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return (
      url.protocol === "https:" &&
      (url.hostname === "logo.dev" || url.hostname.endsWith(".logo.dev"))
    );
  } catch {
    return false;
  }
}

const LOGO_DEV_REDIRECT_LIMIT = 3;

/** Next hop when Location stays on an https logo.dev host. */
function logoDevRedirectUrl(
  from: string,
  location: string | null,
): string | null {
  if (!location) return null;
  try {
    const next = new URL(location, from);
    if (!isLogoDevAssetUrl(next.toString())) return null;
    return next.toString();
  } catch {
    return null;
  }
}

/**
 * GET one logo.dev file. A redirect is followed only while the next URL is
 * still an https logo.dev host. An off-host Location is not requested.
 */
async function fetchLogoDevHosted(
  startUrl: string,
  headers: Headers,
): Promise<Response | "off_host" | null> {
  if (!isLogoDevAssetUrl(startUrl)) return "off_host";
  let current = startUrl;
  for (let hop = 0; hop <= LOGO_DEV_REDIRECT_LIMIT; hop += 1) {
    const response = await fetch(
      current,
      logoDevServerInit(headers, "manual"),
    ).catch(() => null);
    if (!response) return null;
    if (response.status < 300 || response.status >= 400) return response;
    const next = logoDevRedirectUrl(current, response.headers.get("location"));
    if (!next) return "off_host";
    current = next;
  }
  return null;
}

/** Transparent WebP at 128px. Theme lightens or darkens a monochrome glyph. */
export function logoDevDownloadUrl(
  assetUrl: string,
  theme: MerchantLogoTheme,
): string {
  const downloadUrl = new URL(assetUrl);
  downloadUrl.searchParams.set("format", "webp");
  downloadUrl.searchParams.set("size", "128");
  downloadUrl.searchParams.set("theme", theme);
  return downloadUrl.toString();
}

type LogoLookup =
  | { kind: "download"; url: string; etag: string }
  | { kind: "missing" }
  | { kind: "later" };

/** Classify a Logo.dev JSON response. Does not read a payee. */
export function parseLogoDevLookup(status: number, body: unknown): LogoLookup {
  if (status === 404) return { kind: "missing" };
  if (status !== 200 || !body || typeof body !== "object")
    return { kind: "later" };
  const data = (body as { data?: { url?: unknown; etag?: unknown } }).data;
  if (!data || typeof data.url !== "string" || !isLogoDevAssetUrl(data.url)) {
    return { kind: "later" };
  }
  const etag = typeof data.etag === "string" ? data.etag.slice(0, 200) : "";
  return { kind: "download", url: data.url, etag };
}

function isLogoFile(
  value: LogoDevImage | "missing" | "skip",
): value is LogoDevImage {
  return typeof value === "object";
}

type BrandLogoRead =
  | { kind: "download"; url: string; etag: string }
  | { kind: "missing" }
  | { kind: "lookup_failed"; error: string; message: string }
  | { kind: "lookup_status"; status: number }
  | { kind: "bad_body" }
  | { kind: "bad_asset_url"; url: string };

const BRAND_LOGO_ATTEMPTS = 5;
const BRAND_LOGO_RETRY_MS = 1000;

/**
 * Split a Logo.dev JSON body the same way parseLogoDevLookup does, but keep
 * the reason. A 200 whose url is not an https logo.dev host is a bad asset
 * url. Any other unusable 200 is a bad body.
 */
function classifyBrandLogoRead(status: number, body: unknown): BrandLogoRead {
  if (status === 404) return { kind: "missing" };
  if (status !== 200) return { kind: "lookup_status", status };
  if (!body || typeof body !== "object") return { kind: "bad_body" };
  const data = (body as { data?: { url?: unknown } }).data;
  if (!data || typeof data.url !== "string") return { kind: "bad_body" };
  if (!isLogoDevAssetUrl(data.url)) {
    return { kind: "bad_asset_url", url: data.url };
  }
  const parsed = parseLogoDevLookup(status, body);
  if (parsed.kind !== "download") return { kind: "bad_body" };
  return parsed;
}

export type LogoDevBrandLookup = {
  lookup: "domain" | "isin" | "ticker" | "crypto";
  key: string;
};

function brandLogoEndpoint(id: LogoDevBrandLookup): string {
  const url = new URL(LOGO_ENDPOINT);
  url.searchParams.set(id.lookup, id.key);
  return url.toString();
}

/**
 * GET /v2/brands/logo for one identifier. 202 means Logo.dev is still
 * preparing the file. Ask again before giving up. Retries are not billed.
 * Send exactly one of domain, isin, ticker, or crypto. Never a company name.
 */
async function lookupBrandLogo(
  id: LogoDevBrandLookup,
  secret: string,
  requestInit: (headers: Headers) => RequestInit,
): Promise<BrandLogoRead> {
  const endpoint = brandLogoEndpoint(id);
  for (let attempt = 0; attempt < BRAND_LOGO_ATTEMPTS; attempt += 1) {
    const headers = new Headers();
    headers.set("Authorization", `Bearer ${secret}`);
    headers.set("Accept", "application/json");
    const lookupRes = await fetch(endpoint, requestInit(headers)).catch(
      (error: unknown) => error,
    );
    if (!(lookupRes instanceof Response)) {
      return { kind: "lookup_failed", ...lookupErrorLog(lookupRes) };
    }
    await noteLogoDevResponse("logo", lookupRes);
    if (lookupRes.status === 202 && attempt < BRAND_LOGO_ATTEMPTS - 1) {
      await new Promise((resolve) => setTimeout(resolve, BRAND_LOGO_RETRY_MS));
      continue;
    }
    const body =
      lookupRes.status === 200
        ? await lookupRes.json().catch(() => null)
        : null;
    if (lookupRes.status === 200 && body == null) return { kind: "bad_body" };
    return classifyBrandLogoRead(lookupRes.status, body);
  }
  return { kind: "lookup_status", status: 202 };
}

function merchantLookupFrom(lookup: BrandLogoRead): LogoLookup | "skip" {
  if (lookup.kind === "download") return lookup;
  if (lookup.kind === "missing") return { kind: "missing" };
  if (lookup.kind === "lookup_failed") return "skip";
  return { kind: "later" };
}

async function lookupLogo(domain: string): Promise<LogoLookup | "skip"> {
  const secret = logoDevSecret();
  if (!secret) return "skip";
  if (!(await spendLogoDevCredit("logo"))) return "skip";
  const lookup = await lookupBrandLogo(
    { lookup: "domain", key: domain },
    secret,
    (headers) => ({
      headers,
      signal: AbortSignal.timeout(8000),
    }),
  );
  return merchantLookupFrom(lookup);
}

async function downloadLogo(
  assetUrl: string,
  theme: MerchantLogoTheme,
  etag: string,
): Promise<LogoDevImage | "missing" | "skip"> {
  const accept = new Headers();
  accept.set("Accept", "image/webp,image/png,image/jpeg");
  const file = await fetchLogoDevHosted(
    logoDevDownloadUrl(assetUrl, theme),
    accept,
  );
  if (file === "off_host" || !file?.ok) return "skip";
  const contentType = logoImageContentType(file.headers.get("content-type"));
  if (!contentType) return "missing";
  const buffer = await file.arrayBuffer().catch(() => null);
  if (!buffer) return "skip";
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0 || bytes.byteLength > MERCHANT_LOGO_MAX_BYTES) {
    return "missing";
  }
  return {
    bytes,
    contentType,
    etag,
  };
}

/**
 * Download light and dark for one allow-listed domain.
 * The caller must not pass a payee.
 * Returns "fresh" when the stored etag still matches, "skip" when the key
 * is unset or Logo.dev is not ready.
 */
export async function fetchLogoDevLogo(
  domain: string,
  previousEtag?: string | null,
): Promise<LogoDevPair | "missing" | "skip" | "fresh"> {
  const publishable = logoDevPublishableKey();
  if (publishable) {
    if (!(await spendLogoDevCredit("logo"))) return "skip";
    const [light, dark] = await Promise.all([
      downloadLogo(logoDevImageUrl(domain, publishable, "light"), "light", ""),
      downloadLogo(logoDevImageUrl(domain, publishable, "dark"), "dark", ""),
    ]);
    if (isLogoFile(light)) {
      return { light, dark: isLogoFile(dark) ? dark : null };
    }
  }
  const lookup = await lookupLogo(domain);
  if (lookup === "skip" || lookup.kind === "later") return "skip";
  if (lookup.kind === "missing") return "missing";
  if (previousEtag && lookup.etag && lookup.etag === previousEtag) {
    return "fresh";
  }
  const [light, dark] = await Promise.all([
    downloadLogo(lookup.url, "light", lookup.etag),
    downloadLogo(lookup.url, "dark", lookup.etag),
  ]);
  if (!isLogoFile(light)) {
    if (light === "skip" || dark === "skip") return "skip";
    return "missing";
  }
  return { light, dark: isLogoFile(dark) ? dark : null };
}

export type LogoDevIdentify =
  | { kind: "domain"; domain: string }
  | { kind: "untrusted"; domain: string }
  | { kind: "missing" }
  | { kind: "skip" };

function domainFromRecord(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const domain = (value as { domain?: unknown }).domain;
  if (typeof domain !== "string") return null;
  return canonicalMerchantDomain(domain);
}

function entityIdFrom(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const id = (value as { entity_id?: unknown }).entity_id;
  if (typeof id !== "string") return null;
  const trimmed = id.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * A Transaction row. A logo is shown only when the row is `matched` and
 * Brand has an `entity_id`. `cleaned` is a finished miss. Any other status
 * is a skip, so it is not cached as a miss.
 */
export function parseLogoDevTransaction(
  status: number,
  body: unknown,
): LogoDevIdentify {
  if (status !== 200 || !body || typeof body !== "object")
    return { kind: "skip" };
  const record = body as { data?: unknown };
  const inner =
    record.data && typeof record.data === "object" ? record.data : record;
  if (!inner || typeof inner !== "object") return { kind: "skip" };
  const state =
    typeof (inner as { status?: unknown }).status === "string"
      ? (inner as { status: string }).status
      : "";
  if (state === "cleaned") return { kind: "missing" };
  if (state !== "matched") return { kind: "skip" };
  const domain = domainFromRecord(inner);
  if (!domain) return { kind: "missing" };
  if (!entityIdFrom(inner)) return { kind: "untrusted", domain };
  return { kind: "domain", domain };
}

function transactionSecret(): string | null {
  const value = process.env.LOGO_DEV_TRANSACTION_KEY?.trim();
  return value || null;
}

export function logoDevTransactionConfigured(): boolean {
  return transactionSecret() != null;
}

async function identifyLogoDevMerchant(
  descriptor: string,
  country: string | null,
  secret: string,
): Promise<LogoDevIdentify> {
  // Shared cap and pause: every validated call counts, repeats included.
  if (!(await spendLogoDevCredit("transaction"))) return { kind: "skip" };
  try {
    const payload: { transaction: string; country_code?: string } = {
      transaction: descriptor.slice(0, 1024),
    };
    if (country) payload.country_code = country;
    const response = await fetch(TRANSACTION_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
    await noteLogoDevResponse("transaction", response);
    const body =
      response.status === 200 ? await response.json().catch(() => null) : null;
    return parseLogoDevTransaction(response.status, body);
  } catch {
    return { kind: "skip" };
  }
}

/** First Search row, and only when the name is the brand we asked for. */
export function parseLogoDevSearch(
  status: number,
  body: unknown,
  query: string,
): LogoDevIdentify {
  if (status !== 200) return { kind: "skip" };
  const list = Array.isArray(body)
    ? body
    : body &&
        typeof body === "object" &&
        Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : null;
  if (!list) return { kind: "skip" };
  if (list.length === 0) return { kind: "missing" };
  const first = list[0];
  if (!first || typeof first !== "object") return { kind: "missing" };
  const domain = domainFromRecord(first);
  const name = (first as { name?: unknown }).name;
  if (!domain || typeof name !== "string") return { kind: "missing" };
  if (!merchantLogoSearchAccepts(query, name)) return { kind: "missing" };
  return { kind: "domain", domain };
}

/**
 * One Brand Search call. Skip when the secret is missing, the daily cap
 * is spent, or the network fails. The body is parsed by the caller.
 */
async function requestLogoDevSearch(
  query: string,
  method: MerchantLogoSearchMethod,
  limit: number,
): Promise<{ status: number; body: unknown } | "skip"> {
  const secret = logoDevSecret();
  if (!secret) return "skip";
  if (!(await spendLogoDevCredit("search"))) return "skip";
  try {
    const url = new URL(SEARCH_ENDPOINT);
    url.searchParams.set("q", query.slice(0, 80));
    url.searchParams.set("method", method);
    url.searchParams.set("limit", String(limit));
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(4000),
    });
    await noteLogoDevResponse("search", response);
    const body =
      response.status === 200 ? await response.json().catch(() => null) : null;
    return { status: response.status, body };
  } catch {
    return "skip";
  }
}

/**
 * Brand Search for a short company name. Not used for a card slip.
 * A miss is final. An auth or rate error is a skip.
 */
async function searchCleanBrand(descriptor: string): Promise<LogoDevIdentify> {
  const query = merchantLogoBrandQuery(descriptor);
  if (!query) return { kind: "skip" };
  const result = await requestLogoDevSearch(query, "match", 1);
  if (result === "skip") return { kind: "skip" };
  return parseLogoDevSearch(result.status, result.body, query);
}

/**
 * Ranked brands for the Merchant marks picker.
 * The cleaned name is the only query. The first hit is not accepted.
 */
export async function searchLogoDevBrands(
  query: string,
  method: MerchantLogoSearchMethod,
): Promise<MerchantLogoSearchResponse> {
  const clean = merchantLogoLabelText(query);
  if (!clean) return { outcome: "unavailable", candidates: [] };
  const result = await requestLogoDevSearch(
    clean,
    method,
    MERCHANT_LOGO_SEARCH_LIMIT,
  );
  if (result === "skip") return { outcome: "unavailable", candidates: [] };
  return parseMerchantLogoSearchCandidates(result.status, result.body);
}

/**
 * Company domain for a scrubbed merchant line.
 * Transaction when its beta key is set. Brand Search only when
 * LOGO_DEV_SEARCH_FALLBACK=on, and only for a one- or two-word company.
 * Otherwise a skip, so nothing is cached and the category tile stays. The caller must not pass a person or an IBAN.
 */
export async function resolveLogoDevCompany(input: {
  descriptor: string;
  country: string | null;
}): Promise<LogoDevIdentify> {
  const transactionKey = transactionSecret();
  if (transactionKey) {
    return identifyLogoDevMerchant(
      input.descriptor,
      input.country,
      transactionKey,
    );
  }
  if (!logoDevSearchFallbackOn()) return { kind: "skip" };
  return searchCleanBrand(input.descriptor);
}

/**
 * Outbound Logo.dev call. Only these headers. No cookie, referrer, or client IP.
 * The lookup uses redirect "error" so the bearer token cannot follow a
 * redirect. File downloads pass "manual" and follow only logo.dev hosts.
 */
export function logoDevServerInit(
  headers: Headers,
  redirect: RequestRedirect = "error",
): RequestInit {
  return {
    method: "GET",
    headers,
    cache: "no-store",
    redirect,
    referrerPolicy: "no-referrer",
    credentials: "omit",
    signal: AbortSignal.timeout(8000),
  };
}

/**
 * Name and message only. A fetch TypeError can embed the request URL or a
 * bearer token; neither belongs in the log.
 */
function lookupErrorLog(error: unknown): { error: string; message: string } {
  const name = error instanceof Error && error.name ? error.name : "Error";
  const raw = error instanceof Error ? error.message : "";
  const message = raw
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\b(?:sk|pk)_[A-Za-z0-9_-]+/g, "")
    .replace(/Bearer\s+\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
  return { error: name, message };
}

type HoldingSkipReason =
  | "no_key"
  | "lookup_failed"
  | "lookup_status"
  | "bad_body"
  | "bad_asset_url"
  | "file_failed"
  | "file_status"
  | "bad_type"
  | "redirect"
  | "size";

/**
 * Host and one path label. The signed token sits in a later segment or in the
 * query string, and neither is logged.
 */
function assetUrlLogFields(assetUrl: string): { host: string; path: string } {
  try {
    const url = new URL(assetUrl);
    const segment = url.pathname.split("/").filter(Boolean)[0] ?? "";
    const path =
      url.pathname.startsWith("/assets/") || url.pathname === "/assets"
        ? "/assets"
        : /^[a-z0-9.-]{1,253}$/i.test(segment) && segment.includes(".")
          ? `/${segment}`
          : "/";
    return { host: url.hostname, path };
  } catch {
    return { host: "", path: "/" };
  }
}

function warnHoldingLogoSkip(
  reason: HoldingSkipReason,
  fields: {
    lookup: LogoDevBrandLookup["lookup"];
    key: string;
    status?: number;
    assetUrl?: string;
    error?: string;
    message?: string;
  },
): void {
  const asset = fields.assetUrl ? assetUrlLogFields(fields.assetUrl) : {};
  logger.warn("holding_logo.skip", {
    reason,
    lookup: fields.lookup,
    key: fields.key,
    ...(fields.status !== undefined ? { status: fields.status } : {}),
    ...(fields.error !== undefined ? { error: fields.error } : {}),
    ...(fields.message !== undefined ? { message: fields.message } : {}),
    ...asset,
  });
}

/**
 * Signed asset from the Logo.dev API. Same host rule as the merchant download:
 * any https logo.dev URL, not only /assets/. Does not build img.logo.dev/{domain}.
 * Size is the caller's pixels. 64 is the holdings tile at 2× and is inside the
 * API maximum of 800.
 */
function brandImageUrl(assetUrl: string, size: string): string | null {
  if (!isLogoDevAssetUrl(assetUrl)) return null;
  const url = new URL(assetUrl);
  const pixels = /^\d{2,4}$/.test(size) ? size : "64";
  url.searchParams.set("format", "webp");
  url.searchParams.set("size", pixels);
  return url.toString();
}

function asBrandLookup(query: string | LogoDevBrandLookup): LogoDevBrandLookup {
  return typeof query === "string" ? { lookup: "domain", key: query } : query;
}

/**
 * Crypto mark on the image CDN.
 * `https://img.logo.dev/crypto/BTC?token=<pk_>&format=png&size=64&fallback=404`.
 * The token must be a publishable key. A secret key is refused, not sent.
 */
export function logoDevCryptoImageUrl(
  symbol: string,
  token: string,
  size: string,
): string | null {
  const clean = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,15}$/.test(clean)) return null;
  if (!token.startsWith("pk_") || token.includes("sk_")) return null;
  const pixels = /^\d{2,4}$/.test(size) ? size : "64";
  const url = new URL(`https://img.logo.dev/crypto/${clean}`);
  url.searchParams.set("token", token);
  url.searchParams.set("format", "png");
  url.searchParams.set("size", pixels);
  url.searchParams.set("fallback", "404");
  return url.toString();
}

/**
 * One coin image from img.logo.dev/crypto. 404 is a miss. Any other
 * non-200, or a network failure, is a skip and is not stored.
 * Holdings do not spend a merchant daily credit. The response is still
 * noted, so a 401 or 429 pauses the shared logo bucket.
 */
async function fetchLogoDevCryptoImage(
  id: LogoDevBrandLookup,
  size: string,
): Promise<LogoDevImage | "missing" | "skip"> {
  const publishable = logoDevPublishableKey();
  const fileUrl = publishable
    ? logoDevCryptoImageUrl(id.key, publishable, size)
    : null;
  if (!publishable || !fileUrl) {
    warnHoldingLogoSkip("no_key", id);
    return "skip";
  }
  const accept = new Headers();
  accept.set("Accept", "image/png,image/webp,image/jpeg");
  const file = await fetchLogoDevHosted(fileUrl, accept);
  if (file === "off_host") {
    warnHoldingLogoSkip("redirect", { ...id, assetUrl: fileUrl });
    return "skip";
  }
  if (!file) {
    warnHoldingLogoSkip("file_failed", { ...id, assetUrl: fileUrl });
    return "skip";
  }
  await noteLogoDevResponse("logo", file);
  if (file.status === 404) {
    warnHoldingLogoSkip("file_status", {
      ...id,
      status: 404,
      assetUrl: fileUrl,
    });
    return "missing";
  }
  if (!file.ok) {
    warnHoldingLogoSkip("file_status", {
      ...id,
      status: file.status,
      assetUrl: fileUrl,
    });
    return "skip";
  }
  const contentType = logoImageContentType(file.headers.get("content-type"));
  if (!contentType) {
    warnHoldingLogoSkip("bad_type", {
      ...id,
      status: file.status,
      assetUrl: fileUrl,
    });
    return "missing";
  }
  const buffer = await file.arrayBuffer().catch(() => null);
  if (!buffer) {
    warnHoldingLogoSkip("file_failed", {
      ...id,
      status: file.status,
      assetUrl: fileUrl,
    });
    return "skip";
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0 || bytes.byteLength > MERCHANT_LOGO_MAX_BYTES) {
    warnHoldingLogoSkip("size", {
      ...id,
      status: file.status,
      assetUrl: fileUrl,
    });
    return "missing";
  }
  const etag = (file.headers.get("etag") ?? "")
    .replaceAll('"', "")
    .slice(0, 200);
  return { bytes, contentType, etag };
}

/**
 * One logo file for a company domain, an ISIN, a ticker, or a crypto symbol.
 * Domain, ISIN, and ticker use the secret key on the brands API. Crypto uses
 * the publishable key on img.logo.dev/crypto and does not send the secret.
 * A string argument is a domain.
 * Callers must not pass a request, a cookie, or a client address.
 * Holdings do not spend a merchant daily credit: a fleet of marks must not
 * fail closed when that counter cannot be read.
 */
export async function fetchLogoDevBrandImage(
  query: string | LogoDevBrandLookup,
  options?: { size?: string },
): Promise<LogoDevImage | "missing" | "skip"> {
  const id = asBrandLookup(query);
  if (id.lookup === "crypto") {
    return fetchLogoDevCryptoImage(id, options?.size ?? "64");
  }
  const secret = logoDevSecret();
  if (!secret) {
    warnHoldingLogoSkip("no_key", id);
    return "skip";
  }
  const lookup = await lookupBrandLogo(id, secret, (headers) =>
    logoDevServerInit(headers),
  );
  if (lookup.kind === "lookup_failed") {
    warnHoldingLogoSkip("lookup_failed", {
      ...id,
      error: lookup.error,
      message: lookup.message,
    });
    return "skip";
  }
  if (lookup.kind === "missing") {
    warnHoldingLogoSkip("lookup_status", { ...id, status: 404 });
    return "missing";
  }
  if (lookup.kind === "lookup_status") {
    warnHoldingLogoSkip("lookup_status", {
      ...id,
      status: lookup.status,
    });
    return "skip";
  }
  if (lookup.kind === "bad_body") {
    warnHoldingLogoSkip("bad_body", { ...id, status: 200 });
    return "skip";
  }
  if (lookup.kind === "bad_asset_url") {
    warnHoldingLogoSkip("bad_asset_url", {
      ...id,
      status: 200,
      assetUrl: lookup.url,
    });
    return "skip";
  }
  const fileUrl = brandImageUrl(lookup.url, options?.size ?? "64");
  if (!fileUrl) {
    warnHoldingLogoSkip("bad_asset_url", {
      ...id,
      status: 200,
      assetUrl: lookup.url,
    });
    return "skip";
  }
  const accept = new Headers();
  accept.set("Accept", "image/webp,image/png,image/jpeg");
  const file = await fetchLogoDevHosted(fileUrl, accept);
  if (file === "off_host") {
    warnHoldingLogoSkip("redirect", { ...id, assetUrl: lookup.url });
    return "skip";
  }
  if (!file) {
    warnHoldingLogoSkip("file_failed", { ...id, assetUrl: lookup.url });
    return "skip";
  }
  if (!file.ok) {
    warnHoldingLogoSkip("file_status", {
      ...id,
      status: file.status,
      assetUrl: lookup.url,
    });
    return file.status === 404 ? "missing" : "skip";
  }
  const contentType = logoImageContentType(file.headers.get("content-type"));
  if (!contentType) {
    warnHoldingLogoSkip("bad_type", {
      ...id,
      status: file.status,
      assetUrl: lookup.url,
    });
    return "missing";
  }
  const buffer = await file.arrayBuffer().catch(() => null);
  if (!buffer) {
    warnHoldingLogoSkip("file_failed", {
      ...id,
      status: file.status,
      assetUrl: lookup.url,
    });
    return "skip";
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0 || bytes.byteLength > MERCHANT_LOGO_MAX_BYTES) {
    warnHoldingLogoSkip("size", {
      ...id,
      status: file.status,
      assetUrl: lookup.url,
    });
    return "missing";
  }
  return { bytes, contentType, etag: lookup.etag };
}

/** One theme, for a row that already has the other file. */
export async function fetchLogoDevTheme(
  domain: string,
  theme: MerchantLogoTheme,
): Promise<LogoDevImage | "missing" | "skip"> {
  const lookup = await lookupLogo(domain);
  if (lookup === "skip" || lookup.kind === "later") return "skip";
  if (lookup.kind === "missing") return "missing";
  return downloadLogo(lookup.url, theme, lookup.etag);
}
