import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({
  mode: "sandbox" as "live" | "sandbox",
  stamp: "2026-10-31T00:00:00.000Z",
}));

const seen = vi.hoisted(() => ({
  keys: [] as string[],
  modes: [] as string[],
  customers: [] as string[],
  readMode: (): string => "unset",
}));

const hooks = vi.hoisted(() => ({
  flip: () => {},
}));

vi.mock("server-only", () => ({}));

vi.mock("stripe", () => {
  class StripeSignatureVerificationError extends Error {
    override name = "StripeSignatureVerificationError";
  }

  class Stripe {
    static errors = { StripeSignatureVerificationError };
    secretKey: string;
    checkout: {
      sessions: {
        create: (params: { customer?: string }) => Promise<{
          id: string;
          url: string;
        }>;
      };
    };
    billingPortal: {
      sessions: {
        create: (params: { customer?: string }) => Promise<{
          id: string;
          url: string;
        }>;
      };
    };
    customers: { update: (id: string) => Promise<unknown> };

    constructor(secretKey: string) {
      this.secretKey = secretKey;
      seen.keys.push(secretKey);
      const record = (params: { customer?: string }) => {
        seen.modes.push(seen.readMode());
        if (params?.customer) seen.customers.push(params.customer);
        return Promise.resolve({
          id: "sess_pin",
          url: "https://billing.test/sess_pin",
        });
      };
      this.checkout = { sessions: { create: record } };
      this.billingPortal = { sessions: { create: record } };
      this.customers = { update: async () => ({}) };
    }
  }

  return { default: Stripe };
});

vi.mock("@/lib/db", () => {
  const row = {
    email: "vitest-pin@example.com",
    householdIsDemo: false,
    locale: "de",
    planId: "saas_free",
    billingMode: "stripe",
    compedUntil: null,
    compedNote: null,
    signupTrialUsedAt: null,
    stripeCustomerId: "cus_live",
    stripeCustomerIdSandbox: "cus_sand",
    stripeSubscriptionId: null,
    stripeSubscriptionIdSandbox: null,
    subscriptionStatus: null,
    currentPeriodEnd: null,
    paymentMethod: null,
    btcpayInvoiceId: null,
  };
  const db = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            if (settings.mode) {
              return [
                {
                  ...row,
                  flags: { stripeSubscriptionsEnabled: true },
                  billing: { stripeMode: settings.mode },
                  btcWatch: {},
                  connectors: {},
                  updatedAt: new Date(settings.stamp),
                  updatedBy: null,
                },
              ];
            }
            return [row];
          },
        }),
      }),
    }),
    insert: () => ({
      values: async () => undefined,
    }),
  };
  return {
    withOwnerDb: async (fn: (database: typeof db) => Promise<unknown>) =>
      fn(db),
    withServiceDb: async (fn: (database: typeof db) => Promise<unknown>) =>
      fn(db),
    withUserDb: async (
      _userId: string,
      fn: (database: typeof db) => Promise<unknown>,
    ) => fn(db),
  };
});

vi.mock("@/lib/entitlements/household", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/entitlements/household")>();
  return {
    ...actual,
    getPrimaryHouseholdForUser: async () => {
      hooks.flip();
      return { id: "hh_1", role: "owner", name: "Test" };
    },
  };
});

import { createDonationCheckoutSession } from "@/lib/billing/donations";
import { resetStripeClientForTests } from "@/lib/billing/stripe-client";
import {
  readStripeAccountMode,
  resetStripeModeResolutionLogsForTests,
  resolveStripeAccountMode,
} from "@/lib/billing/stripe-mode";
import { createCustomerPortalSession } from "@/lib/billing/subscriptions";
import { resetDeploymentModeCacheForTests } from "@/lib/deployment/mode";
import { clearPlatformRuntimeSettingsCacheForTests } from "@/lib/ops/platform-runtime-settings";

const ENV_KEYS = [
  "DEPLOYMENT_MODE",
  "STRIPE_ACCOUNT_MODE",
  "STRIPE_SECRET_KEY",
  "STRIPE_TEST_SECRET_KEY",
  "STRIPE_SUBSCRIPTIONS_ENABLED",
  "DONATION_STRIPE_ENABLED",
  "STRIPE_TEST_DONATION_PRICE_ONETIME",
  "STRIPE_DONATION_PRICE_ONETIME",
] as const;

const savedEnv: Record<string, string | undefined> = {};

hooks.flip = () => {
  settings.mode = "live";
  settings.stamp = "2026-10-31T00:01:00.000Z";
  clearPlatformRuntimeSettingsCacheForTests();
};
seen.readMode = () => readStripeAccountMode();

describe("stripe mode stays pinned when the settings row flips", () => {
  beforeEach(() => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    settings.mode = "sandbox";
    settings.stamp = "2026-10-31T00:00:00.000Z";
    seen.keys.length = 0;
    seen.modes.length = 0;
    seen.customers.length = 0;
    delete process.env.STRIPE_ACCOUNT_MODE;
    process.env.STRIPE_SECRET_KEY = "sk_live_pin";
    process.env.STRIPE_TEST_SECRET_KEY = "sk_test_pin";
    clearPlatformRuntimeSettingsCacheForTests();
    resetStripeClientForTests();
    resetStripeModeResolutionLogsForTests();
    resetDeploymentModeCacheForTests();
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = savedEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    clearPlatformRuntimeSettingsCacheForTests();
    resetStripeClientForTests();
    resetDeploymentModeCacheForTests();
  });

  it("keeps the portal on the pinned mode", async () => {
    process.env.DEPLOYMENT_MODE = "saas";
    process.env.STRIPE_SUBSCRIPTIONS_ENABLED = "true";
    resetDeploymentModeCacheForTests();

    const result = await createCustomerPortalSession("user_1");

    expect(result.url).toBe("https://billing.test/sess_pin");
    expect(seen.keys).toEqual(["sk_test_pin"]);
    expect(seen.modes).toEqual(["sandbox"]);
    expect(seen.customers).toEqual(["cus_sand"]);
    await expect(resolveStripeAccountMode()).resolves.toBe("live");
  });

  it("keeps the donation checkout on the pinned mode", async () => {
    process.env.DEPLOYMENT_MODE = "sovereign";
    process.env.DONATION_STRIPE_ENABLED = "true";
    process.env.STRIPE_TEST_DONATION_PRICE_ONETIME = "price_once";
    resetDeploymentModeCacheForTests();

    const result = await createDonationCheckoutSession(
      "user_1",
      "one_time",
      2_500,
    );

    expect(result.url).toBe("https://billing.test/sess_pin");
    expect(seen.keys).toEqual(["sk_test_pin"]);
    expect(seen.modes).toEqual(["sandbox"]);
    expect(seen.customers).toEqual(["cus_sand"]);
    await expect(resolveStripeAccountMode()).resolves.toBe("live");
  });
});
