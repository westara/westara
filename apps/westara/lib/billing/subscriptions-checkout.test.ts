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

vi.mock("server-only", () => ({}));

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
import { refuseDemoSubscription } from "@/lib/billing/refuse-demo-billing";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import {
  createCustomerPortalSession,
  createSubscriptionCheckoutSession,
  getSaasBillingPanel,
} from "@/lib/billing/subscriptions";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import { loadSignupAttribution } from "@/lib/captain/auth/signup-attribution";

describe("demo billing block", () => {
  it("stops checkout and the portal before Stripe", async () => {
    vi.mocked(refuseDemoSubscription).mockRejectedValueOnce(
      new SubscriptionError("DEMO_BILLING_BLOCKED"),
    );
    await expect(
      createSubscriptionCheckoutSession("user_demo", "saas_pro", {
        withdrawalConsent: {
          requestEarlyPerformance: true,
          acknowledgeLossOfWithdrawal: true,
        },
      }),
    ).rejects.toMatchObject({ message: "DEMO_BILLING_BLOCKED" });
    expect(sessionsCreate).not.toHaveBeenCalled();

    vi.mocked(refuseDemoSubscription).mockRejectedValueOnce(
      new SubscriptionError("DEMO_BILLING_BLOCKED"),
    );
    await expect(
      createCustomerPortalSession("user_demo"),
    ).rejects.toMatchObject({ message: "DEMO_BILLING_BLOCKED" });
    expect(portalSessionsCreate).not.toHaveBeenCalled();
  });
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

  it("disables Managed Payments while keeping the legal custom_text", async () => {
    const result = await createSubscriptionCheckoutSession(
      "user_1",
      "saas_pro",
      {
        withdrawalConsent: {
          requestEarlyPerformance: true,
          acknowledgeLossOfWithdrawal: true,
        },
      },
    );

    expect(result).toEqual({
      mode: "checkout",
      url: "https://checkout.stripe.test/cs_test_1",
    });
    expect(sessionsCreate).toHaveBeenCalledTimes(1);
    const params = sessionsCreate.mock
      .calls[0]?.[0] as Stripe.Checkout.SessionCreateParams;
    expect(params.mode).toBe("subscription");
    expect(params.managed_payments).toEqual({ enabled: false });
    expect(params.adaptive_pricing).toEqual({ enabled: false });
    const submit = params.custom_text?.submit;
    expect(
      submit && typeof submit === "object" ? submit.message : null,
    ).toContain("https://westara.test/terms");
  });

  it("persists a customer before Checkout and sends an idempotency key", async () => {
    ensureCustomer.mockClear();
    const consent = {
      requestEarlyPerformance: true,
      acknowledgeLossOfWithdrawal: true,
    } as const;

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: consent,
    });

    expect(ensureCustomer).toHaveBeenCalledWith({
      householdId: "hh_1",
      userId: "user_1",
      email: "captain@example.test",
    });
    const [params, options] = sessionsCreate.mock.calls[0] ?? [];
    expect((params as Stripe.Checkout.SessionCreateParams).customer).toBe(
      "cus_new",
    );
    expect(
      (params as Stripe.Checkout.SessionCreateParams).customer_email,
    ).toBeUndefined();
    expect((options as { idempotencyKey?: string }).idempotencyKey).toMatch(
      /^saas-checkout:hh_1:saas_pro:\d+:[0-9a-f]{16}$/,
    );
  });

  it("does not send the signup ref to Stripe (Legal L-53)", async () => {
    vi.mocked(loadSignupAttribution).mockResolvedValueOnce({
      plan: null,
      source: null,
      ref: "partner-x",
      code: null,
      utm: {},
    });

    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: {
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
      },
    });

    const params = sessionsCreate.mock
      .calls[0]?.[0] as Stripe.Checkout.SessionCreateParams;
    expect(params.metadata).not.toHaveProperty("signup_ref");
    expect(params.subscription_data?.metadata).not.toHaveProperty("signup_ref");
    expect(JSON.stringify(params)).not.toContain("partner-x");
  });

  it("stores the checkout country on the subscription for OSS evidence", async () => {
    await createSubscriptionCheckoutSession("user_1", "saas_pro", {
      withdrawalConsent: {
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
      },
      ossIpCountry: "de",
    });

    const params = sessionsCreate.mock
      .calls[0]?.[0] as Stripe.Checkout.SessionCreateParams;
    expect(params.metadata?.oss_ip_country).toBe("DE");
    expect(params.subscription_data?.metadata?.oss_ip_country).toBe("DE");
  });
});

describe("checkout trial: Solo-only, one per household, panel parity", () => {
  const consent = {
    requestEarlyPerformance: true,
    acknowledgeLossOfWithdrawal: true,
  } as const;

  type HouseholdState = {
    name: string;
    billing: Partial<Awaited<ReturnType<typeof loadSaasBillingRow>>>;
    customerSubscriptions: unknown[];
  };

  const freshRow = {
    planId: "saas_free",
    billingMode: "subscription",
    paymentMethod: null,
    subscriptionStatus: null,
    stripeSubscriptionId: null,
    stripeCustomerId: null,
    compedUntil: null,
    compedNote: null,
    signupTrialUsedAt: null,
    currentPeriodEnd: null,
    btcpayInvoiceId: null,
  } as const;

  const states: HouseholdState[] = [
    { name: "fresh household", billing: {}, customerSubscriptions: [] },
    {
      name: "signup trial consumed",
      billing: { signupTrialUsedAt: new Date("2026-08-01T00:00:00.000Z") },
      customerSubscriptions: [],
    },
    {
      name: "earlier Stripe trial, canceled (unmarked legacy row)",
      billing: { stripeCustomerId: "cus_old", subscriptionStatus: "canceled" },
      customerSubscriptions: [
        {
          id: "sub_old",
          status: "canceled",
          trial_start: 1_780_000_000,
          trial_end: 1_782_937_600,
        },
      ],
    },
    {
      name: "earlier paid sub without trial",
      billing: { stripeCustomerId: "cus_paid", subscriptionStatus: "canceled" },
      customerSubscriptions: [
        {
          id: "sub_paid",
          status: "canceled",
          trial_start: null,
          trial_end: null,
        },
      ],
    },
  ];

  function useState(state: HouseholdState) {
    vi.mocked(loadSaasBillingRow).mockResolvedValue({
      ...freshRow,
      ...state.billing,
    } as Awaited<ReturnType<typeof loadSaasBillingRow>>);
    subscriptionsList.mockResolvedValue({ data: state.customerSubscriptions });
  }

  async function checkoutTrialDays(plan: SaasSubscriptionPlan) {
    sessionsCreate.mockClear();
    await createSubscriptionCheckoutSession("user_1", plan, {
      withdrawalConsent: consent,
    });
    const params = sessionsCreate.mock
      .calls[0]?.[0] as Stripe.Checkout.SessionCreateParams;
    return {
      days: params.subscription_data?.trial_period_days ?? 0,
      collection: params.payment_method_collection,
    };
  }

  beforeEach(() => {
    configuredTrialDays.value = 34;
    markHouseholdTrialUsed.mockClear();
    sessionsCreate.mockReset();
    sessionsRetrieve.mockReset();
    sessionsCreate.mockResolvedValue({
      id: "cs_test_2",
      url: "https://checkout.stripe.test/cs_test_2",
    });
    sessionsRetrieve.mockImplementation(async () => ({
      payment_method_collection:
        sessionsCreate.mock.calls.at(-1)?.[0]?.payment_method_collection,
    }));
  });

  it("fresh household: Familie is charged today, Solo gets the trial", async () => {
    useState(states[0] as HouseholdState);
    await expect(checkoutTrialDays("saas_family")).resolves.toEqual({
      days: 0,
      collection: "always",
    });
    await expect(checkoutTrialDays("saas_pro")).resolves.toEqual({
      days: 34,
      collection: "if_required",
    });
  });

  it("earlier Stripe trial: no second trial, and the row gets marked", async () => {
    useState(states[2] as HouseholdState);
    await expect(checkoutTrialDays("saas_pro")).resolves.toEqual({
      days: 0,
      collection: "always",
    });
    expect(markHouseholdTrialUsed).toHaveBeenCalledWith(
      "hh_1",
      "stripe_trial_history",
    );
  });

  it.each(states.map((state) => [state.name, state] as const))(
    "panel card trialDays match checkout (%s)",
    async (_name, state) => {
      useState(state);
      const panel = await getSaasBillingPanel("user_1");
      expect(panel).not.toBeNull();
      for (const plan of ["saas_pro", "saas_family"] as const) {
        const card = panel?.plans.find((p) => p.planId === plan);
        const checkout = await checkoutTrialDays(plan);
        expect({ plan, days: card?.trialDays }).toEqual({
          plan,
          days: checkout.days,
        });
      }
      expect(panel?.trialDays).toBe(
        panel?.plans.find((p) => p.planId === "saas_pro")?.trialDays,
      );
      expect(
        panel?.plans.find((p) => p.planId === "saas_family")?.trialDays,
      ).toBe(0);
    },
  );

  it("panel fails closed (no trial shown) when the Stripe lookup errors", async () => {
    useState(states[3] as HouseholdState);
    subscriptionsList.mockRejectedValueOnce(new Error("stripe down"));
    const panel = await getSaasBillingPanel("user_1");
    expect(panel?.trialDays).toBe(0);
    expect(panel?.plans.every((p) => p.trialDays === 0)).toBe(true);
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

  it("ends the trial and charges Familie today (card on file)", async () => {
    subscriptionsRetrieve.mockResolvedValue(
      trialingSolo({ default_payment_method: "pm_card" }),
    );
    subscriptionsUpdate.mockResolvedValue(
      trialingSolo({
        status: "active",
        trial_end: 1_791_000_000,
        default_payment_method: "pm_card",
        items: {
          data: [
            {
              id: "si_1",
              price: { id: "price_fam", recurring: { interval: "month" } },
            },
          ],
        },
      }),
    );

    const result = await createSubscriptionCheckoutSession(
      "user_1",
      "saas_family",
      { withdrawalConsent: consent },
    );

    expect(result).toEqual({
      mode: "upgraded",
      planId: "saas_family",
      change: "upgraded",
      trialEnded: true,
    });
    expect(subscriptionsUpdate).toHaveBeenCalledTimes(1);
    const [subId, params] = subscriptionsUpdate.mock.calls[0] ?? [];
    expect(subId).toBe("sub_trial");
    expect(params).toMatchObject({
      items: [{ id: "si_1", price: "price_fam" }],
      trial_end: "now",
      proration_behavior: "none",
      payment_behavior: "error_if_incomplete",
    });
    expect(params).not.toMatchObject({
      proration_behavior: "create_prorations",
    });
    const synced = syncFromSubscription.mock.calls[0]?.[0] as
      | Stripe.Subscription
      | undefined;
    expect(synced?.status).toBe("active");
    expect(synced?.status).not.toBe("trialing");
    expect(portalSessionsCreate).not.toHaveBeenCalled();
    expect(sessionsCreate).not.toHaveBeenCalled();
  });

  it("keeps a yearly Solo subscription on the live yearly Familie price", async () => {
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
              price: { id: "price_pro_year", recurring: { interval: "year" } },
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
      { withdrawalConsent: consent },
    );

    expect(result).toMatchObject({ mode: "upgraded", planId: "saas_family" });
    expect(subscriptionsUpdate.mock.calls[0]?.[1]).toMatchObject({
      items: [{ id: "si_1", price: "price_fam_year" }],
      proration_behavior: "create_prorations",
    });
    expect(subscriptionsUpdate.mock.calls[0]?.[1]).not.toMatchObject({
      items: [{ price: "price_fam" }],
    });
  });

  it("refuses a yearly plan change when no live yearly price exists", async () => {
    subscriptionsRetrieve.mockResolvedValue(
      trialingSolo({
        status: "active",
        default_payment_method: "pm_card",
        items: {
          data: [
            {
              id: "si_1",
              price: { id: "price_pro_year", recurring: { interval: "year" } },
            },
          ],
        },
      }),
    );

    await expect(
      createSubscriptionCheckoutSession("user_1", "saas_family", {
        withdrawalConsent: consent,
      }),
    ).rejects.toThrow("SUBSCRIPTION_PRICE_NOT_CONFIGURED");
    expect(subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it("uses the customer's invoice default card when the sub has none", async () => {
    subscriptionsRetrieve.mockResolvedValue(trialingSolo());
    customersRetrieve.mockResolvedValue({
      id: "cus_trial",
      invoice_settings: { default_payment_method: "pm_default" },
      default_source: null,
    });
    subscriptionsUpdate.mockResolvedValue(trialingSolo({ status: "active" }));

    const result = await createSubscriptionCheckoutSession(
      "user_1",
      "saas_family",
      { withdrawalConsent: consent },
    );

    expect(customersRetrieve).toHaveBeenCalledWith("cus_trial");
    expect(result).toMatchObject({ mode: "upgraded", trialEnded: true });
    expect(subscriptionsUpdate.mock.calls[0]?.[1]).toMatchObject({
      trial_end: "now",
      proration_behavior: "none",
    });
  });

  it("sends a trialing household without a card to add one first", async () => {
    subscriptionsRetrieve.mockResolvedValue(trialingSolo());
    customersRetrieve.mockResolvedValue({
      id: "cus_trial",
      invoice_settings: { default_payment_method: null },
      default_source: null,
    });
    portalSessionsCreate.mockResolvedValue({
      url: "https://billing.stripe.test/p/session_add_card",
    });

    const result = await createSubscriptionCheckoutSession(
      "user_1",
      "saas_family",
      { withdrawalConsent: consent, source: "usage_tab" },
    );

    expect(result).toEqual({
      mode: "payment_method_required",
      url: "https://billing.stripe.test/p/session_add_card",
    });
    expect(subscriptionsUpdate).not.toHaveBeenCalled();
    expect(syncFromSubscription).not.toHaveBeenCalled();
    expect(portalSessionsCreate).toHaveBeenCalledWith({
      customer: "cus_trial",
      return_url:
        "https://app.example.test/settings/billing?plan=family&source=usage_tab",
      flow_data: {
        type: "payment_method_update",
        after_completion: {
          type: "redirect",
          redirect: {
            return_url:
              "https://app.example.test/settings/billing?plan=family&source=usage_tab",
          },
        },
      },
    });
  });

  it("reports PAYMENT_METHOD_REQUIRED when the portal flow is unavailable", async () => {
    subscriptionsRetrieve.mockResolvedValue(trialingSolo());
    customersRetrieve.mockResolvedValue({
      id: "cus_trial",
      invoice_settings: { default_payment_method: null },
      default_source: null,
    });
    portalSessionsCreate.mockRejectedValue(new Error("flow not enabled"));

    await expect(
      createSubscriptionCheckoutSession("user_1", "saas_family", {
        withdrawalConsent: consent,
      }),
    ).rejects.toThrow("PAYMENT_METHOD_REQUIRED");
    expect(subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it("keeps the Solo trial when the charge is declined", async () => {
    subscriptionsRetrieve.mockResolvedValue(
      trialingSolo({ default_payment_method: "pm_card" }),
    );
    subscriptionsUpdate.mockRejectedValue(
      Object.assign(new Error("Your card was declined."), {
        type: "StripeCardError",
        statusCode: 402,
      }),
    );

    await expect(
      createSubscriptionCheckoutSession("user_1", "saas_family", {
        withdrawalConsent: consent,
      }),
    ).rejects.toThrow("UPGRADE_PAYMENT_FAILED");
    expect(syncFromSubscription).not.toHaveBeenCalled();
  });

  it("refuses to report success if Stripe left the subscription trialing", async () => {
    subscriptionsRetrieve.mockResolvedValue(
      trialingSolo({ default_payment_method: "pm_card" }),
    );
    subscriptionsUpdate.mockResolvedValue(
      trialingSolo({ default_payment_method: "pm_card" }),
    );

    await expect(
      createSubscriptionCheckoutSession("user_1", "saas_family", {
        withdrawalConsent: consent,
      }),
    ).rejects.toThrow("SUBSCRIPTION_TRIAL_NOT_ENDED");
    expect(syncFromSubscription).not.toHaveBeenCalled();
  });

  it("leaves a paid (non-trial) Solo → Familie switch as before", async () => {
    vi.mocked(loadSaasBillingRow).mockResolvedValue({
      planId: "saas_pro",
      billingMode: "subscription",
      paymentMethod: "stripe",
      subscriptionStatus: "active",
      stripeSubscriptionId: "sub_trial",
      stripeCustomerId: "cus_trial",
      compedUntil: null,
      compedNote: null,
      signupTrialUsedAt: null,
      currentPeriodEnd: null,
      btcpayInvoiceId: null,
    } as Awaited<ReturnType<typeof loadSaasBillingRow>>);
    subscriptionsRetrieve.mockResolvedValue(trialingSolo({ status: "active" }));
    subscriptionsUpdate.mockResolvedValue(trialingSolo({ status: "active" }));

    const result = await createSubscriptionCheckoutSession(
      "user_1",
      "saas_family",
      { withdrawalConsent: consent },
    );

    expect(result).toMatchObject({ mode: "upgraded", trialEnded: false });
    const params = subscriptionsUpdate.mock.calls[0]?.[1] as Record<
      string,
      unknown
    >;
    expect(params).not.toHaveProperty("trial_end");
    expect(params.proration_behavior).toBe("create_prorations");
    expect(customersRetrieve).not.toHaveBeenCalled();
  });

  it("does not credit a trialing Family → Solo change", async () => {
    vi.mocked(loadSaasBillingRow).mockResolvedValue({
      planId: "saas_family",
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
    subscriptionsRetrieve.mockResolvedValue(trialingSolo());
    subscriptionsUpdate.mockResolvedValue(trialingSolo());

    const result = await createSubscriptionCheckoutSession(
      "user_1",
      "saas_pro",
      { withdrawalConsent: consent },
    );

    expect(result).toMatchObject({
      mode: "upgraded",
      planId: "saas_pro",
      change: "downgraded",
      trialEnded: false,
    });
    const params = subscriptionsUpdate.mock.calls[0]?.[1] as Record<
      string,
      unknown
    >;
    expect(params.proration_behavior).toBe("none");
    expect(params).not.toHaveProperty("trial_end");
  });
});
