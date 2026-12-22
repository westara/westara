import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StripeModeNotConfiguredError } from "@/lib/billing/stripe-mode-shared";

const withServiceDbMock = vi.fn();
const claimInserted = vi.hoisted(() => ({ value: true }));
const processedIds = vi.hoisted(() => new Set<string>());
const releaseCalls = vi.hoisted(() => [] as string[]);
const billingConfig = vi.hoisted(() => ({
  donation: false,
  subscription: true,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    withServiceDbMock(fn),
}));

vi.mock("@/lib/billing/config", () => ({
  isDonationBillingEnabled: () => billingConfig.donation,
  isSubscriptionBillingEnabled: () => billingConfig.subscription,
  getStripeWebhookSecret: () => "whsec_test",
}));

const readStripeAccountMode = vi.hoisted(() =>
  vi.fn((): "live" | "sandbox" => "live"),
);
const webhookSecrets = vi.hoisted(() => ({
  live: "whsec_test" as string | null,
  sandbox: null as string | null,
}));
const reloadPlatformRuntimeSettingsFromDatabase = vi.hoisted(() =>
  vi.fn(async () => ({})),
);

vi.mock("@/lib/billing/stripe-mode", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/billing/stripe-mode-shared")
  >("@/lib/billing/stripe-mode-shared");
  return {
    ...actual,
    readStripeAccountMode,
    resolveStripeAccountMode: async () => "live" as const,
    readStripeModeWebhookSecrets: () => ({
      live: webhookSecrets.live,
      sandbox: webhookSecrets.sandbox,
    }),
  };
});

vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: vi.fn(async () => ({
    flags: {},
    billing: {},
    btcWatch: {},
  })),
  reloadPlatformRuntimeSettingsFromDatabase,
  withPlatformPolicy: vi.fn(async (fn: () => unknown) => fn()),
}));

vi.mock("@/lib/billing/donations", () => ({
  recordDonationEventFromCheckout: vi.fn(),
}));

const constructEventMock = vi.hoisted(() => vi.fn());
const subscriptionsRetrieve = vi.hoisted(() => vi.fn());
const claimInFlight = vi.hoisted(() => ({ value: false }));
const markedDone = vi.hoisted(() => [] as unknown[]);

const reportException = vi.hoisted(() => vi.fn());
const reportWarning = vi.hoisted(() => vi.fn());
vi.mock("@/lib/observability/report-exception", () => ({
  reportException,
  reportWarning,
}));

vi.mock("@/lib/billing/stripe-client", async () => {
  const { default: StripeSdk } =
    await vi.importActual<typeof import("stripe")>("stripe");
  return {
    getStripeClient: () => ({
      webhooks: { constructEvent: constructEventMock },
      subscriptions: { retrieve: subscriptionsRetrieve },
    }),
    runWithStripeAccountMode: async (
      _mode: unknown,
      fn: () => Promise<unknown>,
    ) => fn(),
    isStripeSignatureVerificationError: (error: unknown) =>
      error instanceof StripeSdk.errors.StripeSignatureVerificationError,
  };
});

vi.mock("@/lib/billing/subscription-sync", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/billing/subscription-sync")
  >("@/lib/billing/subscription-sync");
  return {
    ...actual,
    findHouseholdBillingByStripeIds: vi.fn(async () => null),
    syncFromCheckoutSession: vi.fn(async () => ({ applied: true })),
    syncFromSubscription: vi.fn(async () => ({ applied: true })),
    syncFromInvoicePaymentFailed: vi.fn(async () => ({ applied: true })),
    syncFromInvoicePaid: vi.fn(async () => ({ applied: true })),
  };
});

vi.mock("@/lib/billing/supporter-sync", () => ({
  clearRecurringSupporterStatus: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

const sendInvoiceReceiptEmail = vi.hoisted(() =>
  vi.fn(async () => ({ sent: true as const })),
);
vi.mock("@/lib/billing/invoice-receipt-email", () => ({
  sendInvoiceReceiptEmail,
}));

function mockDb() {
  return {
    select: (fields: Record<string, unknown>) => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            if ("status" in fields) {
              return [{ status: claimInFlight.value ? "processing" : "done" }];
            }
            return processedIds.size > 0 ? [{ id: [...processedIds][0] }] : [];
          },
        }),
      }),
    }),
    insert: () => ({
      values: () => ({
        onConflictDoUpdate: () => ({
          returning: async () =>
            claimInserted.value ? [{ id: "evt_claimed" }] : [],
        }),
      }),
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: async () => {
          markedDone.push(values);
        },
      }),
    }),
    delete: () => ({
      where: async () => {
        releaseCalls.push("released");
      },
    }),
  };
}

function saasCheckoutEvent(id: string): Stripe.Event {
  return {
    id,
    type: "checkout.session.completed",
    data: {
      object: {
        mode: "subscription",
        metadata: { deployment: "saas", household_id: "hh-1" },
        customer: "cus_1",
        subscription: "sub_1",
      },
    },
  } as unknown as Stripe.Event;
}

describe("handleStripeWebhookEvent idempotency", () => {
  beforeEach(() => {
    processedIds.clear();
    releaseCalls.length = 0;
    claimInserted.value = true;
    claimInFlight.value = false;
    markedDone.length = 0;
    subscriptionsRetrieve.mockReset();
    subscriptionsRetrieve.mockImplementation(async (id: string) => ({
      id,
      status: "active",
      metadata: { deployment: "saas" },
    }));
    billingConfig.donation = false;
    billingConfig.subscription = true;
    reportException.mockReset();
    reportWarning.mockReset();
    withServiceDbMock.mockImplementation(async (fn) => fn(mockDb()));
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("skips already-processed events without claiming again", async () => {
    processedIds.add("evt_done");
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );
    const { syncFromCheckoutSession } = await import(
      "@/lib/billing/subscription-sync"
    );

    await handleStripeWebhookEvent(saasCheckoutEvent("evt_done"));

    expect(syncFromCheckoutSession).not.toHaveBeenCalled();
    expect(releaseCalls).toHaveLength(0);
  });

  it("does not mark unroutable events as processed", async () => {
    billingConfig.donation = true;
    billingConfig.subscription = true;

    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );
    const { logger } = await import("@/lib/logger");

    await handleStripeWebhookEvent({
      id: "evt_unknown",
      type: "billing_portal.session.created",
      data: { object: { metadata: {} } },
    } as unknown as Stripe.Event);

    expect(logger.error).toHaveBeenCalledWith(
      "stripe.webhook.unroutable",
      expect.objectContaining({ eventId: "evt_unknown" }),
    );
    expect(processedIds.size).toBe(0);
    expect(releaseCalls).toHaveLength(0);
  });

  it("does not claim saas-tagged events when subscriptions are disabled", async () => {
    billingConfig.donation = false;
    billingConfig.subscription = false;

    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );
    const { syncFromCheckoutSession } = await import(
      "@/lib/billing/subscription-sync"
    );
    const { logger } = await import("@/lib/logger");

    await handleStripeWebhookEvent(saasCheckoutEvent("evt_flag_off"));

    expect(logger.error).toHaveBeenCalledWith(
      "stripe.webhook.unroutable",
      expect.objectContaining({ eventId: "evt_flag_off" }),
    );
    expect(syncFromCheckoutSession).not.toHaveBeenCalled();
    expect(releaseCalls).toHaveLength(0);
  });

  it("releases claim when handler throws so Stripe can retry", async () => {
    const { syncFromCheckoutSession } = await import(
      "@/lib/billing/subscription-sync"
    );
    vi.mocked(syncFromCheckoutSession).mockRejectedValueOnce(
      new Error("DB down"),
    );

    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await expect(
      handleStripeWebhookEvent(saasCheckoutEvent("evt_fail")),
    ).rejects.toThrow("DB down");

    expect(releaseCalls).toHaveLength(1);
  });

  it("routes invoice.payment_failed to syncFromInvoicePaymentFailed", async () => {
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );
    const { syncFromInvoicePaymentFailed } = await import(
      "@/lib/billing/subscription-sync"
    );

    await handleStripeWebhookEvent({
      id: "evt_pay_fail",
      type: "invoice.payment_failed",
      data: {
        object: {
          id: "in_1",
          customer: "cus_1",
          subscription: "sub_1",
          metadata: { deployment: "saas" },
        },
      },
    } as unknown as Stripe.Event);

    expect(syncFromInvoicePaymentFailed).toHaveBeenCalled();
    expect(releaseCalls).toHaveLength(0);
  });

  it("routes invoice.paid to syncFromInvoicePaid", async () => {
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );
    const { syncFromInvoicePaid } = await import(
      "@/lib/billing/subscription-sync"
    );

    await handleStripeWebhookEvent({
      id: "evt_pay_ok",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_2",
          customer: "cus_1",
          subscription: "sub_1",
          metadata: { deployment: "saas" },
        },
      },
    } as unknown as Stripe.Event);

    expect(syncFromInvoicePaid).toHaveBeenCalled();
    expect(releaseCalls).toHaveLength(0);
    expect(sendInvoiceReceiptEmail).not.toHaveBeenCalled();
  });

  it("does not send an invoice receipt for a live-mode invoice.paid", async () => {
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await handleStripeWebhookEvent({
      id: "evt_pay_live",
      livemode: true,
      type: "invoice.paid",
      data: {
        object: {
          id: "in_live",
          customer: "cus_1",
          subscription: "sub_1",
          metadata: { deployment: "saas" },
        },
      },
    } as unknown as Stripe.Event);

    expect(sendInvoiceReceiptEmail).not.toHaveBeenCalled();
  });

  it("asks the receipt sender only for a test-mode invoice.paid", async () => {
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await handleStripeWebhookEvent({
      id: "evt_pay_test",
      livemode: false,
      type: "invoice.paid",
      data: {
        object: {
          id: "in_test",
          customer: "cus_1",
          subscription: "sub_1",
          metadata: { deployment: "saas" },
        },
      },
    } as unknown as Stripe.Event);

    expect(sendInvoiceReceiptEmail).toHaveBeenCalledWith(
      expect.objectContaining({ id: "in_test" }),
      { livemode: false },
    );
  });

  it("keeps claim on successful SaaS checkout sync", async () => {
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );
    const { syncFromCheckoutSession } = await import(
      "@/lib/billing/subscription-sync"
    );

    await handleStripeWebhookEvent(saasCheckoutEvent("evt_ok"));

    expect(syncFromCheckoutSession).toHaveBeenCalled();
    expect(releaseCalls).toHaveLength(0);
    expect(markedDone).toEqual([expect.objectContaining({ status: "done" })]);
  });

  it("reuses the subscription fetched by checkout sync", async () => {
    const { syncFromCheckoutSession, syncFromSubscription } = await import(
      "@/lib/billing/subscription-sync"
    );
    const live = { id: "sub_1", status: "active" } as Stripe.Subscription;
    vi.mocked(syncFromCheckoutSession).mockResolvedValueOnce({
      applied: true,
      subscription: live,
    });
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await handleStripeWebhookEvent(saasCheckoutEvent("evt_reuse"));

    expect(subscriptionsRetrieve).not.toHaveBeenCalled();
    expect(syncFromSubscription).toHaveBeenCalledWith(live);
  });

  it("syncs subscription.updated from the live subscription, not the payload", async () => {
    const { syncFromSubscription } = await import(
      "@/lib/billing/subscription-sync"
    );
    subscriptionsRetrieve.mockResolvedValueOnce({
      id: "sub_1",
      status: "past_due",
      metadata: { deployment: "saas" },
    });
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await handleStripeWebhookEvent({
      id: "evt_stale_update",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_1",
          status: "active",
          metadata: { deployment: "saas" },
          customer: "cus_1",
        },
      },
    } as unknown as Stripe.Event);

    expect(subscriptionsRetrieve).toHaveBeenCalledWith("sub_1");
    expect(syncFromSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ status: "past_due" }),
    );
  });

  it("falls back to the payload when a deleted subscription is gone", async () => {
    const { syncFromSubscription } = await import(
      "@/lib/billing/subscription-sync"
    );
    subscriptionsRetrieve.mockRejectedValueOnce(
      Object.assign(new Error("No such subscription"), {
        code: "resource_missing",
      }),
    );
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await handleStripeWebhookEvent({
      id: "evt_deleted_gone",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_gone",
          status: "canceled",
          metadata: { deployment: "saas" },
          customer: "cus_1",
        },
      },
    } as unknown as Stripe.Event);

    expect(syncFromSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ id: "sub_gone", status: "canceled" }),
    );
  });

  it("does not ack when another worker holds a fresh claim", async () => {
    claimInserted.value = false;
    claimInFlight.value = true;
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );
    const { WebhookClaimInFlightError } = await import(
      "@/lib/billing/webhook-idempotency-shared"
    );

    await expect(
      handleStripeWebhookEvent(saasCheckoutEvent("evt_busy")),
    ).rejects.toBeInstanceOf(WebhookClaimInFlightError);
  });

  it("acks when a concurrent worker already finished the event", async () => {
    claimInserted.value = false;
    claimInFlight.value = false;
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );
    const { syncFromCheckoutSession } = await import(
      "@/lib/billing/subscription-sync"
    );

    await handleStripeWebhookEvent(saasCheckoutEvent("evt_raced"));

    expect(syncFromCheckoutSession).not.toHaveBeenCalled();
  });

  it("retries checkout.session.completed when the household row is not committed yet", async () => {
    const { syncFromCheckoutSession, syncFromSubscription } = await import(
      "@/lib/billing/subscription-sync"
    );
    vi.mocked(syncFromCheckoutSession).mockResolvedValueOnce({
      applied: false,
      skipReason: "household_not_found",
    });
    vi.mocked(syncFromSubscription).mockResolvedValueOnce({
      applied: false,
      skipReason: "household_not_found",
    });

    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await expect(
      handleStripeWebhookEvent(saasCheckoutEvent("evt_missing_hh")),
    ).rejects.toThrow(/STRIPE_SYNC_RETRYABLE:household_not_found/);

    expect(releaseCalls).toHaveLength(1);
  });

  it("acks an orphan subscription update without retrying", async () => {
    const { syncFromSubscription } = await import(
      "@/lib/billing/subscription-sync"
    );
    vi.mocked(syncFromSubscription).mockResolvedValueOnce({
      applied: false,
      skipReason: "household_not_found",
    });
    const { logger } = await import("@/lib/logger");
    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await handleStripeWebhookEvent({
      id: "evt_orphan_updated",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_orphan",
          status: "active",
          metadata: { deployment: "saas" },
          customer: "cus_1",
        },
      },
    } as unknown as Stripe.Event);

    expect(releaseCalls).toHaveLength(0);
    expect(markedDone).toEqual([expect.objectContaining({ status: "done" })]);
    expect(logger.warn).toHaveBeenCalledWith(
      "stripe.webhook.saas_sync_skipped",
      expect.objectContaining({
        eventId: "evt_orphan_updated",
        eventType: "customer.subscription.updated",
        skipReason: "household_not_found",
        subscriptionId: "sub_orphan",
      }),
    );
    const payload = vi
      .mocked(logger.warn)
      .mock.calls.find(
        (call) => call[0] === "stripe.webhook.saas_sync_skipped",
      )?.[1] as Record<string, unknown>;
    expect(Object.keys(payload)).not.toEqual(
      expect.arrayContaining(["email", "name", "iban"]),
    );
  });

  it("acks an orphan invoice and does not report it to Sentry", async () => {
    const { syncFromInvoicePaid } = await import(
      "@/lib/billing/subscription-sync"
    );
    vi.mocked(syncFromInvoicePaid).mockResolvedValueOnce({
      applied: false,
      skipReason: "household_not_found",
    });
    const event = {
      id: "evt_orphan_invoice",
      type: "invoice.paid",
      livemode: true,
      data: {
        object: {
          id: "in_orphan",
          metadata: { deployment: "saas" },
          customer: "cus_1",
        },
      },
    };
    constructEventMock.mockReset();
    constructEventMock.mockImplementation(() => event);

    const { POST } = await import("@/app/api/billing/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/billing/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=test" },
        body: "{}",
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true });
    expect(reportException).not.toHaveBeenCalled();
    expect(releaseCalls).toHaveLength(0);
    const { logger } = await import("@/lib/logger");
    expect(logger.warn).toHaveBeenCalledWith(
      "stripe.webhook.saas_sync_skipped",
      expect.objectContaining({
        eventType: "invoice.paid",
        skipReason: "household_not_found",
        invoiceId: "in_orphan",
      }),
    );
  });

  it("acks orphan invoice.payment_failed and alerts Sentry", async () => {
    const { syncFromInvoicePaymentFailed } = await import(
      "@/lib/billing/subscription-sync"
    );
    vi.mocked(syncFromInvoicePaymentFailed).mockResolvedValueOnce({
      applied: false,
      skipReason: "household_not_found",
    });
    const event = {
      id: "evt_orphan_payment_failed",
      type: "invoice.payment_failed",
      livemode: true,
      data: {
        object: {
          id: "in_orphan_failed",
          metadata: { deployment: "saas" },
          customer: "cus_1",
          parent: {
            subscription_details: { subscription: "sub_orphan" },
          },
        },
      },
    };
    constructEventMock.mockReset();
    constructEventMock.mockImplementation(() => event);

    const { POST } = await import("@/app/api/billing/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/billing/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=test" },
        body: "{}",
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true });
    expect(reportException).not.toHaveBeenCalled();
    expect(releaseCalls).toHaveLength(0);
    expect(reportWarning).toHaveBeenCalledWith(
      "billing.stripe_payment_failed_orphan",
      expect.objectContaining({
        route: "billing/webhooks/stripe",
        tags: { alert: "billing.stripe_payment_failed_orphan" },
        extras: expect.objectContaining({
          eventId: "evt_orphan_payment_failed",
          invoiceId: "in_orphan_failed",
          customerId: "cus_1",
          subscriptionId: "sub_orphan",
          livemode: true,
        }),
      }),
    );
    const { logger } = await import("@/lib/logger");
    expect(logger.warn).toHaveBeenCalledWith(
      "stripe.webhook.saas_sync_skipped",
      expect.objectContaining({
        eventType: "invoice.payment_failed",
        skipReason: "household_not_found",
        invoiceId: "in_orphan_failed",
      }),
    );
  });

  it("acks orphan subscription.deleted when household is missing", async () => {
    const { syncFromSubscription } = await import(
      "@/lib/billing/subscription-sync"
    );
    vi.mocked(syncFromSubscription).mockResolvedValueOnce({
      applied: false,
      skipReason: "household_not_found",
    });

    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await handleStripeWebhookEvent({
      id: "evt_orphan_deleted",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_orphan",
          status: "canceled",
          metadata: { deployment: "saas" },
          customer: "cus_1",
        },
      },
    } as unknown as Stripe.Event);

    expect(releaseCalls).toHaveLength(0);
  });

  it("acks (keeps claim) when SaaS sync is intentionally skipped (comped)", async () => {
    const { syncFromSubscription } = await import(
      "@/lib/billing/subscription-sync"
    );
    vi.mocked(syncFromSubscription).mockResolvedValueOnce({
      applied: false,
      skipReason: "comped_protected",
    });

    const { handleStripeWebhookEvent } = await import(
      "@/lib/billing/webhook-handler"
    );

    await handleStripeWebhookEvent({
      id: "evt_comped",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_1",
          status: "canceled",
          metadata: { deployment: "saas" },
          customer: "cus_1",
        },
      },
    } as unknown as Stripe.Event);

    expect(releaseCalls).toHaveLength(0);
  });
});

describe("constructStripeEvent verification errors", () => {
  beforeEach(async () => {
    const { resetStripeWebhookSettingsReloadForTests } = await import(
      "@/lib/billing/webhook-handler"
    );
    resetStripeWebhookSettingsReloadForTests();
    reloadPlatformRuntimeSettingsFromDatabase.mockClear();
  });

  it("maps signature verification failures to WebhookVerificationError", async () => {
    const { default: StripeSdk } =
      await vi.importActual<typeof import("stripe")>("stripe");
    constructEventMock.mockReset();
    constructEventMock.mockImplementation(() => {
      throw new StripeSdk.errors.StripeSignatureVerificationError(
        "t=1,v1=dead",
        "{}",
        { message: "Webhook payload must be provided as a string." },
      );
    });

    const { constructStripeEvent, WebhookVerificationError } = await import(
      "@/lib/billing/webhook-handler"
    );

    await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
      WebhookVerificationError,
    );
    await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
      "STRIPE_SIGNATURE_INVALID",
    );
    expect(reloadPlatformRuntimeSettingsFromDatabase).toHaveBeenCalledTimes(1);

    constructEventMock.mockReset();
  });

  it("does not reload settings on a non-verification error", async () => {
    reloadPlatformRuntimeSettingsFromDatabase.mockClear();
    constructEventMock.mockReset();
    constructEventMock.mockImplementation(() => {
      throw new Error("database unavailable");
    });
    const { constructStripeEvent, WebhookVerificationError } = await import(
      "@/lib/billing/webhook-handler"
    );

    await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
      "database unavailable",
    );
    await expect(
      constructStripeEvent("{}", "t=1,v1=dead"),
    ).rejects.not.toBeInstanceOf(WebhookVerificationError);
    expect(reloadPlatformRuntimeSettingsFromDatabase).not.toHaveBeenCalled();
    constructEventMock.mockReset();
  });

  it("stays a verification error after one uncached reload", async () => {
    const { default: StripeSdk } =
      await vi.importActual<typeof import("stripe")>("stripe");
    let constructs = 0;
    constructEventMock.mockReset();
    constructEventMock.mockImplementation(() => {
      constructs += 1;
      throw new StripeSdk.errors.StripeSignatureVerificationError(
        "t=1,v1=dead",
        "{}",
        { message: "Webhook payload must be provided as a string." },
      );
    });
    const { constructStripeEvent, WebhookVerificationError } = await import(
      "@/lib/billing/webhook-handler"
    );

    const error = await constructStripeEvent("{}", "t=1,v1=dead").catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(WebhookVerificationError);
    expect(error).toMatchObject({ message: "STRIPE_SIGNATURE_INVALID" });
    expect(reloadPlatformRuntimeSettingsFromDatabase).toHaveBeenCalledTimes(1);
    expect(constructs).toBe(2);
    constructEventMock.mockReset();
  });

  it("reloads uncached settings at most once per 10 seconds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-01T00:00:00.000Z"));
    const { default: StripeSdk } =
      await vi.importActual<typeof import("stripe")>("stripe");
    constructEventMock.mockReset();
    constructEventMock.mockImplementation(() => {
      throw new StripeSdk.errors.StripeSignatureVerificationError(
        "t=1,v1=dead",
        "{}",
        { message: "Webhook payload must be provided as a string." },
      );
    });
    try {
      const {
        constructStripeEvent,
        resetStripeWebhookSettingsReloadForTests,
        STRIPE_WEBHOOK_SETTINGS_RELOAD_COOLDOWN_MS,
        WebhookVerificationError,
      } = await import("@/lib/billing/webhook-handler");
      resetStripeWebhookSettingsReloadForTests();
      reloadPlatformRuntimeSettingsFromDatabase.mockClear();

      await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
        WebhookVerificationError,
      );
      await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
        "STRIPE_SIGNATURE_INVALID",
      );
      expect(reloadPlatformRuntimeSettingsFromDatabase).toHaveBeenCalledTimes(
        1,
      );

      vi.setSystemTime(
        new Date(
          Date.now() + STRIPE_WEBHOOK_SETTINGS_RELOAD_COOLDOWN_MS - 1_000,
        ),
      );
      await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
        WebhookVerificationError,
      );
      expect(reloadPlatformRuntimeSettingsFromDatabase).toHaveBeenCalledTimes(
        1,
      );

      vi.setSystemTime(
        new Date(Date.now() + STRIPE_WEBHOOK_SETTINGS_RELOAD_COOLDOWN_MS),
      );
      await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
        "STRIPE_SIGNATURE_INVALID",
      );
      expect(reloadPlatformRuntimeSettingsFromDatabase).toHaveBeenCalledTimes(
        2,
      );
    } finally {
      vi.useRealTimers();
      constructEventMock.mockReset();
    }
  });

  it("reloads the settings row once when the cached mode cannot verify", async () => {
    reloadPlatformRuntimeSettingsFromDatabase.mockClear();
    const modes = ["live", "sandbox"] as const;
    let reads = 0;
    readStripeAccountMode.mockImplementation(() => {
      const mode = modes[Math.min(reads, modes.length - 1)] ?? "sandbox";
      reads += 1;
      return mode;
    });
    webhookSecrets.live = "whsec_live";
    webhookSecrets.sandbox = "whsec_sandbox";
    constructEventMock.mockReset();
    constructEventMock.mockImplementation((_payload, _signature, secret) => {
      if (secret === "whsec_live") {
        return { id: "evt_flip", livemode: false };
      }
      return { id: "evt_flip", livemode: false };
    });

    try {
      const { constructStripeEvent } = await import(
        "@/lib/billing/webhook-handler"
      );
      const result = await constructStripeEvent("{}", "t=1,v1=ok");
      expect(reloadPlatformRuntimeSettingsFromDatabase).toHaveBeenCalledTimes(
        1,
      );
      expect(reads).toBe(2);
      expect(result.mode).toBe("sandbox");
      expect(result.event.id).toBe("evt_flip");
    } finally {
      readStripeAccountMode.mockImplementation(() => "live");
      webhookSecrets.live = "whsec_test";
      webhookSecrets.sandbox = null;
      constructEventMock.mockReset();
    }
  });

  it("maps a missing stripe mode to a verification error", async () => {
    readStripeAccountMode.mockImplementation(() => {
      throw new StripeModeNotConfiguredError();
    });
    try {
      const { constructStripeEvent, WebhookVerificationError } = await import(
        "@/lib/billing/webhook-handler"
      );

      await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
        WebhookVerificationError,
      );
      await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
        "STRIPE_MODE_NOT_CONFIGURED",
      );
    } finally {
      readStripeAccountMode.mockImplementation(() => "live");
    }
  });

  it("does not treat unrelated errors as verification failures", async () => {
    constructEventMock.mockReset();
    constructEventMock.mockImplementation(() => {
      throw new Error("Invalid signature somewhere else");
    });
    const { constructStripeEvent, WebhookVerificationError } = await import(
      "@/lib/billing/webhook-handler"
    );

    await expect(constructStripeEvent("{}", "t=1,v1=dead")).rejects.toThrow(
      "Invalid signature somewhere else",
    );
    await expect(
      constructStripeEvent("{}", "t=1,v1=dead"),
    ).rejects.not.toBeInstanceOf(WebhookVerificationError);
    expect(reloadPlatformRuntimeSettingsFromDatabase).not.toHaveBeenCalled();
    constructEventMock.mockReset();
  });
});
