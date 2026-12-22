/** Client-safe billing funnel attribution — shared with upgrade rescue deep links. */

export const BILLING_CHECKOUT_SOURCES = [
  "partner_nudge",
  "bridge_teaser",
  "bridge_household_teaser",
  "usage_tab",
  /** Avatar / profile account menu → usage tab. */
  "account_menu",
  "plans_page",
  /** Public marketing-web site (apps/marketing-web) — landing / GTM CTAs. */
  "marketing_site",
  "grok_hub",
  "quota_symbols",
  "quota_watchlist",
  "ai_gate",
  "ai_insights",
  "budget_intelligence",
  /** Setup checklist — invite family (Family plan). */
  "setup_invite_family",
  /** Setup checklist — Open Banking when live (Solo+). */
  "setup_open_banking",
  /** Integrations → Banks & brokers upgrade (AIS). */
  "integrations_open_banking",
  "ops_campaign",
  /** Billing Keep Solo (signup-trial conversion). */
  "signup_trial",
  /** Free tarif on a Berichte route → reports plan gate upsell. */
  "reports_gate",
  /** Free tarif on a Rechner route → the same plan gate, own attribution. */
  "calculators_gate",
  "unknown",
] as const;

export type BillingCheckoutSource = (typeof BILLING_CHECKOUT_SOURCES)[number];

export function normalizeBillingCheckoutSource(
  value: string | null | undefined,
): BillingCheckoutSource {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return "unknown";
  if ((BILLING_CHECKOUT_SOURCES as readonly string[]).includes(normalized)) {
    return normalized as BillingCheckoutSource;
  }
  return "unknown";
}
