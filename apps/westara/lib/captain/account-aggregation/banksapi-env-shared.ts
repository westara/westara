/** Pure BANKSapi env parse — never logs secrets. */

import { z } from "zod";

export const BANKSAPI_DEFAULT_BASE = "https://banksapi.io";

const banksapiEnvSchema = z.object({
  clientId: z.string().trim().min(1),
  clientSecret: z.string().trim().min(1),
  tenant: z.string().trim().min(1),
  baseUrl: z.string().url(),
});

export type BanksapiEnv = z.infer<typeof banksapiEnvSchema>;

export function parseBanksapiEnv(input: {
  clientId?: string | null;
  clientSecret?: string | null;
  tenant?: string | null;
  baseUrl?: string | null;
  /** Legacy single-key slot — treated as client secret when clientId is set. */
  apiKey?: string | null;
}): BanksapiEnv | null {
  const clientId = input.clientId?.trim() ?? "";
  const clientSecret = input.clientSecret?.trim() || input.apiKey?.trim() || "";
  const tenant = input.tenant?.trim() ?? "";
  if (!clientId || !clientSecret || !tenant) return null;
  const baseUrl = (input.baseUrl?.trim() || BANKSAPI_DEFAULT_BASE).replace(
    /\/$/,
    "",
  );
  const parsed = banksapiEnvSchema.safeParse({
    clientId,
    clientSecret,
    tenant,
    baseUrl,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * BANKSapi OAuth Basic user is `{tenant}/{clientId}`.
 * Leave an already-scoped `tenant/client` value alone.
 */
export function banksapiOAuthBasicUser(
  clientId: string,
  tenant: string,
): string {
  const id = clientId.trim();
  const name = tenant.trim();
  if (!id || id.includes("/")) return id;
  if (!name) return id;
  return `${name}/${id}`;
}

/**
 * REG/Protect `callbackUrl` is a browser return, not a server webhook.
 * BANKSapi aborts the form with `NO_CALLBACK_URL` when it is missing.
 * Their quick start uses `http://`, so localhost is a valid return.
 */
export function isBanksapiBrowserCallback(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    return parsed.hostname.length > 0;
  } catch {
    return false;
  }
}
