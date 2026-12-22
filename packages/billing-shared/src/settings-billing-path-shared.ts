/** Canonical SaaS tarif / billing settings path (not household collaboration). */

export const SETTINGS_BILLING_PATH = "/settings/billing" as const;

/** In-app Bitcoin / Lightning pay surface (Westara chrome + Back). */
export const SETTINGS_BILLING_BITCOIN_PATH =
  "/settings/billing/bitcoin" as const;

/**
 * Build `/settings/billing` with optional query (plan, source, subscription, …).
 * Does not include a legacy `tab=usage` param.
 */
export function buildSettingsBillingHref(
  query?: Record<string, string | null | undefined>,
): string {
  if (!query) return SETTINGS_BILLING_PATH;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value == null) continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    params.set(key, trimmed);
  }
  const qs = params.toString();
  return qs ? `${SETTINGS_BILLING_PATH}?${qs}` : SETTINGS_BILLING_PATH;
}

/** In-app pay page for an open BTCPay invoice. Empty id → path without query. */
export function buildSettingsBillingBitcoinHref(invoiceId: string): string {
  const id = invoiceId.trim();
  if (!id) return SETTINGS_BILLING_BITCOIN_PATH;
  return `${SETTINGS_BILLING_BITCOIN_PATH}?invoice=${encodeURIComponent(id)}`;
}

/** Read `?invoice=` from the Bitcoin pay page. */
export function parseSettingsBillingBitcoinInvoice(
  search: string | URLSearchParams | null | undefined,
): string | null {
  if (search == null) return null;
  const params =
    typeof search === "string"
      ? new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)
      : search;
  const invoice = params.get("invoice")?.trim() ?? "";
  return invoice || null;
}

/** Sign-in return so a pay-page deep link keeps its invoice. */
export function buildSettingsBillingBitcoinLoginHref(
  invoiceId: string,
): string {
  return `/login?callbackUrl=${encodeURIComponent(
    buildSettingsBillingBitcoinHref(invoiceId),
  )}`;
}
