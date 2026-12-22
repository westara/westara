/** Build Stripe Dashboard deep links for operator support — no secrets. */

export type StripeDashboardResource =
  | "customers"
  | "subscriptions"
  | "payments"
  | "invoices";

export type StripeDashboardSettingsResource =
  | "webhooks"
  | "apikeys"
  | "products"
  | "settings";

function stripeDashboardBase(
  resource: StripeDashboardResource,
  testMode: boolean,
): string {
  const prefix = testMode ? "/test" : "";
  return `https://dashboard.stripe.com${prefix}/${resource}`;
}

export function buildStripeCustomerDashboardUrl(
  stripeCustomerId: string,
  testMode = false,
): string {
  return `${stripeDashboardBase("customers", testMode)}/${stripeCustomerId}`;
}

export function buildStripeSubscriptionDashboardUrl(
  stripeSubscriptionId: string,
  testMode = false,
): string {
  return `${stripeDashboardBase("subscriptions", testMode)}/${stripeSubscriptionId}`;
}

export function buildStripePaymentDashboardUrl(
  stripePaymentIntentId: string,
  testMode = false,
): string {
  return `${stripeDashboardBase("payments", testMode)}/${stripePaymentIntentId}`;
}

export function buildStripeInvoiceDashboardUrl(
  stripeInvoiceId: string,
  testMode = false,
): string {
  return `${stripeDashboardBase("invoices", testMode)}/${stripeInvoiceId}`;
}

export function buildStripeDashboardSettingsUrl(
  resource: StripeDashboardSettingsResource,
  testMode = false,
): string {
  const prefix = testMode ? "/test" : "";
  return `https://dashboard.stripe.com${prefix}/${resource}`;
}

export type StripeSecretClass = "live" | "test" | "unknown" | "missing";

/** Prefix only. The value itself never leaves this function. */
export function stripeSecretKeyClass(
  secretKey: string | null | undefined,
): StripeSecretClass {
  const key = secretKey?.trim() ?? "";
  if (!key) return "missing";
  if (key.startsWith("sk_test_") || key.startsWith("rk_test_")) return "test";
  if (key.startsWith("sk_live_") || key.startsWith("rk_live_")) return "live";
  return "unknown";
}

export function isStripeTestModeFromSecretKey(
  secretKey: string | null | undefined,
): boolean {
  return stripeSecretKeyClass(secretKey) === "test";
}

/** Prefer subscription when triaging billing; fall back to customer. */
export function resolvePrimaryStripeDashboardUrl(input: {
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  testMode?: boolean;
}): { href: string; label: string } | null {
  const testMode = input.testMode ?? false;
  const subscriptionId = input.stripeSubscriptionId?.trim();
  if (subscriptionId) {
    return {
      href: buildStripeSubscriptionDashboardUrl(subscriptionId, testMode),
      label: "Subscription in Stripe",
    };
  }
  const customerId = input.stripeCustomerId?.trim();
  if (customerId) {
    return {
      href: buildStripeCustomerDashboardUrl(customerId, testMode),
      label: "Customer in Stripe",
    };
  }
  return null;
}
