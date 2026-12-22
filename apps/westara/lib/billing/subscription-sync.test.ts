import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const billingRow = vi.hoisted(() => ({
  value: {
    householdId: "hh_1",
    planId: "saas_family",
    billingMode: "subscription",
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: "sub_live",
    subscriptionStatus: "active",
    currentPeriodEnd: null as Date | null,
    paymentMethod: "stripe",
    btcpayInvoiceId: null,
    firstPaidAt: null as Date | null,
  },
}));
const updates = vi.hoisted(() => [] as Record<string, unknown>[]);
const subscriptionsRetrieve = vi.hoisted(() => vi.fn());
const markHouseholdTrialUsed = vi.hoisted(() => vi.fn(async () => true));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing/billing-analytics", () => ({
  logBillingSubscriptionTransition: vi.fn(),
  normalizeBillingCheckoutSource: () => undefined,
}));
vi.mock("@/lib/billing/config", () => ({
  getSaasPriceIds: () => ({ pro: "price_pro", family: "price_family" }),
}));
vi.mock("@/lib/billing/checkout-trial", () => ({
  markHouseholdTrialUsed,
}));
vi.mock("@/lib/billing/gtm-surface", () => ({
  getLiveOffersAndCampaigns: vi.fn(async () => ({ offers: [] })),
}));
const stripeMode = vi.hoisted(() => ({ value: "live" as "live" | "sandbox" }));
const ownerEmail = vi.hoisted(() => ({ value: "ada@westara.io" }));

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    subscriptions: { retrieve: subscriptionsRetrieve },
  }),
  stripeIdMode: () => stripeMode.value,
}));
vi.mock("@/lib/entitlements/invalidate-entitlements-cache", () => ({
  revalidateEntitlementsForHousehold: vi.fn(),
}));
vi.mock("@/lib/entitlements/household", () => ({
  parsePlanId: (planId: string) => planId,
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/billing/tax-documents", () => ({
  recordPaidStripeInvoiceSafe: vi.fn(async () => undefined),
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({ limit: async () => [billingRow.value] }),
          innerJoin: () => ({
            where: () => ({
              limit: async () => [{ email: ownerEmail.value }],
            }),
          }),
        }),
      }),
      update: () => ({
        set: (values: Record<string, unknown>) => ({
          where: async () => {
            updates.push(values);
          },
        }),
      }),
    }),
}));

import {
  applySubscriptionBillingPatch,
  syncFromCheckoutSession,
  syncFromInvoicePaid,
  syncFromInvoicePaymentFailed,
  syncFromSubscription,
} from "@/lib/billing/subscription-sync";
import { recordPaidStripeInvoiceSafe } from "@/lib/billing/tax-documents";
import { logger } from "@/lib/logger";

beforeEach(() => {
  stripeMode.value = "live";
  ownerEmail.value = "ada@westara.io";
});

function paymentFailedInvoice(): Stripe.Invoice {
  return {
    id: "in_1",
    customer: "cus_1",
    metadata: { deployment: "saas", household_id: "hh_1" },
    parent: { subscription_details: { subscription: "sub_live" } },
  } as unknown as Stripe.Invoice;
}

describe("applySubscriptionBillingPatch orphan guard", () => {
  beforeEach(() => {
    updates.length = 0;
    stripeMode.value = "live";
    billingRow.value.stripeSubscriptionId = "sub_live";
    billingRow.value.subscriptionStatus = "active";
    vi.mocked(logger.warn).mockClear();
  });

  it("ignores a cancel from a subscription other than the entitling one", async () => {
    const result = await applySubscriptionBillingPatch({
      householdId: "hh_1",
      planId: "saas_free",
      stripeSubscriptionId: "sub_orphan",
      subscriptionStatus: "canceled",
    });

    expect(result).toEqual({
      applied: false,
      skipReason: "foreign_subscription",
    });
    expect(updates).toHaveLength(0);
    expect(logger.warn).toHaveBeenCalledWith(
      "stripe.billing.foreign_subscription_ignored",
      expect.objectContaining({ eventSubscriptionId: "sub_orphan" }),
    );
  });

  it("applies a cancel for the stored subscription", async () => {
    const result = await applySubscriptionBillingPatch({
      householdId: "hh_1",
      planId: "saas_free",
      stripeSubscriptionId: "sub_live",
      subscriptionStatus: "canceled",
    });

    expect(result.applied).toBe(true);
    expect(updates[0]).toMatchObject({
      planId: "saas_free",
      subscriptionStatus: "canceled",
    });
  });

  it("accepts an active replacement subscription", async () => {
    const result = await applySubscriptionBillingPatch({
      householdId: "hh_1",
      planId: "saas_pro",
      stripeSubscriptionId: "sub_new",
      subscriptionStatus: "active",
    });

    expect(result.applied).toBe(true);
    expect(updates[0]).toMatchObject({ stripeSubscriptionId: "sub_new" });
  });

  it("does not grant paid access from a sandbox event on a real household", async () => {
    stripeMode.value = "sandbox";
    const result = await applySubscriptionBillingPatch({
      householdId: "hh_1",
      planId: "saas_pro",
      stripeCustomerId: "cus_test",
      stripeSubscriptionId: "sub_test",
      subscriptionStatus: "active",
    });
    expect(result).toEqual({
      applied: false,
      skipReason: "sandbox_household",
    });
    expect(updates).toHaveLength(0);
    stripeMode.value = "live";
  });

  it("does not rewrite a live entitling plan from an allowed sandbox event", async () => {
    stripeMode.value = "sandbox";
    ownerEmail.value = "vitest-owner@example.com";
    billingRow.value.planId = "saas_family";
    billingRow.value.stripeSubscriptionId = "sub_live";
    billingRow.value.subscriptionStatus = "active";
    const result = await applySubscriptionBillingPatch({
      householdId: "hh_1",
      planId: "saas_free",
      stripeCustomerId: "cus_test",
      stripeSubscriptionId: "sub_test",
      subscriptionStatus: "canceled",
    });
    expect(result.applied).toBe(true);
    expect(updates[0]).toMatchObject({
      stripeCustomerIdSandbox: "cus_test",
      stripeSubscriptionIdSandbox: "sub_test",
    });
    expect(updates[0]).not.toHaveProperty("planId");
    expect(updates[0]).not.toHaveProperty("subscriptionStatus");
    expect(updates[0]).not.toHaveProperty("stripeSubscriptionId");
    stripeMode.value = "live";
    ownerEmail.value = "ada@westara.io";
  });
});

describe("Stripe cancel keeps a running comp or signup trial", () => {
  const FUTURE_SECONDS = Math.floor(Date.now() / 1000) + 30 * 86_400;

  function canceledSubscription(): Stripe.Subscription {
    return {
      id: "sub_live",
      status: "canceled",
      customer: "cus_1",
      metadata: {
        deployment: "saas",
        household_id: "hh_1",
        target_plan_id: "saas_pro",
      },
      items: {
        data: [
          { price: { id: "price_pro" }, current_period_end: FUTURE_SECONDS },
        ],
      },
    } as unknown as Stripe.Subscription;
  }

  const original = { ...billingRow.value };

  beforeEach(() => {
    updates.length = 0;
    stripeMode.value = "live";
    Object.assign(billingRow.value, original);
  });

  it.each([
    ["comped", "saas_family"],
    ["trial", "saas_pro"],
  ])(
    "ignores a cancel event while billing_mode is %s (comp stays untouched)",
    async (billingMode, planId) => {
      billingRow.value.billingMode = billingMode;
      billingRow.value.planId = planId;
      billingRow.value.subscriptionStatus = null as unknown as string;

      const result = await syncFromSubscription(canceledSubscription());

      expect(result).toEqual({
        applied: false,
        skipReason: "comped_protected",
      });
      expect(updates).toHaveLength(0);
    },
  );

  it.each(["comped", "trial"])(
    "ignores a direct canceled/free patch while billing_mode is %s",
    async (billingMode) => {
      billingRow.value.billingMode = billingMode;

      const result = await applySubscriptionBillingPatch({
        householdId: "hh_1",
        planId: "saas_free",
        stripeSubscriptionId: "sub_live",
        subscriptionStatus: "canceled",
        currentPeriodEnd: new Date(FUTURE_SECONDS * 1000),
      });

      expect(result).toEqual({
        applied: false,
        skipReason: "comped_protected",
      });
      expect(updates).toHaveLength(0);
    },
  );

  it("does not clear compedUntil on a cancel for a comped household", async () => {
    billingRow.value.billingMode = "comped";

    await applySubscriptionBillingPatch({
      householdId: "hh_1",
      planId: "saas_free",
      stripeSubscriptionId: "sub_live",
      subscriptionStatus: "unpaid",
    });

    for (const update of updates) {
      expect(update).not.toHaveProperty("compedUntil");
    }
    expect(updates).toHaveLength(0);
  });

  it("still lets a paid activation replace a running comp", async () => {
    billingRow.value.billingMode = "comped";
    billingRow.value.planId = "saas_family";

    const result = await applySubscriptionBillingPatch({
      householdId: "hh_1",
      planId: "saas_pro",
      stripeSubscriptionId: "sub_new",
      subscriptionStatus: "active",
    });

    expect(result.applied).toBe(true);
    expect(updates[0]).toMatchObject({
      billingMode: "subscription",
      compedUntil: null,
    });
  });
});

describe("canceled subscription with a future current_period_end", () => {
  const FUTURE_SECONDS = Math.floor(Date.now() / 1000) + 30 * 86_400;
  const original = { ...billingRow.value };

  beforeEach(() => {
    updates.length = 0;
    stripeMode.value = "live";
    Object.assign(billingRow.value, original);
    billingRow.value.planId = "saas_pro";
    billingRow.value.billingMode = "subscription";
    billingRow.value.subscriptionStatus = "active";
  });

  it("drops to Free immediately and keeps the period end only as data", async () => {
    const result = await syncFromSubscription({
      id: "sub_live",
      status: "canceled",
      customer: "cus_1",
      metadata: {
        deployment: "saas",
        household_id: "hh_1",
        target_plan_id: "saas_pro",
      },
      items: {
        data: [
          { price: { id: "price_pro" }, current_period_end: FUTURE_SECONDS },
        ],
      },
    } as unknown as Stripe.Subscription);

    expect(result).toMatchObject({ applied: true, planId: "saas_free" });
    expect(updates[0]).toMatchObject({
      planId: "saas_free",
      billingMode: "none",
      subscriptionStatus: "canceled",
      currentPeriodEnd: new Date(FUTURE_SECONDS * 1000),
    });
  });
});

describe("syncFromInvoicePaymentFailed ordering", () => {
  beforeEach(() => {
    updates.length = 0;
    billingRow.value.stripeSubscriptionId = "sub_live";
    billingRow.value.subscriptionStatus = "active";
    subscriptionsRetrieve.mockReset();
  });

  it("skips a late failure when the live subscription recovered", async () => {
    subscriptionsRetrieve.mockResolvedValueOnce({
      id: "sub_live",
      status: "active",
    });

    const result = await syncFromInvoicePaymentFailed(paymentFailedInvoice());

    expect(subscriptionsRetrieve).toHaveBeenCalledWith("sub_live");
    expect(result).toEqual({ applied: false, skipReason: "stale_event" });
    expect(updates).toHaveLength(0);
  });

  it("marks past due when the live subscription is past due", async () => {
    subscriptionsRetrieve.mockResolvedValueOnce({
      id: "sub_live",
      status: "past_due",
    });

    const result = await syncFromInvoicePaymentFailed(paymentFailedInvoice());

    expect(result.applied).toBe(true);
    expect(updates[0]).toMatchObject({ subscriptionStatus: "past_due" });
  });

  it("acks non-subscription invoices without touching billing", async () => {
    const invoice = {
      ...paymentFailedInvoice(),
      parent: null,
    } as unknown as Stripe.Invoice;

    const result = await syncFromInvoicePaymentFailed(invoice);

    expect(result).toEqual({ applied: false, skipReason: "wrong_mode" });
    expect(subscriptionsRetrieve).not.toHaveBeenCalled();
  });
});

describe("one trial per household marking", () => {
  function subscription(
    overrides: Partial<Stripe.Subscription> = {},
  ): Stripe.Subscription {
    return {
      id: "sub_live",
      status: "trialing",
      customer: "cus_1",
      metadata: {
        deployment: "saas",
        household_id: "hh_1",
        target_plan_id: "saas_pro",
      },
      items: { data: [{ price: { id: "price_pro" }, current_period_end: 1 }] },
      trial_start: 1_790_000_000,
      trial_end: 1_792_937_600,
      ...overrides,
    } as unknown as Stripe.Subscription;
  }

  beforeEach(() => {
    updates.length = 0;
    markHouseholdTrialUsed.mockClear();
    subscriptionsRetrieve.mockReset();
    billingRow.value.planId = "saas_free";
    billingRow.value.stripeSubscriptionId = "sub_live";
    billingRow.value.subscriptionStatus = null as unknown as string;
  });

  it("marks the household when a trialing subscription syncs", async () => {
    await syncFromSubscription(subscription());
    expect(markHouseholdTrialUsed).toHaveBeenCalledWith(
      "hh_1",
      "stripe_checkout_trial",
    );
  });

  it("marks on checkout.session.completed with a trial", async () => {
    subscriptionsRetrieve.mockResolvedValueOnce(subscription());
    await syncFromCheckoutSession({
      id: "cs_1",
      mode: "subscription",
      customer: "cus_1",
      subscription: "sub_live",
      metadata: {
        deployment: "saas",
        household_id: "hh_1",
        target_plan_id: "saas_pro",
      },
    } as unknown as Stripe.Checkout.Session);
    expect(markHouseholdTrialUsed).toHaveBeenCalledWith(
      "hh_1",
      "stripe_checkout_trial",
    );
  });

  it("does not mark a subscription charged today (no trial)", async () => {
    await syncFromSubscription(
      subscription({
        status: "active",
        trial_start: null,
        trial_end: null,
      } as Partial<Stripe.Subscription>),
    );
    expect(markHouseholdTrialUsed).not.toHaveBeenCalled();
  });

  it("still marks a canceled subscription that had a trial", async () => {
    await syncFromSubscription(
      subscription({ status: "canceled" } as Partial<Stripe.Subscription>),
    );
    expect(markHouseholdTrialUsed).toHaveBeenCalledTimes(1);
  });
});

describe("invoice.paid stamps first_paid_at once", () => {
  const firstPaid = new Date("2026-01-10T12:00:00.000Z");
  const laterPaid = new Date("2026-06-01T00:00:00.000Z");

  const trialEndSeconds = Math.floor(
    new Date("2026-02-09T00:00:00.000Z").getTime() / 1000,
  );
  const renewalStartSeconds = trialEndSeconds + 30 * 86_400;

  function subscriptionLine(
    periodStart: number,
    proration = false,
  ): Stripe.InvoiceLineItem {
    return {
      parent: {
        type: "subscription_item_details",
        invoice_item_details: null,
        subscription_item_details: {
          subscription: "sub_live",
          proration,
        },
      },
      period: { start: periodStart, end: periodStart + 30 * 86_400 },
    } as unknown as Stripe.InvoiceLineItem;
  }

  function paidInvoice(input: {
    amountPaidCents?: number;
    paidAt?: Date | null;
    created?: Date;
    billingReason?: string | null;
    periodStartSeconds?: number;
    lines?: Stripe.InvoiceLineItem[];
  }): Stripe.Invoice {
    const created = input.created ?? firstPaid;
    return {
      id: "in_paid",
      customer: "cus_1",
      amount_paid: input.amountPaidCents ?? 1200,
      billing_reason: input.billingReason ?? null,
      period_start: input.periodStartSeconds ?? 0,
      lines: { data: input.lines ?? [] },
      created: Math.floor(created.getTime() / 1000),
      status_transitions: {
        paid_at:
          input.paidAt === undefined
            ? Math.floor(firstPaid.getTime() / 1000)
            : input.paidAt
              ? Math.floor(input.paidAt.getTime() / 1000)
              : null,
        finalized_at: null,
        marked_uncollectible_at: null,
        voided_at: null,
      },
      metadata: { deployment: "saas", household_id: "hh_1" },
      parent: {
        subscription_details: {
          subscription: "sub_live",
          metadata: { deployment: "saas", household_id: "hh_1" },
        },
      },
    } as unknown as Stripe.Invoice;
  }

  function liveSubscription(trialEnd: number | null) {
    subscriptionsRetrieve.mockResolvedValue({
      id: "sub_live",
      status: "active",
      customer: "cus_1",
      metadata: { deployment: "saas", household_id: "hh_1" },
      items: { data: [{ price: { id: "price_pro" } }] },
      trial_start: trialEnd == null ? null : trialEnd - 34 * 86_400,
      trial_end: trialEnd,
    });
  }

  beforeEach(() => {
    updates.length = 0;
    subscriptionsRetrieve.mockReset();
    billingRow.value.planId = "saas_pro";
    billingRow.value.billingMode = "subscription";
    billingRow.value.stripeCustomerId = "cus_1";
    billingRow.value.stripeSubscriptionId = "sub_live";
    billingRow.value.subscriptionStatus = "active";
    billingRow.value.currentPeriodEnd = null;
    billingRow.value.paymentMethod = "stripe";
    billingRow.value.btcpayInvoiceId = null;
    billingRow.value.firstPaidAt = null;
    liveSubscription(null);
    vi.mocked(recordPaidStripeInvoiceSafe).mockClear();
  });

  it("stamps a paid subscription_create invoice", async () => {
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: firstPaid,
        billingReason: "subscription_create",
      }),
    );
    expect(updates).toEqual([{ firstPaidAt: firstPaid }]);
    expect(recordPaidStripeInvoiceSafe).toHaveBeenCalledWith(
      expect.objectContaining({ householdId: "hh_1" }),
    );
  });

  it("uses created when paid_at is missing on subscription_create", async () => {
    const created = new Date("2026-01-11T08:00:00.000Z");
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: null,
        created,
        amountPaidCents: 1200,
        billingReason: "subscription_create",
      }),
    );
    expect(updates).toEqual([{ firstPaidAt: created }]);
  });

  it("does not stamp a renewal invoice when first_paid_at is null", async () => {
    liveSubscription(trialEndSeconds);
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: laterPaid,
        billingReason: "subscription_cycle",
        periodStartSeconds: trialEndSeconds,
        lines: [subscriptionLine(renewalStartSeconds)],
      }),
    );
    expect(updates).toEqual([]);

    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: laterPaid,
        billingReason: "subscription_update",
        periodStartSeconds: trialEndSeconds,
        lines: [subscriptionLine(trialEndSeconds, true)],
      }),
    );
    expect(updates).toEqual([]);

    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: laterPaid,
        billingReason: "subscription_update",
        periodStartSeconds: trialEndSeconds,
        lines: [subscriptionLine(renewalStartSeconds)],
      }),
    );
    expect(updates).toEqual([]);

    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: laterPaid,
        billingReason: "manual",
      }),
    );
    expect(updates).toEqual([]);
  });

  it("does not record a tax document for a zero-amount invoice", async () => {
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: firstPaid,
        amountPaidCents: 0,
        billingReason: "subscription_create",
      }),
    );
    expect(recordPaidStripeInvoiceSafe).not.toHaveBeenCalled();
  });

  it("stamps a Solo trial upgrade that ends the trial today", async () => {
    liveSubscription(trialEndSeconds);
    const paidAt = new Date(trialEndSeconds * 1000);
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt,
        billingReason: "subscription_update",
        periodStartSeconds: trialEndSeconds - 34 * 86_400,
        lines: [subscriptionLine(trialEndSeconds)],
      }),
    );
    expect(updates).toEqual([{ firstPaidAt: paidAt }]);
  });

  it("does not overwrite first_paid_at on a later trial-end subscription_update", async () => {
    liveSubscription(trialEndSeconds);
    billingRow.value.firstPaidAt = firstPaid;
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: laterPaid,
        billingReason: "subscription_update",
        lines: [subscriptionLine(trialEndSeconds)],
      }),
    );
    expect(updates).toEqual([]);
  });

  it("stamps the first paid cycle after a trial", async () => {
    liveSubscription(trialEndSeconds);
    const paidAt = new Date(trialEndSeconds * 1000);
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt,
        billingReason: "subscription_cycle",
        periodStartSeconds: trialEndSeconds - 34 * 86_400,
        lines: [subscriptionLine(trialEndSeconds)],
      }),
    );
    expect(updates).toEqual([{ firstPaidAt: paidAt }]);
  });

  it("does not stamp a zero-amount invoice", async () => {
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: firstPaid,
        amountPaidCents: 0,
        billingReason: "subscription_create",
      }),
    );
    expect(updates).toEqual([]);

    liveSubscription(trialEndSeconds);
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: firstPaid,
        amountPaidCents: 0,
        billingReason: "subscription_cycle",
        lines: [subscriptionLine(trialEndSeconds)],
      }),
    );
    expect(updates).toEqual([]);
  });

  it("does not overwrite first_paid_at on a later subscription_create", async () => {
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: firstPaid,
        billingReason: "subscription_create",
      }),
    );
    expect(updates).toEqual([{ firstPaidAt: firstPaid }]);

    updates.length = 0;
    billingRow.value.firstPaidAt = firstPaid;
    await syncFromInvoicePaid(
      paidInvoice({
        paidAt: laterPaid,
        billingReason: "subscription_create",
      }),
    );
    expect(updates).toEqual([]);
  });

  it("does not move first_paid_at when a later billing patch is applied", async () => {
    billingRow.value.firstPaidAt = firstPaid;
    const periodEnd = new Date("2026-06-01T00:00:00.000Z");
    await applySubscriptionBillingPatch({
      householdId: "hh_1",
      planId: "saas_pro",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_live",
      subscriptionStatus: "active",
      currentPeriodEnd: periodEnd,
      paymentMethod: "stripe",
    });
    expect(updates).toHaveLength(1);
    expect(updates[0]).not.toHaveProperty("firstPaidAt");
    expect(updates[0]?.currentPeriodEnd).toEqual(periodEnd);
  });
});
