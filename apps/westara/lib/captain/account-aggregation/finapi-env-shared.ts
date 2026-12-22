/** Pure finAPI env parse — never logs secrets. */

import { z } from "zod";

export const FINAPI_DEFAULT_SANDBOX_BASE = "https://sandbox.finapi.io";
export const FINAPI_DEFAULT_WEBFORM_SANDBOX_BASE =
  "https://webform-sandbox.finapi.io";
export const FINAPI_LIVE_ACCESS_BASE = "https://live.finapi.io";
export const FINAPI_LIVE_WEBFORM_BASE = "https://webform-live.finapi.io";

const finapiEnvSchema = z.object({
  clientId: z.string().trim().min(1),
  clientSecret: z.string().trim().min(1),
  baseUrl: z.string().url(),
  webformBaseUrl: z.string().url(),
});

export type FinapiEnv = z.infer<typeof finapiEnvSchema>;

/** Access and Web Form 2.0 are separate hosts. */
/**
 * True when finAPI is configured and the Access host is not live.
 * Missing secrets stay false so an unconfigured deploy does not claim a test connection.
 */
export function finapiAccessHostIsSandbox(input?: {
  clientId?: string | null;
  clientSecret?: string | null;
  enabled?: string | null;
  baseUrl?: string | null;
}): boolean {
  const clientId = (input?.clientId ?? process.env.FINAPI_CLIENT_ID)?.trim();
  const clientSecret = (
    input?.clientSecret ?? process.env.FINAPI_CLIENT_SECRET
  )?.trim();
  if (!clientId || !clientSecret) return false;
  const enabled = (input?.enabled ?? process.env.FINAPI_ENABLED)?.trim();
  if (enabled === "false") return false;
  const base =
    (input?.baseUrl ?? process.env.FINAPI_BASE_URL)?.trim() ||
    FINAPI_DEFAULT_SANDBOX_BASE;
  return isFinapiSandboxAccessBase(base);
}

/** Sandbox access host. Live keeps the XS2A redirect. */
export function isFinapiSandboxAccessBase(accessBaseUrl: string): boolean {
  const base = accessBaseUrl.replace(/\/$/, "");
  return (
    base !== FINAPI_LIVE_ACCESS_BASE && !base.endsWith("://live.finapi.io")
  );
}

export function deriveFinapiWebformBaseUrl(accessBaseUrl: string): string {
  const base = accessBaseUrl.replace(/\/$/, "");
  if (base === FINAPI_LIVE_ACCESS_BASE || base.endsWith("://live.finapi.io")) {
    return FINAPI_LIVE_WEBFORM_BASE;
  }
  return FINAPI_DEFAULT_WEBFORM_SANDBOX_BASE;
}

/** Server callbacks must be public HTTPS. localhost / http fail finAPI validation. */
export function isFinapiPublicHttpsCallback(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost")) return false;
    if (host === "127.0.0.1" || host === "::1" || host.endsWith(".local")) {
      return false;
    }
    if (/^(10|127)\.\d+\.\d+\.\d+$/.test(host)) return false;
    if (/^192\.168\.\d+\.\d+$/.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(host)) return false;
    return host.includes(".");
  } catch {
    return false;
  }
}

/** Unlicensed clients cannot send redirectUrl in the POST body — append it on the Web Form URL. */
export function withFinapiWebFormReturnQuery(
  authorizeUrl: string,
  returnUrl: string,
  locale?: string,
): string {
  const url = new URL(authorizeUrl);
  url.searchParams.set("redirectUrl", returnUrl);
  url.searchParams.set("errorRedirectUrl", returnUrl);
  url.searchParams.set("abortRedirectUrl", returnUrl);
  if (locale === "en" || locale === "de") {
    url.searchParams.set("language", locale);
  }
  return url.toString();
}

export function parseFinapiEnv(input: {
  clientId?: string | null;
  clientSecret?: string | null;
  baseUrl?: string | null;
  webformBaseUrl?: string | null;
}): FinapiEnv | null {
  const clientId = input.clientId?.trim() ?? "";
  const clientSecret = input.clientSecret?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  const baseUrl = (
    input.baseUrl?.trim() || FINAPI_DEFAULT_SANDBOX_BASE
  ).replace(/\/$/, "");
  const webformBaseUrl = (
    input.webformBaseUrl?.trim() || deriveFinapiWebformBaseUrl(baseUrl)
  ).replace(/\/$/, "");
  const parsed = finapiEnvSchema.safeParse({
    clientId,
    clientSecret,
    baseUrl,
    webformBaseUrl,
  });
  return parsed.success ? parsed.data : null;
}
