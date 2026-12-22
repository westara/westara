import "server-only";

import {
  isBtcpayConfigured,
  isDonationBillingEnabled,
  isStripeConfigured,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { isSaaS, isSovereign } from "@/lib/deployment/mode";

export class BillingModeError extends Error {
  constructor(code: string) {
    super(code);
    this.name = "BillingModeError";
  }
}

export function assertSovereignDonationsEnabled(): void {
  if (!isSovereign()) {
    throw new BillingModeError("DONATIONS_SOVEREIGN_ONLY");
  }
  if (!isDonationBillingEnabled()) {
    throw new BillingModeError("DONATIONS_DISABLED");
  }
  if (!isStripeConfigured()) {
    throw new BillingModeError("STRIPE_NOT_CONFIGURED");
  }
}

/**
 * SaaS paid plans are available when deployment + subscriptions flag are on.
 * Individual rails (Stripe / BTCPay) check their own secrets at checkout time.
 */
export function assertSaaSSubscriptionsEnabled(): void {
  if (!isSaaS()) {
    throw new BillingModeError("SUBSCRIPTIONS_SAAS_ONLY");
  }
  if (!isSubscriptionBillingEnabled()) {
    throw new BillingModeError("SUBSCRIPTIONS_DISABLED");
  }
}

export function assertStripeConfiguredForCheckout(): void {
  if (!isStripeConfigured()) {
    throw new BillingModeError("STRIPE_NOT_CONFIGURED");
  }
}

export function assertBtcpayConfiguredForCheckout(): void {
  if (!isBtcpayConfigured()) {
    throw new BillingModeError("BTCPAY_NOT_CONFIGURED");
  }
}
