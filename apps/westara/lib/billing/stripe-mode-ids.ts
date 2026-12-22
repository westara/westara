import type { StripeAccountMode } from "@/lib/billing/stripe-mode-shared";
import { isFixtureTenantEmail } from "@/lib/ops/fixture-tenant-shared";

/**
 * Live Stripe ids stay on `stripe_customer_id` / `stripe_subscription_id`.
 * Sandbox ids are separate nullable columns and are never copied across.
 */
export type StripeModeIdField =
  | "stripeCustomerId"
  | "stripeCustomerIdSandbox"
  | "stripeSubscriptionId"
  | "stripeSubscriptionIdSandbox";

export function stripeCustomerIdField(
  mode: StripeAccountMode,
): "stripeCustomerId" | "stripeCustomerIdSandbox" {
  return mode === "sandbox" ? "stripeCustomerIdSandbox" : "stripeCustomerId";
}

export function stripeSubscriptionIdField(
  mode: StripeAccountMode,
): "stripeSubscriptionId" | "stripeSubscriptionIdSandbox" {
  return mode === "sandbox"
    ? "stripeSubscriptionIdSandbox"
    : "stripeSubscriptionId";
}

export function stripeIdForMode(
  row: Partial<Record<StripeModeIdField, string | null>>,
  mode: StripeAccountMode,
  kind: "customer" | "subscription",
): string | null {
  const value =
    kind === "customer"
      ? row[stripeCustomerIdField(mode)]
      : row[stripeSubscriptionIdField(mode)];
  const trimmed = value?.trim();
  return trimmed || null;
}

/** Comma-separated owner emails allowed to open a sandbox Checkout. Fail closed. */
export const STRIPE_SANDBOX_CHECKOUT_EMAILS_ENV =
  "STRIPE_SANDBOX_CHECKOUT_EMAILS";

/**
 * Sandbox Checkout and sandbox entitlements are only for fixture captains
 * (`e2e-` / `vitest-` / `rls-` / `debug-` / `ui-` @example.com, plus the shared
 * Playwright captain) or an explicit email allowlist. Everyone else is denied.
 */
export function isSandboxCheckoutEmailAllowed(
  email: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (isFixtureTenantEmail(email, { includeSharedE2eCaptain: true })) {
    return true;
  }
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return false;
  const allow = env[STRIPE_SANDBOX_CHECKOUT_EMAILS_ENV]
    ?.split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(allow?.includes(normalized));
}
