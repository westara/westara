import "server-only";

import {
  getStripeMode,
  readStripeAccountMode,
  readStripeModeWebhookSecrets,
  StripeModeConfigError,
  StripeModeNotConfiguredError,
} from "@/lib/billing/stripe-mode";
import { STRIPE_MODE_ENV } from "@/lib/billing/stripe-mode-shared";
import { getDeploymentMode } from "@/lib/deployment/mode";
import {
  policyBtcpayEnabled,
  policyBtcpayGraceDays,
  policyBtcpayPeriodDays,
  policyBtcpayPlanAmountEuros,
  policyBtcpayRenewalLeadDays,
  policySaasTrialDays,
  policyStripeSubscriptionsEnabled,
} from "@/lib/ops/platform-policy";

function flagEnabled(name: string, defaultValue = false): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (!value) return defaultValue;
  return value === "true" || value === "1" || value === "yes";
}

function trimEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value || null;
}

function isStripeModeUnavailable(error: unknown): boolean {
  return (
    error instanceof StripeModeConfigError ||
    error instanceof StripeModeNotConfiguredError
  );
}

export function getStripeSecretKey(): string | null {
  try {
    return getStripeMode().secretKey;
  } catch (error) {
    if (isStripeModeUnavailable(error)) return null;
    throw error;
  }
}

export function isStripeConfigured(): boolean {
  return Boolean(getStripeSecretKey());
}

export function isDonationBillingEnabled(): boolean {
  return (
    getDeploymentMode() === "sovereign" &&
    flagEnabled("DONATION_STRIPE_ENABLED")
  );
}

export function isSubscriptionBillingEnabled(): boolean {
  return policyStripeSubscriptionsEnabled();
}

export function getStripeWebhookSecret(): string | null {
  // Active account mode only. Live still prefers the deployment profile
  // secret so a leftover donation/SaaS var cannot replace the selected one.
  try {
    return readStripeModeWebhookSecrets()[readStripeAccountMode()];
  } catch (error) {
    if (error instanceof StripeModeNotConfiguredError) return null;
    throw error;
  }
}

export type DonationPriceIds = {
  oneTime: string | null;
  recurring: string | null;
};

/**
 * Legacy catalog price ids. Card support charges the amount the supporter
 * chooses and does not read these.
 */
export function getDonationPriceIds(): DonationPriceIds {
  try {
    const prices = getStripeMode().prices;
    return {
      oneTime: prices.donationOneTime,
      recurring: prices.donationRecurring,
    };
  } catch (error) {
    if (error instanceof StripeModeNotConfiguredError) {
      return { oneTime: null, recurring: null };
    }
    if (!(error instanceof StripeModeConfigError)) throw error;
    const names = STRIPE_MODE_ENV[readStripeAccountMode()];
    return {
      oneTime: trimEnv(names.donationOneTime),
      recurring: trimEnv(names.donationRecurring),
    };
  }
}

export function getBtcDonationAddress(): string | null {
  return trimEnv("BTC_DONATION_ADDRESS") ?? trimEnv("BITCOIN_DONATION_ADDRESS");
}

export function getLiquidDonationAddress(): string | null {
  return trimEnv("LIQUID_DONATION_ADDRESS");
}

export function getLightningDonationUri(): string | null {
  return (
    trimEnv("LIGHTNING_DONATION_URI") ?? trimEnv("LIGHTNING_DONATION_ADDRESS")
  );
}

export function isCryptoDonationsConfigured(): boolean {
  return Boolean(
    getBtcDonationAddress() ||
      getLiquidDonationAddress() ||
      getLightningDonationUri(),
  );
}

/** Sovereign instance offers any donation path (crypto and/or Stripe). */
export function isSovereignDonationsAvailable(): boolean {
  return (
    getDeploymentMode() === "sovereign" &&
    (isCryptoDonationsConfigured() || isDonationBillingEnabled())
  );
}

export function getAppBaseUrl(): string {
  const url =
    process.env.NEXTAUTH_URL?.trim() ??
    process.env.AUTH_URL?.trim() ??
    "http://localhost:3003";
  return url.replace(/\/$/, "");
}

export type SaasPriceIds = {
  pro: string | null;
  family: string | null;
};

/** SaaS subscription price IDs for the active Stripe account mode. */
export function getSaasPriceIds(): SaasPriceIds {
  try {
    const prices = getStripeMode().prices;
    return { pro: prices.pro, family: prices.family };
  } catch (error) {
    if (error instanceof StripeModeNotConfiguredError) {
      return { pro: null, family: null };
    }
    if (!(error instanceof StripeModeConfigError)) throw error;
    const names = STRIPE_MODE_ENV[readStripeAccountMode()];
    return {
      pro: trimEnv(names.pricePro),
      family: trimEnv(names.priceFamily),
    };
  }
}

/** Stripe Checkout trial length for new Solo subscriptions (0 = no trial). Family has no trial. Ops/DB overrides env. */
export function getSaasTrialDays(): number {
  return policySaasTrialDays();
}

export function requireStripeSecretKey(): string {
  try {
    return getStripeMode().secretKey;
  } catch (error) {
    if (isStripeModeUnavailable(error)) {
      throw new Error("STRIPE_NOT_CONFIGURED");
    }
    throw error;
  }
}

// ─── BTCPay (Bitcoin / Lightning) ───────────────────────────────────────────

export function getBtcpayBaseUrl(): string | null {
  const raw = trimEnv("BTCPAY_URL") ?? trimEnv("BTCPAY_SERVER_URL");
  if (!raw) return null;
  return raw.replace(/\/$/, "");
}

export function getBtcpayStoreId(): string | null {
  return trimEnv("BTCPAY_STORE_ID");
}

export function getBtcpayApiKey(): string | null {
  return trimEnv("BTCPAY_API_KEY");
}

export function getBtcpayWebhookSecret(): string | null {
  return trimEnv("BTCPAY_WEBHOOK_SECRET");
}

/**
 * Bitcoin rail enable (Ops soft flag + env hard-off).
 * Default **true** when unset — set `BTCPAY_ENABLED=false` (env) to hard-kill,
 * or toggle off in Ops without deleting secrets.
 * Does not block settlement of invoices already paid (webhook activate uses credentials only).
 */
export function isBtcpayEnabled(): boolean {
  return policyBtcpayEnabled();
}

/** Greenfield credentials present (URL + store + API key). */
export function hasBtcpayCredentials(): boolean {
  return Boolean(getBtcpayBaseUrl() && getBtcpayStoreId() && getBtcpayApiKey());
}

/** Both SaaS plan EUR amounts configured (required for invoice create). */
export function hasBtcpayPlanAmounts(): boolean {
  return (
    getBtcpayPlanAmountEuros("saas_pro") != null &&
    getBtcpayPlanAmountEuros("saas_family") != null
  );
}

/**
 * Rail is available for customer checkout, panel flags, and renewal creation.
 * Requires kill switch on, Greenfield credentials, and plan amounts.
 */
export function isBtcpayConfigured(): boolean {
  return isBtcpayEnabled() && hasBtcpayCredentials() && hasBtcpayPlanAmounts();
}

export function requireBtcpayConfig(): {
  baseUrl: string;
  storeId: string;
  apiKey: string;
} {
  const baseUrl = getBtcpayBaseUrl();
  const storeId = getBtcpayStoreId();
  const apiKey = getBtcpayApiKey();
  if (!baseUrl || !storeId || !apiKey) {
    throw new Error("BTCPAY_NOT_CONFIGURED");
  }
  return { baseUrl, storeId, apiKey };
}

/** Monthly EUR amount for SaaS plan invoices (Ops/DB overrides env). */
export function getBtcpayPlanAmountEuros(
  plan: "saas_pro" | "saas_family",
): number | null {
  return policyBtcpayPlanAmountEuros(plan);
}

export function getBtcpayPeriodDays(): number {
  return policyBtcpayPeriodDays();
}

export function getBtcpayRenewalLeadDays(): number {
  return policyBtcpayRenewalLeadDays();
}

export function getBtcpayGraceDays(): number {
  return policyBtcpayGraceDays();
}
