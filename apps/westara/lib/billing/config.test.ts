import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  getDonationPriceIds,
  getSaasTrialDays,
  getStripeWebhookSecret,
  hasBtcpayCredentials,
  hasBtcpayPlanAmounts,
  isBtcpayConfigured,
  isBtcpayEnabled,
  isCryptoDonationsConfigured,
  isDonationBillingEnabled,
  isSovereignDonationsAvailable,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { resetDeploymentModeCacheForTests } from "@/lib/deployment/mode";
import {
  clearPlatformRuntimeSettingsCacheForTests,
  seedPlatformRuntimeSettingsCacheForTests,
} from "@/lib/ops/platform-runtime-settings";
import { emptyPlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings-shared";

const ENV_KEYS = [
  "DEPLOYMENT_MODE",
  "DONATION_STRIPE_ENABLED",
  "STRIPE_SUBSCRIPTIONS_ENABLED",
  "STRIPE_DONATION_PRICE_ONETIME",
  "STRIPE_DONATION_PRICE_RECURRING",
  "STRIPE_SAAS_TRIAL_DAYS",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_DONATION_WEBHOOK_SECRET",
  "LIGHTNING_DONATION_URI",
  "BTC_DONATION_ADDRESS",
  "LIQUID_DONATION_ADDRESS",
  "BTCPAY_URL",
  "BTCPAY_STORE_ID",
  "BTCPAY_API_KEY",
  "BTCPAY_ENABLED",
  "BTCPAY_AMOUNT_SAAS_PRO_EUR",
  "BTCPAY_AMOUNT_SAAS_FAMILY_EUR",
] as const;

function setBtcpayFullEnv(): void {
  process.env.BTCPAY_URL = "https://pay.example.com";
  process.env.BTCPAY_STORE_ID = "store_1";
  process.env.BTCPAY_API_KEY = "key_1";
  process.env.BTCPAY_AMOUNT_SAAS_PRO_EUR = "12.99";
  process.env.BTCPAY_AMOUNT_SAAS_FAMILY_EUR = "17.99";
  delete process.env.BTCPAY_ENABLED;
}

function saveEnv(): Record<string, string | undefined> {
  const saved: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
  }
  return saved;
}

function restoreEnv(saved: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    const value = saved[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  resetDeploymentModeCacheForTests();
}

describe("billing config", () => {
  beforeEach(() => {
    const settings = emptyPlatformRuntimeSettings();
    // These cases read the live key set. The row must name live.
    settings.billing.stripeMode = "live";
    seedPlatformRuntimeSettingsCacheForTests(settings);
  });

  afterEach(() => {
    clearPlatformRuntimeSettingsCacheForTests();
    resetDeploymentModeCacheForTests();
  });

  it("enables donations only in sovereign mode with flag", () => {
    const saved = saveEnv();
    process.env.DEPLOYMENT_MODE = "sovereign";
    process.env.DONATION_STRIPE_ENABLED = "true";
    resetDeploymentModeCacheForTests();
    expect(isDonationBillingEnabled()).toBe(true);

    process.env.DEPLOYMENT_MODE = "saas";
    resetDeploymentModeCacheForTests();
    expect(isDonationBillingEnabled()).toBe(false);
    restoreEnv(saved);
  });

  it("enables subscriptions only in saas mode with flag", () => {
    const saved = saveEnv();
    process.env.DEPLOYMENT_MODE = "saas";
    process.env.STRIPE_SUBSCRIPTIONS_ENABLED = "true";
    resetDeploymentModeCacheForTests();
    expect(isSubscriptionBillingEnabled()).toBe(true);

    process.env.DEPLOYMENT_MODE = "sovereign";
    resetDeploymentModeCacheForTests();
    expect(isSubscriptionBillingEnabled()).toBe(false);
    restoreEnv(saved);
  });

  it("detects crypto donation addresses", () => {
    const saved = saveEnv();
    process.env.LIGHTNING_DONATION_URI = "captain@example.com";
    expect(isCryptoDonationsConfigured()).toBe(true);
    delete process.env.LIGHTNING_DONATION_URI;
    expect(isCryptoDonationsConfigured()).toBe(false);
    restoreEnv(saved);
  });

  it("enables sovereign donations when crypto or stripe is configured", () => {
    const saved = saveEnv();
    process.env.DEPLOYMENT_MODE = "sovereign";
    process.env.BTC_DONATION_ADDRESS = "bc1qtest";
    resetDeploymentModeCacheForTests();
    expect(isSovereignDonationsAvailable()).toBe(true);
    delete process.env.BTC_DONATION_ADDRESS;
    process.env.DONATION_STRIPE_ENABLED = "true";
    resetDeploymentModeCacheForTests();
    expect(isSovereignDonationsAvailable()).toBe(true);
    restoreEnv(saved);
  });

  it("defaults SaaS trial to 34 days with env override", () => {
    const saved = saveEnv();
    delete process.env.STRIPE_SAAS_TRIAL_DAYS;
    expect(getSaasTrialDays()).toBe(34);

    process.env.STRIPE_SAAS_TRIAL_DAYS = "14";
    expect(getSaasTrialDays()).toBe(14);

    process.env.STRIPE_SAAS_TRIAL_DAYS = "0";
    expect(getSaasTrialDays()).toBe(0);

    process.env.STRIPE_SAAS_TRIAL_DAYS = "invalid";
    expect(getSaasTrialDays()).toBe(34);
    restoreEnv(saved);
  });

  it("reads donation price ids from env", () => {
    const saved = saveEnv();
    process.env.STRIPE_DONATION_PRICE_ONETIME = "price_once";
    process.env.STRIPE_DONATION_PRICE_RECURRING = "price_monthly";
    expect(getDonationPriceIds()).toEqual({
      oneTime: "price_once",
      recurring: "price_monthly",
    });
    restoreEnv(saved);
  });

  it("prefers mode-matching webhook secret when both are set", () => {
    const saved = saveEnv();
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_saas";
    process.env.STRIPE_DONATION_WEBHOOK_SECRET = "whsec_donation";

    process.env.DEPLOYMENT_MODE = "saas";
    resetDeploymentModeCacheForTests();
    expect(getStripeWebhookSecret()).toBe("whsec_saas");

    process.env.DEPLOYMENT_MODE = "sovereign";
    resetDeploymentModeCacheForTests();
    expect(getStripeWebhookSecret()).toBe("whsec_donation");
    restoreEnv(saved);
  });

  it("defaults BTCPAY_ENABLED to true and kill-switches the rail", () => {
    const saved = saveEnv();
    setBtcpayFullEnv();

    expect(isBtcpayEnabled()).toBe(true);
    expect(hasBtcpayCredentials()).toBe(true);
    expect(hasBtcpayPlanAmounts()).toBe(true);
    expect(isBtcpayConfigured()).toBe(true);

    process.env.BTCPAY_ENABLED = "false";
    expect(isBtcpayEnabled()).toBe(false);
    expect(hasBtcpayCredentials()).toBe(true);
    expect(isBtcpayConfigured()).toBe(false);

    process.env.BTCPAY_ENABLED = "0";
    expect(isBtcpayEnabled()).toBe(false);
    process.env.BTCPAY_ENABLED = "yes";
    expect(isBtcpayEnabled()).toBe(true);
    restoreEnv(saved);
  });

  it("requires all BTCPay credentials for hasBtcpayCredentials", () => {
    const saved = saveEnv();
    delete process.env.BTCPAY_URL;
    delete process.env.BTCPAY_STORE_ID;
    delete process.env.BTCPAY_API_KEY;
    delete process.env.BTCPAY_ENABLED;
    delete process.env.BTCPAY_AMOUNT_SAAS_PRO_EUR;
    delete process.env.BTCPAY_AMOUNT_SAAS_FAMILY_EUR;
    expect(hasBtcpayCredentials()).toBe(false);
    expect(isBtcpayConfigured()).toBe(false);

    process.env.BTCPAY_URL = "https://pay.example.com";
    process.env.BTCPAY_STORE_ID = "store_1";
    expect(hasBtcpayCredentials()).toBe(false);

    process.env.BTCPAY_API_KEY = "key_1";
    expect(hasBtcpayCredentials()).toBe(true);
    // Amounts still missing → not fully configured for checkout.
    expect(hasBtcpayPlanAmounts()).toBe(false);
    expect(isBtcpayConfigured()).toBe(false);

    process.env.BTCPAY_AMOUNT_SAAS_PRO_EUR = "12.99";
    process.env.BTCPAY_AMOUNT_SAAS_FAMILY_EUR = "17.99";
    expect(hasBtcpayPlanAmounts()).toBe(true);
    expect(isBtcpayConfigured()).toBe(true);
    restoreEnv(saved);
  });

  it("requires both plan amounts for hasBtcpayPlanAmounts", () => {
    const saved = saveEnv();
    setBtcpayFullEnv();
    expect(hasBtcpayPlanAmounts()).toBe(true);

    delete process.env.BTCPAY_AMOUNT_SAAS_FAMILY_EUR;
    expect(hasBtcpayPlanAmounts()).toBe(false);
    expect(isBtcpayConfigured()).toBe(false);

    process.env.BTCPAY_AMOUNT_SAAS_FAMILY_EUR = "0";
    expect(hasBtcpayPlanAmounts()).toBe(false);
    restoreEnv(saved);
  });
});
