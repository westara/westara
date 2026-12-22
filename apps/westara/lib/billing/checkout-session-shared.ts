import type Stripe from "stripe";

/**
 * Stripe Managed Payments (merchant of record) is enabled by default on newer
 * Stripe accounts and rejects `custom_text` on Checkout Sessions. We carry the
 * B2C legal notice (terms, privacy, § 356 Abs. 5 BGB) in `custom_text`, and we
 * are the merchant of record ourselves — so every Checkout Session opts out
 * explicitly. Typed in stripe-node ≥ 22 (`SessionCreateParams.ManagedPayments`).
 */
export const CHECKOUT_MANAGED_PAYMENTS_DISABLED = {
  enabled: false,
} as const satisfies Stripe.Checkout.SessionCreateParams.ManagedPayments;

/**
 * Stripe Adaptive Pricing converts the EUR price into the visitor's local
 * currency (e.g. USD for a US IP). Customers must always see and pay the
 * catalog price in its own currency (EUR), so every session opts out.
 */
export const CHECKOUT_ADAPTIVE_PRICING_DISABLED = {
  enabled: false,
} as const satisfies Stripe.Checkout.SessionCreateParams.AdaptivePricing;

/**
 * Apply account-independent Checkout defaults. Wrap every
 * Stripe Checkout Session create call with this (enforced by
 * `checkout-session-shared.test.ts`).
 */
export function withCheckoutSessionDefaults(
  params: Stripe.Checkout.SessionCreateParams,
): Stripe.Checkout.SessionCreateParams {
  return {
    ...params,
    managed_payments: { ...CHECKOUT_MANAGED_PAYMENTS_DISABLED },
    adaptive_pricing: { ...CHECKOUT_ADAPTIVE_PRICING_DISABLED },
  };
}
