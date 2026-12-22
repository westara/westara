/**
 * Pure BANKSapi session/SCA path helpers — no HTTP, no secrets.
 * Kept out of banksapi-client.ts so the vendor adapter stays under the god-file cap.
 */

import type { RemoteInstitution } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import type { BanksapiEnv } from "@/lib/captain/account-aggregation/banksapi-env-shared";
import { isBanksapiBrowserCallback } from "@/lib/captain/account-aggregation/banksapi-env-shared";
import {
  parseBanksapiWebformLocation,
  withBanksapiCallbackUrl,
} from "@/lib/captain/account-aggregation/banksapi-map-shared";
import { redactIbanLikeTokens } from "@/lib/observability/pii-redact-shared";

export function banksapiCustomerIpHeader(
  ip: string | null | undefined,
): Record<string, string> {
  const value = ip?.trim() ?? "";
  if (!value) return {};
  return { "Customer-IP-Address": value };
}

/** Path only — no query, no body, no secrets, no IBAN. */
export function banksapiLogPath(path: string): string {
  const bare = path.split("?")[0] ?? path;
  return redactIbanLikeTokens(bare).slice(0, 96);
}

export function filterBanksapiInstitutions(
  list: readonly RemoteInstitution[],
  query?: string | null,
  groupId?: string | null,
): RemoteInstitution[] {
  const group = groupId?.trim() ?? "";
  const search = query?.trim().toLowerCase() ?? "";
  return list.filter((row) => {
    if (group && row.groupId !== group) return false;
    if (!search) return true;
    const hay = `${row.name} ${row.blz ?? ""} ${row.bic ?? ""}`.toLowerCase();
    return hay.includes(search);
  });
}

export function banksapiWebformAuthorizeUrl(
  location: string | null,
  env: BanksapiEnv,
  redirectUri: string,
): string {
  const parsed = parseBanksapiWebformLocation(location, env.baseUrl);
  if (!parsed?.authorizeUrl) return "";
  return isBanksapiBrowserCallback(redirectUri)
    ? withBanksapiCallbackUrl(parsed.authorizeUrl, redirectUri)
    : parsed.authorizeUrl;
}

export function banksapiProductFallbackPath(
  accessId: string,
  productId: string,
  suffix: string,
): string {
  return `/customer/v2/bankzugaenge/${encodeURIComponent(accessId)}/${encodeURIComponent(productId)}${suffix}`;
}
