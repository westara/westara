import { describe, expect, it } from "vitest";

import {
  normalizeStripeAccountMode,
  resolveStripeModeConfig,
  STRIPE_LIVE_SAAS_PRICE_ALLOWLIST,
  StripeModeConfigError,
  StripeModeNotConfiguredError,
  StripeWebhookVerifyError,
  selectStripeWebhookEvent,
  stripeLivePriceAllowlistForMode,
} from "@/lib/billing/stripe-mode-shared";
import {
  mergeSaasPriceIdMap,
  planIdFromStripePriceId,
} from "@/lib/billing/subscription-sync-shared";

const liveEnv = {
  STRIPE_SECRET_KEY: "sk_live_example",
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_live_example",
  STRIPE_WEBHOOK_SECRET: "whsec_live",
  STRIPE_PRICE_SAAS_PRO: "price_live_pro",
  STRIPE_PRICE_SAAS_FAMILY: "price_live_family",
  STRIPE_DONATION_PRICE_ONETIME: "price_live_once",
  STRIPE_TEST_SECRET_KEY: "sk_test_example",
  NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY: "pk_test_example",
  STRIPE_TEST_WEBHOOK_SECRET: "whsec_sandbox",
  STRIPE_TEST_PRICE_SAAS_PRO: "price_test_pro",
  STRIPE_TEST_PRICE_SAAS_FAMILY: "price_test_family",
  STRIPE_TEST_DONATION_PRICE_ONETIME: "price_test_once",
} as unknown as NodeJS.ProcessEnv;

describe("normalizeStripeAccountMode", () => {
  it("returns null for absent and unknown values", () => {
    expect(normalizeStripeAccountMode(null)).toBeNull();
    expect(normalizeStripeAccountMode(undefined)).toBeNull();
    expect(normalizeStripeAccountMode("")).toBeNull();
    expect(normalizeStripeAccountMode("LIVE")).toBeNull();
    expect(normalizeStripeAccountMode("test")).toBeNull();
    expect(normalizeStripeAccountMode(1)).toBeNull();
  });

  it("keeps an explicit live or sandbox", () => {
    expect(normalizeStripeAccountMode("live")).toBe("live");
    expect(normalizeStripeAccountMode("sandbox")).toBe("sandbox");
  });

  it("names the not-configured failure", () => {
    const error = new StripeModeNotConfiguredError();
    expect(error.code).toBe("STRIPE_MODE_NOT_CONFIGURED");
    expect(error.message).toBe("STRIPE_MODE_NOT_CONFIGURED");
  });
});

describe("resolveStripeModeConfig", () => {
  it("reads live keys and prices and ignores sandbox vars", () => {
    const config = resolveStripeModeConfig({
      mode: "live",
      env: liveEnv,
      deployment: "saas",
    });
    expect(config.mode).toBe("live");
    expect(config.secretKey).toBe("sk_live_example");
    expect(config.publishableKey).toBe("pk_live_example");
    expect(config.webhookSecret).toBe("whsec_live");
    expect(config.prices.pro).toBe("price_live_pro");
    expect(config.prices.family).toBe("price_live_family");
    expect(config.prices.donationOneTime).toBe("price_live_once");
  });

  it("reads sandbox keys and prices and ignores live vars", () => {
    const config = resolveStripeModeConfig({
      mode: "sandbox",
      env: liveEnv,
      deployment: "saas",
    });
    expect(config.secretKey).toBe("sk_test_example");
    expect(config.publishableKey).toBe("pk_test_example");
    expect(config.webhookSecret).toBe("whsec_sandbox");
    expect(config.prices.pro).toBe("price_test_pro");
    expect(config.prices.family).toBe("price_test_family");
    expect(config.prices.donationOneTime).toBe("price_test_once");
    expect(config.prices.pro).not.toBe("price_live_pro");
  });

  it("fails closed when the selected mode's secret is missing", () => {
    expect(() =>
      resolveStripeModeConfig({
        mode: "sandbox",
        env: {
          STRIPE_SECRET_KEY: "sk_live_example",
        } as unknown as NodeJS.ProcessEnv,
        deployment: "saas",
      }),
    ).toThrow(StripeModeConfigError);
    try {
      resolveStripeModeConfig({
        mode: "sandbox",
        env: {
          STRIPE_SECRET_KEY: "sk_live_example",
        } as unknown as NodeJS.ProcessEnv,
        deployment: "saas",
      });
    } catch (error) {
      expect(error).toBeInstanceOf(StripeModeConfigError);
      expect((error as StripeModeConfigError).missing).toEqual([
        "STRIPE_TEST_SECRET_KEY",
      ]);
      expect((error as Error).message).not.toContain("sk_live");
    }
  });

  it("prefers the sovereign donation webhook only for live", () => {
    const config = resolveStripeModeConfig({
      mode: "live",
      env: {
        STRIPE_SECRET_KEY: "sk_live_example",
        STRIPE_DONATION_WEBHOOK_SECRET: "whsec_donation",
        STRIPE_WEBHOOK_SECRET: "whsec_saas",
      } as unknown as NodeJS.ProcessEnv,
      deployment: "sovereign",
    });
    expect(config.webhookSecret).toBe("whsec_donation");
  });
});

describe("live price allowlist", () => {
  const envPrices = { pro: "price_env_pro", family: "price_env_family" };

  it("maps each live id to its plan in live mode only", () => {
    const live = mergeSaasPriceIdMap(
      envPrices,
      stripeLivePriceAllowlistForMode("live"),
    );
    const sandbox = mergeSaasPriceIdMap(
      envPrices,
      stripeLivePriceAllowlistForMode("sandbox"),
    );
    expect(stripeLivePriceAllowlistForMode("sandbox")).toEqual([]);
    for (const row of STRIPE_LIVE_SAAS_PRICE_ALLOWLIST) {
      expect(planIdFromStripePriceId(row.priceId, live)).toBe(row.planId);
      expect(planIdFromStripePriceId(row.priceId, sandbox)).toBeNull();
    }
    expect(planIdFromStripePriceId("price_env_pro", live)).toBe("saas_pro");
    expect(planIdFromStripePriceId("price_env_family", live)).toBe(
      "saas_family",
    );
  });

  it("accepts a live id in sandbox when that mode's env price is the id", () => {
    const livePro = STRIPE_LIVE_SAAS_PRICE_ALLOWLIST[0]?.priceId ?? "";
    expect(livePro.startsWith("price_")).toBe(true);
    const sandbox = mergeSaasPriceIdMap(
      { pro: livePro, family: null },
      stripeLivePriceAllowlistForMode("sandbox"),
    );
    expect(planIdFromStripePriceId(livePro, sandbox)).toBe("saas_pro");
  });
});

describe("selectStripeWebhookEvent", () => {
  const secrets = { live: "whsec_live", sandbox: "whsec_sandbox" };

  function construct(secret: string) {
    if (secret === "whsec_live") return { id: "evt_live", livemode: true };
    if (secret === "whsec_sandbox") return { id: "evt_test", livemode: false };
    throw Object.assign(new Error("bad sig"), { signature: true });
  }

  const isSignatureError = (error: unknown) =>
    error instanceof Error && "signature" in error;

  it("rejects the active secret when livemode does not match that mode", () => {
    expect(() =>
      selectStripeWebhookEvent({
        activeMode: "live",
        secrets,
        construct: () => ({ id: "evt_test_signed", livemode: false }),
        isSignatureError,
      }),
    ).toThrowError(new StripeWebhookVerifyError("STRIPE_LIVEMODE_MISMATCH"));
  });

  it("accepts the active mode secret", () => {
    const verified = selectStripeWebhookEvent({
      activeMode: "live",
      secrets,
      construct,
      isSignatureError,
    });
    expect(verified.mode).toBe("live");
    expect(verified.event.id).toBe("evt_live");
  });

  it("accepts the other secret when livemode matches that mode", () => {
    const verified = selectStripeWebhookEvent({
      activeMode: "live",
      secrets: { live: "whsec_wrong", sandbox: "whsec_sandbox" },
      construct: (secret) => {
        if (secret === "whsec_wrong") {
          throw Object.assign(new Error("bad sig"), { signature: true });
        }
        return construct(secret);
      },
      isSignatureError,
    });
    expect(verified.mode).toBe("sandbox");
    expect(verified.event.livemode).toBe(false);
  });

  it("rejects the other secret when livemode does not match", () => {
    const args = {
      activeMode: "sandbox" as const,
      secrets: { live: "whsec_live", sandbox: "whsec_sandbox" },
      construct: (secret: string) => {
        if (secret === "whsec_sandbox") {
          throw Object.assign(new Error("bad sig"), { signature: true });
        }
        return { id: "evt_odd", livemode: false };
      },
      isSignatureError,
    };
    expect(() => selectStripeWebhookEvent(args)).toThrow(
      StripeWebhookVerifyError,
    );
    try {
      selectStripeWebhookEvent(args);
    } catch (error) {
      expect((error as StripeWebhookVerifyError).code).toBe(
        "STRIPE_LIVEMODE_MISMATCH",
      );
    }
  });

  it("fails closed when neither secret is set", () => {
    expect(() =>
      selectStripeWebhookEvent({
        activeMode: "live",
        secrets: { live: null, sandbox: null },
        construct,
        isSignatureError,
      }),
    ).toThrowError(
      new StripeWebhookVerifyError("WEBHOOK_SECRET_NOT_CONFIGURED"),
    );
  });
});
