/**
 * WealthAPI partner-API shapes used by the vendor client.
 * Pure: no fetch, no secrets.
 */

import { WEALTHAPI_MULTIBANKING_PROVIDER } from "@/lib/captain/wealthapi-connect/wealthapi-connect-env-shared";

/** Swagger example slug — tests only. Never hardcode Scalable. */
export const WEALTHAPI_EXAMPLE_BANK_SLUG = "TradeRepublic";

export const WEALTHAPI_AIS_REFUSED = "WEALTHAPI_AIS_REFUSED";
export const WEALTHAPI_BANK_SLUG_REQUIRED = "WEALTHAPI_BANK_SLUG_REQUIRED";

export type WealthApiMultibankingProvider =
  typeof WEALTHAPI_MULTIBANKING_PROVIDER;

export type WealthApiTppWebFormParams = {
  bankSlug: string;
  multibankingApiProvider: WealthApiMultibankingProvider;
  redirectUrl?: string;
  operation?: "CREATE" | "UPDATE" | "ADD_ACCOUNTS" | "ADD_INTERFACES";
};

export type WealthApiBankRow = {
  slug: string;
  name: string;
  bic: string | null;
  iconUrl: string | null;
};

export function requireWealthApiTppProvider(provider: string): void {
  if (provider !== WEALTHAPI_MULTIBANKING_PROVIDER) {
    throw new Error(WEALTHAPI_AIS_REFUSED);
  }
}

export function buildWealthApiTppWebFormBody(input: {
  bankSlug: string;
  multibankingApiProvider?: string | null;
  redirectUrl?: string | null;
  operation?: WealthApiTppWebFormParams["operation"];
}): WealthApiTppWebFormParams {
  requireWealthApiTppProvider(
    input.multibankingApiProvider?.trim() || WEALTHAPI_MULTIBANKING_PROVIDER,
  );
  const bankSlug = input.bankSlug.trim();
  if (!bankSlug) throw new Error(WEALTHAPI_BANK_SLUG_REQUIRED);
  const body: WealthApiTppWebFormParams = {
    bankSlug,
    multibankingApiProvider: WEALTHAPI_MULTIBANKING_PROVIDER,
  };
  const redirectUrl = input.redirectUrl?.trim();
  if (redirectUrl) body.redirectUrl = redirectUrl;
  if (input.operation) body.operation = input.operation;
  return body;
}

export function mapWealthApiBanks(payload: unknown): WealthApiBankRow[] {
  const banks =
    payload &&
    typeof payload === "object" &&
    Array.isArray((payload as { banks?: unknown }).banks)
      ? (payload as { banks: unknown[] }).banks
      : [];
  const out: WealthApiBankRow[] = [];
  for (const row of banks) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    if (rec.multibankingApiProvider !== WEALTHAPI_MULTIBANKING_PROVIDER) {
      continue;
    }
    const slug = typeof rec.slug === "string" ? rec.slug.trim() : "";
    if (!slug) continue;
    const name = typeof rec.name === "string" ? rec.name.trim() : slug;
    out.push({
      slug,
      name,
      bic:
        typeof rec.bic === "string" && rec.bic.trim() ? rec.bic.trim() : null,
      iconUrl:
        typeof rec.iconUrl === "string" && rec.iconUrl.trim()
          ? rec.iconUrl.trim()
          : null,
    });
  }
  return out;
}
