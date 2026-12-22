/** Short labels for Cockpit pulse + tenant billing metadata. */

export function planIdShortLabel(planId: string): string {
  const map: Record<string, string> = {
    free: "Free",
    saas_free: "Free",
    saas_pro: "Solo",
    saas_family: "Family",
    sovereign_full: "Sovereign",
  };
  return map[planId] ?? planId;
}

export function billingModeShortLabel(mode: string): string {
  const map: Record<string, string> = {
    none: "None",
    trial: "Trial",
    stripe: "Stripe",
    subscription: "Subscription",
    comped: "Comped",
    donation: "Donation",
  };
  return map[mode] ?? mode;
}

/** Payment rail label for tenant billing metadata. */
export function paymentMethodShortLabel(
  method: string | null | undefined,
): string {
  if (method === "stripe") return "Card (Stripe)";
  if (method === "btcpay") return "Bitcoin (BTCPay)";
  return "—";
}
