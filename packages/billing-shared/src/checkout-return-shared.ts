/** Client-safe helpers for Stripe Checkout return URLs. */

/**
 * Strip a one-shot checkout result query flag (e.g. `subscription`, `donation`)
 * while preserving tab and other params. Returns pathname+search for router.replace.
 */
export function stripCheckoutResultQuery(
  href: string,
  paramName: "subscription" | "donation" | "btcpay",
): string | null {
  try {
    const url = new URL(href, "http://localhost");
    if (!url.searchParams.has(paramName)) return null;
    url.searchParams.delete(paramName);
    const qs = url.searchParams.toString();
    return `${url.pathname}${qs ? `?${qs}` : ""}`;
  } catch {
    return null;
  }
}
