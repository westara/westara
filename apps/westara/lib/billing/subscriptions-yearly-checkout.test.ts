import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sessionsCreate = vi.hoisted(() => vi.fn());
const sessionsRetrieve = vi.hoisted(() => vi.fn());
const subscriptionsList = vi.hoisted(() =>
  vi.fn(async () => ({ data: [] as unknown[] })),
);
const configuredTrialDays = vi.hoisted(() => ({ value: 0 }));
const markHouseholdTrialUsed = vi.hoisted(() => vi.fn(async () => true));
const subscriptionsRetrieve = vi.hoisted(() => vi.fn());
const subscriptionsUpdate = vi.hoisted(() => vi.fn());
const customersRetrieve = vi.hoisted(() => vi.fn());
const customersUpdate = vi.hoisted(() => vi.fn(async () => ({})));
const portalSessionsCreate = vi.hoisted(() => vi.fn());
const hasActivePaid = vi.hoisted(() => ({ value: false }));
const syncFromSubscription = vi.hoisted(() =>
  vi.fn(async (_sub: unknown) => ({ applied: true })),
);
const liveOffers = vi.hoisted(() => ({
  value: [] as Array<{
    planId: "saas_pro" | "saas_family";
    status: string;
    stripePriceIdYearly: string | null;
  }>,
}));
const pricesRetrieve = vi.hoisted(() => vi.fn());
const canonAfter = vi.hoisted(() => ({
  outsideRequestScope: false,
  tasks: [] as Array<() => unknown>,
}));

vi.mock("server-only", () => ({}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: (task: () => unknown) => {
      if (canonAfter.outsideRequestScope) {
        throw new Error(
          "`after` was called outside a request scope. Read more: https://nextjs.org/docs/messages/next-dynamic-api-wrong-context",
        );
      }
      canonAfter.tasks.push(task);
    },
  };
});

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    checkout: {
      sessions: { create: sessionsCreate, retrieve: sessionsRetrieve },
    },
    subscriptions: {
      list: subscriptionsList,
      retrieve: subscriptionsRetrieve,
      update: subscriptionsUpdate,
    },
    customers: { retrieve: customersRetrieve, update: customersUpdate },
    billingPortal: { sessions: { create: portalSessionsCreate } },
    prices: { retrieve: pricesRetrieve },
  }),
  stripeIdMode: () => "live" as const,
}));

vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: async () => "live" as const,
  withConsistentStripeAccountMode: async (
    fn: (mode: "live") => Promise<unknown>,
  ) => fn("live"),
}));

vi.mock("@/lib/billing/mode", () => ({
  assertSaaSSubscriptionsEnabled: vi.fn(),
  assertStripeConfiguredForCheckout: vi.fn(),
}));

vi.mock("@/lib/billing/config", () => ({
  getAppBaseUrl: () => "https://app.example.test",
  getSaasPriceIds: () => ({ pro: "price_pro_month", family: "price_fam" }),
  getSaasTrialDays: () => configuredTrialDays.value,
}));

vi.mock("@/lib/billing/checkout-trial", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/billing/checkout-trial")
  >("@/lib/billing/checkout-trial");
  return { ...actual, markHouseholdTrialUsed };
});

vi.mock("@/lib/billing/gtm-surface", () => ({
  resolveCheckoutPriceFromOfferSlug: vi.fn(async () => null),
  resolveCheckoutPromotion: vi.fn(async () => ({
    stripeCouponId: null,
    promoCode: null,
    campaignSlug: null,
  })),
  getLiveOffersAndCampaigns: vi.fn(async () => ({
    offers: liveOffers.value,
    campaigns: [],
  })),
}));

vi.mock("@/lib/billing/load-saas-billing-row", () => ({
  householdHasActivePaidSubscription: () => hasActivePaid.value,
  hasStripeActiveSubscription: (billing: {
    stripeSubscriptionId: string | null;
    subscriptionStatus: string | null;
  }) =>
    Boolean(
      billing.stripeSubscriptionId && billing.subscriptionStatus === "active",
    ),
  loadSaasBillingRow: vi.fn(async () => ({
    planId: "saas_free",
    billingMode: "stripe",
    paymentMethod: null,
    subscriptionStatus: null,
    stripeSubscriptionId: null,
    stripeCustomerId: null,
    compedUntil: null,
    compedNote: null,
    signupTrialUsedAt: null,
  })),
}));

vi.mock("@/lib/billing/btcpay-status", () => ({
  buildPaymentRailFlags: vi.fn(() => ({
    subscriptionsEnabled: true,
    stripeConfigured: true,
    btcpayConfigured: false,
  })),
  findLatestOpenBtcpayInvoiceId: vi.fn(async () => null),
  paymentMethodFromBilling: vi.fn(() => null),
}));
vi.mock("@/lib/billing/billing-analytics", () => ({
  logBillingAnalytics: vi.fn(),
}));
vi.mock("@/lib/billing/signup-trial", () => ({
  expireSignupTrialIfNeeded: vi.fn(),
}));
vi.mock("@/lib/billing/subscription-sync", () => ({
  syncFromSubscription,
}));
const ensureCustomer = vi.hoisted(() => vi.fn(async () => "cus_new"));
vi.mock("@/lib/billing/stripe-customer", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/billing/stripe-customer")
  >("@/lib/billing/stripe-customer");
  return { ...actual, ensureStripeCustomerForHousehold: ensureCustomer };
});
vi.mock("@/lib/billing/withdrawal-consent-audit", () => ({
  recordWithdrawalConsentAudit: vi.fn(),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: vi.fn(async () => "de"),
}));
vi.mock("@/lib/captain/auth/signup-attribution", () => ({
  loadSignupAttribution: vi.fn(async () => null),
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: vi.fn(async () => [{ email: "captain@example.test" }]),
}));
vi.mock("@/lib/billing/refuse-demo-billing", () => ({
  refuseDemoSubscription: vi.fn(async () => undefined),
}));
vi.mock("@/lib/deployment/auth-chrome-hrefs", () => ({
  getProductLegalHrefs: () => ({
    termsHref: "https://westara.test/terms",
    privacyHref: "https://westara.test/privacy",
    imprintHref: "https://westara.test/imprint",
  }),
}));
vi.mock("@/lib/entitlements/household", () => ({
  getPrimaryHouseholdForUser: vi.fn(async () => ({
    id: "hh_1",
    role: "owner",
    name: "Test",
  })),
  getHouseholdForDataScope: vi.fn(),
}));
vi.mock("@/lib/household/members", () => ({
  countHouseholdMembers: vi.fn(async () => 1),
}));
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: vi.fn(async () => "de"),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: vi.fn(async () => ({})),
}));

import { loadSaasBillingRow } from "@/lib/billing/load-saas-billing-row";
import { resetStripePriceAmountCacheForTests } from "@/lib/billing/plan-canon-amount-check";
import {
  createSubscriptionCheckoutSession,
  getSaasBillingPanel,
} from "@/lib/billing/subscriptions";

beforeEach(() => {
  canonAfter.outsideRequestScope = false;
  canonAfter.tasks.length = 0;
  pricesRetrieve.mockReset();
  resetStripePriceAmountCacheForTests();
});

describe("createSubscriptionCheckoutSession (Stripe Checkout)", () => {
  beforeEach(() => {
    configuredTrialDays.value = 0;
    sessionsCreate.mockReset();
    sessionsRetrieve.mockReset();
    sessionsCreate.mockResolvedValue({
      id: "cs_test_1",
      url: "https://checkout.stripe.test/cs_test_1",
    });
    sessionsRetrieve.mockResolvedValue({ payment_method_collection: "always" });
  });

  it("charges the live yearly price when interval is year", async () => {
    liveOffers.value = [
      {
        planId: "saas_pro",
        status: "live",
        stripePriceIdYearly: "price_pro_year",
      },
    ];

    const result = await createSubscriptionCheckoutSession(
      "user_1",
      "saas_pro",
      {
        withdrawalConsent: {
          requestEarlyPerformance: true,
          acknowledgeLossOfWithdrawal: true,
        },
        preferInterval: "year",
      },
    );

    expect(result).toMatchObject({ mode: "checkout" });
    const params = sessionsCreate.mock.calls[0]?.[0] as
      | Stripe.Checkout.SessionCreateParams
      | undefined;
    expect(params?.line_items).toEqual([
      { price: "price_pro_year", quantity: 1 },
    ]);
    expect(JSON.stringify(params?.line_items)).not.toContain("price_pro_month");
  });

  it("refuses yearly checkout when no yearly price is configured", async () => {
    liveOffers.value = [
      {
        planId: "saas_pro",
        status: "live",
        stripePriceIdYearly: "price_pro_month",
      },
    ];

    await expect(
      createSubscriptionCheckoutSession("user_1", "saas_pro", {
        withdrawalConsent: {
          requestEarlyPerformance: true,
          acknowledgeLossOfWithdrawal: true,
        },
        preferInterval: "year",
      }),
    ).rejects.toThrow("YEARLY_PRICE_NOT_CONFIGURED");
    expect(sessionsCreate).not.toHaveBeenCalled();
  });
});

describe("in-app upgrade from a running Stripe Solo trial", () => {
  const consent = {
    requestEarlyPerformance: true,
    acknowledgeLossOfWithdrawal: true,
  } as const;

  function trialingSolo(
    overrides: Record<string, unknown> = {},
  ): Stripe.Subscription {
    return {
      id: "sub_trial",
      status: "trialing",
      customer: "cus_trial",
      default_payment_method: null,
      default_source: null,
      trial_start: 1_790_000_000,
      trial_end: 1_792_937_600,
      items: {
        data: [
          {
            id: "si_1",
            price: { id: "price_pro_month", recurring: { interval: "month" } },
          },
        ],
      },
      ...overrides,
    } as unknown as Stripe.Subscription;
  }

  beforeEach(() => {
    hasActivePaid.value = true;
    vi.mocked(loadSaasBillingRow).mockResolvedValue({
      planId: "saas_pro",
      billingMode: "subscription",
      paymentMethod: "stripe",
      subscriptionStatus: "trialing",
      stripeSubscriptionId: "sub_trial",
      stripeCustomerId: "cus_trial",
      compedUntil: null,
      compedNote: null,
      signupTrialUsedAt: new Date("2026-09-01T00:00:00.000Z"),
      currentPeriodEnd: null,
      btcpayInvoiceId: null,
    } as Awaited<ReturnType<typeof loadSaasBillingRow>>);
    liveOffers.value = [];
    subscriptionsRetrieve.mockReset();
    subscriptionsUpdate.mockReset();
    customersRetrieve.mockReset();
    portalSessionsCreate.mockReset();
    syncFromSubscription.mockClear();
    sessionsCreate.mockClear();
  });

  afterEach(() => {
    hasActivePaid.value = false;
  });

  it("updates a monthly subscription to the live yearly price when interval is year", async () => {
    liveOffers.value = [
      {
        planId: "saas_family",
        status: "live",
        stripePriceIdYearly: "price_fam_year",
      },
    ];
    subscriptionsRetrieve.mockResolvedValue(
      trialingSolo({
        status: "active",
        default_payment_method: "pm_card",
        items: {
          data: [
            {
              id: "si_1",
              price: {
                id: "price_pro_month",
                recurring: { interval: "month" },
              },
            },
          ],
        },
      }),
    );
    subscriptionsUpdate.mockResolvedValue(
      trialingSolo({
        status: "active",
        default_payment_method: "pm_card",
        items: {
          data: [
            {
              id: "si_1",
              price: { id: "price_fam_year", recurring: { interval: "year" } },
            },
          ],
        },
      }),
    );

    const result = await createSubscriptionCheckoutSession(
      "user_1",
      "saas_family",
      {
        withdrawalConsent: consent,
        preferInterval: "year",
      },
    );

    expect(result).toMatchObject({ mode: "upgraded", planId: "saas_family" });
    expect(subscriptionsUpdate.mock.calls[0]?.[1]).toMatchObject({
      items: [{ id: "si_1", price: "price_fam_year" }],
    });
    expect(subscriptionsUpdate.mock.calls[0]?.[1]).not.toMatchObject({
      items: [{ price: "price_fam" }],
    });
    expect(sessionsCreate).not.toHaveBeenCalled();
  });
});

describe("getSaasBillingPanel plan amounts", () => {
  beforeEach(() => {
    hasActivePaid.value = false;
    liveOffers.value = [];
    vi.mocked(loadSaasBillingRow).mockResolvedValue({
      planId: "saas_free",
      billingMode: "stripe",
      paymentMethod: null,
      subscriptionStatus: null,
      stripeSubscriptionId: null,
      stripeCustomerId: null,
      compedUntil: null,
      compedNote: null,
      signupTrialUsedAt: null,
    } as Awaited<ReturnType<typeof loadSaasBillingRow>>);
  });

  afterEach(() => {
    liveOffers.value = [];
  });

  it.each(["month", "year", "week", null] as const)(
    "projects current recurring interval %s from the existing subscription read",
    async (interval) => {
      hasActivePaid.value = true;
      vi.mocked(loadSaasBillingRow).mockResolvedValue({
        planId: "saas_pro",
        billingMode: "stripe",
        stripeAccountMode: "sandbox",
        paymentMethod: "stripe",
        subscriptionStatus: "active",
        stripeSubscriptionId: "sub_current_fixture",
        stripeCustomerId: "cus_fixture",
        currentPeriodEnd: new Date("2027-01-01T00:00:00Z"),
        compedUntil: null,
        compedNote: null,
        signupTrialUsedAt: new Date("2026-01-01T00:00:00Z"),
        btcpayInvoiceId: null,
      });
      subscriptionsRetrieve.mockReset();
      subscriptionsRetrieve.mockResolvedValue({
        status: "active",
        cancel_at_period_end: true,
        cancel_at: null,
        items: {
          data: [
            {
              current_period_end: 1798761600,
              price: { recurring: { interval } },
            },
          ],
        },
      });
      const panel = await getSaasBillingPanel("user_1");
      expect(panel?.currentInterval).toBe(
        interval === "month" || interval === "year" ? interval : null,
      );
      expect(panel?.cancelAtPeriodEnd).toBe(true);
      expect(subscriptionsRetrieve).toHaveBeenCalledExactlyOnceWith(
        "sub_current_fixture",
      );
    },
  );

  it("does not retrieve a subscription to initialize a non-subscriber", async () => {
    subscriptionsRetrieve.mockClear();
    const panel = await getSaasBillingPanel("user_1");
    expect(panel?.currentInterval).toBeNull();
    expect(subscriptionsRetrieve).not.toHaveBeenCalled();
  });

  it("flows canon amounts onto cards when a live yearly id exists", async () => {
    liveOffers.value = [
      {
        planId: "saas_pro",
        status: "live",
        stripePriceIdYearly: "price_pro_year",
      },
      {
        planId: "saas_family",
        status: "live",
        stripePriceIdYearly: "price_fam_year",
      },
    ];
    const panel = await getSaasBillingPanel("user_1");
    expect(
      panel?.plans.find((plan) => plan.planId === "saas_pro"),
    ).toMatchObject({
      yearlyPriceConfigured: true,
      monthlyAmountMinor: 1299,
      yearlyAmountMinor: 9900,
    });
    expect(
      panel?.plans.find((plan) => plan.planId === "saas_family"),
    ).toMatchObject({
      yearlyPriceConfigured: true,
      monthlyAmountMinor: 1799,
      yearlyAmountMinor: 13900,
    });
    expect(
      panel?.plans.find((plan) => plan.planId === "saas_free"),
    ).toMatchObject({
      monthlyAmountMinor: null,
      yearlyAmountMinor: null,
    });
  });

  it("nulls yearlyAmountMinor when the yearly id is missing", async () => {
    liveOffers.value = [
      {
        planId: "saas_pro",
        status: "live",
        stripePriceIdYearly: "price_pro_year",
      },
      {
        planId: "saas_family",
        status: "live",
        stripePriceIdYearly: null,
      },
    ];
    const panel = await getSaasBillingPanel("user_1");
    expect(
      panel?.plans.find((plan) => plan.planId === "saas_pro"),
    ).toMatchObject({
      yearlyPriceConfigured: true,
      yearlyAmountMinor: 9900,
    });
    expect(
      panel?.plans.find((plan) => plan.planId === "saas_family"),
    ).toMatchObject({
      yearlyPriceConfigured: false,
      monthlyAmountMinor: 1799,
      yearlyAmountMinor: null,
    });
  });

  it("returns before Stripe when after() schedules the canon check", async () => {
    const pending: Array<(value: unknown) => void> = [];
    pricesRetrieve.mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    );

    const started = Date.now();
    const panel = await getSaasBillingPanel("user_1");

    expect(Date.now() - started).toBeLessThan(500);
    expect(pricesRetrieve).not.toHaveBeenCalled();
    expect(canonAfter.tasks).toHaveLength(1);
    expect(
      panel?.plans.find((plan) => plan.planId === "saas_pro"),
    ).toMatchObject({ monthlyAmountMinor: 1299 });

    const scheduled = canonAfter.tasks[0]?.();
    await vi.waitFor(() => {
      expect(pricesRetrieve).toHaveBeenCalledTimes(2);
    });
    expect(pending).toHaveLength(2);
    expect(pricesRetrieve).toHaveBeenCalledWith("price_pro_month", undefined, {
      timeout: 1500,
      maxNetworkRetries: 0,
    });
    for (const resolve of pending) {
      resolve({ unit_amount: 1299, currency: "eur" });
    }
    await scheduled;
  });

  it("caps a hanging Stripe read when after() is outside a request", async () => {
    canonAfter.outsideRequestScope = true;
    const pending: Array<(value: unknown) => void> = [];
    pricesRetrieve.mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    );

    const started = Date.now();
    const panel = await getSaasBillingPanel("user_1");
    const elapsed = Date.now() - started;

    expect(
      panel?.plans.find((plan) => plan.planId === "saas_pro"),
    ).toMatchObject({ monthlyAmountMinor: 1299 });
    expect(elapsed).toBeGreaterThanOrEqual(1400);
    expect(elapsed).toBeLessThan(4000);
    expect(pricesRetrieve).toHaveBeenCalled();
    expect(canonAfter.tasks).toHaveLength(0);
    for (const resolve of pending) {
      resolve({ unit_amount: 1299, currency: "eur" });
    }
  });
});

describe("founder price on a live Stripe subscription (AGB Ziffer 6 Abs. 3)", () => {
  const consent = {
    requestEarlyPerformance: true,
    acknowledgeLossOfWithdrawal: true,
  } as const;
  const BOOKED_BEFORE_CUTOFF = Date.parse("2026-11-01T10:00:00Z") / 1000;
  const BOOKED_AFTER_CUTOFF = Date.parse("2027-01-02T10:00:00Z") / 1000;
  const FOUNDER_STAMP = {
    deployment: "saas",
    target_plan_id: "saas_pro",
    founder_plan_id: "saas_pro",
    founder_price_month: "price_pro_month_founder",
    founder_price_year: "price_pro_year_founder",
    founder_booked_at: "2026-11-01",
  };

  function liveSub(input: {
    interval: "month" | "year";
    priceId: string;
    metadata?: Record<string, string>;
    startDate?: number;
  }): Stripe.Subscription {
    return {
      id: "sub_live",
      status: "active",
      customer: "cus_live",
      default_payment_method: "pm_card",
      default_source: null,
      start_date: input.startDate ?? BOOKED_BEFORE_CUTOFF,
      metadata: input.metadata ?? FOUNDER_STAMP,
      items: {
        data: [
          {
            id: "si_live",
            price: {
              id: input.priceId,
              recurring: { interval: input.interval },
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;
  }

  /** Household row still on Solo with the subscription linked. */
  function soloSubscriber(): void {
    hasActivePaid.value = true;
    vi.mocked(loadSaasBillingRow).mockResolvedValue({
      planId: "saas_pro",
      billingMode: "subscription",
      paymentMethod: "stripe",
      subscriptionStatus: "active",
      stripeSubscriptionId: "sub_live",
      stripeCustomerId: "cus_live",
      compedUntil: null,
      compedNote: null,
      signupTrialUsedAt: new Date("2026-09-01T00:00:00.000Z"),
      currentPeriodEnd: null,
      btcpayInvoiceId: null,
    } as Awaited<ReturnType<typeof loadSaasBillingRow>>);
  }

  /**
   * Same-plan change: the household row lags (still free) while the live
   * subscription is on Solo, so the change reaches the Stripe update path.
   */
  function soloSubscriptionWithLaggingRow(sub: Stripe.Subscription): void {
    hasActivePaid.value = false;
    vi.mocked(loadSaasBillingRow).mockResolvedValue({
      planId: "saas_free",
      billingMode: "none",
      paymentMethod: null,
      subscriptionStatus: null,
      stripeSubscriptionId: null,
      stripeCustomerId: "cus_live",
      compedUntil: null,
      compedNote: null,
      signupTrialUsedAt: new Date("2026-09-01T00:00:00.000Z"),
      currentPeriodEnd: null,
      btcpayInvoiceId: null,
    } as Awaited<ReturnType<typeof loadSaasBillingRow>>);
    subscriptionsList.mockResolvedValueOnce({ data: [sub] });
  }

  function updateParams(): Stripe.SubscriptionUpdateParams | undefined {
    return subscriptionsUpdate.mock.calls[0]?.[1] as
      | Stripe.SubscriptionUpdateParams
      | undefined;
  }

  beforeEach(() => {
    liveOffers.value = [
      {
        planId: "saas_pro",
        status: "live",
        stripePriceIdYearly: "price_pro_year_list",
      },
      {
        planId: "saas_family",
        status: "live",
        stripePriceIdYearly: "price_fam_year",
      },
    ];
    subscriptionsRetrieve.mockReset();
    subscriptionsUpdate.mockReset();
    subscriptionsList.mockClear();
    syncFromSubscription.mockClear();
    sessionsCreate.mockClear();
    subscriptionsUpdate.mockImplementation(async (_id, params) =>
      liveSub({
        interval: "month",
        priceId: (params as { items: Array<{ price: string }> }).items[0]
          ?.price as string,
      }),
    );
  });

  afterEach(() => {
    hasActivePaid.value = false;
  });

  it("founder month → year keeps the founder yearly id", async () => {
    const sub = liveSub({
      interval: "month",
      priceId: "price_pro_month_founder",
    });
    soloSubscriptionWithLaggingRow(sub);
    subscriptionsRetrieve.mockResolvedValue(sub);

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: consent,
      preferInterval: "year",
    });

    expect(updateParams()?.items).toEqual([
      { id: "si_live", price: "price_pro_year_founder" },
    ]);
    expect(updateParams()?.metadata).toMatchObject({
      founder_plan_id: "saas_pro",
      founder_price_month: "price_pro_month_founder",
      founder_price_year: "price_pro_year_founder",
    });
    expect(updateParams()?.metadata).not.toHaveProperty("founder_price_ended");
  });

  it("founder year → month keeps the founder monthly id", async () => {
    const sub = liveSub({
      interval: "year",
      priceId: "price_pro_year_founder",
    });
    soloSubscriptionWithLaggingRow(sub);
    subscriptionsRetrieve.mockResolvedValue(sub);

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: consent,
      preferInterval: "month",
    });

    expect(updateParams()?.items).toEqual([
      { id: "si_live", price: "price_pro_month_founder" },
    ]);
  });

  it("founder same plan, same interval keeps the current founder price", async () => {
    const sub = liveSub({
      interval: "month",
      priceId: "price_pro_month_founder",
    });
    soloSubscriptionWithLaggingRow(sub);
    subscriptionsRetrieve.mockResolvedValue(sub);

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: consent,
    });

    expect(updateParams()?.items).toEqual([
      { id: "si_live", price: "price_pro_month_founder" },
    ]);
  });

  it("founder plan change goes to the list price and ends the founder price", async () => {
    soloSubscriber();
    subscriptionsRetrieve.mockResolvedValue(
      liveSub({ interval: "month", priceId: "price_pro_month_founder" }),
    );

    await createSubscriptionCheckoutSession("user_1", "saas_family", {
      withdrawalConsent: consent,
      preferInterval: "year",
    });

    expect(updateParams()?.items).toEqual([
      { id: "si_live", price: "price_fam_year" },
    ]);
    expect(updateParams()?.metadata).toMatchObject({
      target_plan_id: "saas_family",
      founder_plan_id: "",
      founder_price_month: "",
      founder_price_year: "",
      founder_booked_at: "",
      founder_price_ended: "plan_change",
    });
  });

  it("non-founder (booked after the cutoff) interval switch uses the list price", async () => {
    const sub = liveSub({
      interval: "month",
      priceId: "price_pro_month",
      startDate: BOOKED_AFTER_CUTOFF,
      metadata: { deployment: "saas", target_plan_id: "saas_pro" },
    });
    soloSubscriptionWithLaggingRow(sub);
    subscriptionsRetrieve.mockResolvedValue(sub);

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: consent,
      preferInterval: "year",
    });

    expect(updateParams()?.items).toEqual([
      { id: "si_live", price: "price_pro_year_list" },
    ]);
    expect(updateParams()?.metadata).not.toHaveProperty("founder_plan_id");
    expect(pricesRetrieve).not.toHaveBeenCalled();
  });

  it("unstamped founder: uses the catalog id that existed by the cutoff and stamps it", async () => {
    const sub = liveSub({
      interval: "month",
      priceId: "price_pro_month",
      metadata: { deployment: "saas", target_plan_id: "saas_pro" },
    });
    soloSubscriptionWithLaggingRow(sub);
    subscriptionsRetrieve.mockResolvedValue(sub);
    pricesRetrieve.mockResolvedValue({
      id: "price_pro_year_list",
      created: Date.parse("2026-06-01T00:00:00Z") / 1000,
    });

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: consent,
      preferInterval: "year",
    });

    expect(pricesRetrieve).toHaveBeenCalledWith("price_pro_year_list");
    expect(updateParams()?.items).toEqual([
      { id: "si_live", price: "price_pro_year_list" },
    ]);
    expect(updateParams()?.metadata).toMatchObject({
      founder_plan_id: "saas_pro",
      founder_price_month: "price_pro_month",
      founder_price_year: "price_pro_year_list",
    });
  });

  it("unstamped founder: refuses a catalog price created after the cutoff", async () => {
    const sub = liveSub({
      interval: "month",
      priceId: "price_pro_month",
      metadata: { deployment: "saas", target_plan_id: "saas_pro" },
    });
    soloSubscriptionWithLaggingRow(sub);
    subscriptionsRetrieve.mockResolvedValue(sub);
    pricesRetrieve.mockResolvedValue({
      id: "price_pro_year_list",
      created: Date.parse("2027-02-01T00:00:00Z") / 1000,
    });

    await expect(
      createSubscriptionCheckoutSession("user_1", "saas_pro", {
        withdrawalConsent: consent,
        preferInterval: "year",
      }),
    ).rejects.toThrow("SUBSCRIPTION_PRICE_NOT_CONFIGURED");
    expect(subscriptionsUpdate).not.toHaveBeenCalled();
  });
});

describe("founder stamp on a new Stripe checkout", () => {
  const consent = {
    requestEarlyPerformance: true,
    acknowledgeLossOfWithdrawal: true,
  } as const;

  beforeEach(() => {
    hasActivePaid.value = false;
    vi.mocked(loadSaasBillingRow).mockResolvedValue({
      planId: "saas_free",
      billingMode: "stripe",
      paymentMethod: null,
      subscriptionStatus: null,
      stripeSubscriptionId: null,
      stripeCustomerId: null,
      compedUntil: null,
      compedNote: null,
      signupTrialUsedAt: null,
    } as Awaited<ReturnType<typeof loadSaasBillingRow>>);
    liveOffers.value = [
      {
        planId: "saas_pro",
        status: "live",
        stripePriceIdYearly: "price_pro_year",
      },
    ];
    configuredTrialDays.value = 0;
    sessionsCreate.mockReset();
    sessionsCreate.mockResolvedValue({
      id: "cs_founder",
      url: "https://checkout.stripe.test/cs_founder",
    });
    sessionsRetrieve.mockResolvedValue({ payment_method_collection: "always" });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function subscriptionMetadata(): Record<string, string> | undefined {
    const params = sessionsCreate.mock.calls[0]?.[0] as
      | Stripe.Checkout.SessionCreateParams
      | undefined;
    return params?.subscription_data?.metadata as
      | Record<string, string>
      | undefined;
  }

  it("stamps the monthly and yearly ids shown at booking inside the window", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: consent,
    });

    expect(subscriptionMetadata()).toMatchObject({
      founder_plan_id: "saas_pro",
      founder_price_month: "price_pro_month",
      founder_price_year: "price_pro_year",
      founder_booked_at: "2026-12-20",
      target_plan_id: "saas_pro",
    });
  });

  it("does not stamp a checkout after the cutoff", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-01T00:00:00+01:00"));

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: consent,
    });

    expect(subscriptionMetadata()).toBeDefined();
    expect(subscriptionMetadata()).not.toHaveProperty("founder_plan_id");
  });
});
