import { describe, expect, it } from "vitest";

import {
  billingRailsReadiness,
  buildBtcpayInvoiceUrl,
  buildBtcpayOpsTips,
  buildStripeOpsTips,
  formatOpsBooleanFlag,
  formatOpsBtcpayAmountLabel,
  maskStripePriceId,
  type OpsBillingIntegrationReport,
  type OpsBtcpayIntegrationSlice,
  pickStripeNextAction,
} from "@/lib/ops/billing-integration-shared";

describe("maskStripePriceId", () => {
  it("masks long price ids", () => {
    expect(maskStripePriceId("price_1234567890abcdef")).toBe("price_12…cdef");
  });

  it("returns null for empty values", () => {
    expect(maskStripePriceId(null)).toBeNull();
    expect(maskStripePriceId("  ")).toBeNull();
  });
});

describe("formatOpsBooleanFlag", () => {
  it("formats enabled/disabled labels", () => {
    expect(formatOpsBooleanFlag(true)).toBe("Enabled");
    expect(formatOpsBooleanFlag(false)).toBe("Disabled");
  });
});

describe("formatOpsBtcpayAmountLabel", () => {
  it("formats euros", () => {
    expect(formatOpsBtcpayAmountLabel(12.99)).toBe("12.99 EUR");
    expect(formatOpsBtcpayAmountLabel(null)).toBeNull();
  });
});

describe("billingRailsReadiness", () => {
  it("reports dual rails when both ready", () => {
    const r = billingRailsReadiness({
      subscriptionsEnabled: true,
      stripeConfigured: true,
      stripeWebhookConfigured: true,
      btcpayConfigured: true,
      btcpayWebhookConfigured: true,
      btcpayAmountsConfigured: true,
    });
    expect(r.anyRailReady).toBe(true);
    expect(r.detail).toContain("Card");
    expect(r.detail).toContain("Bitcoin");
  });

  it("warns when no rail ready", () => {
    const r = billingRailsReadiness({
      subscriptionsEnabled: true,
      stripeConfigured: false,
      stripeWebhookConfigured: false,
      btcpayConfigured: false,
      btcpayWebhookConfigured: false,
      btcpayAmountsConfigured: false,
    });
    expect(r.anyRailReady).toBe(false);
    expect(r.detail).toBe("No payment rail ready");
  });
});

describe("buildBtcpayInvoiceUrl", () => {
  it("builds store invoice path", () => {
    expect(buildBtcpayInvoiceUrl("https://btcpay.example.com/", "inv_1")).toBe(
      "https://btcpay.example.com/invoices/inv_1",
    );
    expect(buildBtcpayInvoiceUrl(null, "inv_1")).toBeNull();
  });
});

function stripeReport(
  overrides: Partial<OpsBillingIntegrationReport> = {},
): OpsBillingIntegrationReport {
  return {
    generatedAt: "2026-09-14T12:00:00.000Z",
    deploymentMode: "saas",
    stripeAccountMode: "live",
    stripeSecretClass: "live",
    canSwitchStripeMode: false,
    stripeConfigured: true,
    stripeTestMode: false,
    subscriptionsEnabled: true,
    donationStripeEnabled: false,
    webhookSecretConfigured: true,
    webhookEndpointUrl: "https://app.westara.io/api/billing/webhook",
    saasTrialDays: 34,
    saasPrices: [
      { label: "Solo", configured: true, priceIdMasked: "price_12…cdef" },
    ],
    donationPrices: [],
    lastWebhookProcessedAt: "2026-09-14T11:00:00.000Z",
    lastWebhookEventType: "checkout.session.completed",
    dashboardLinks: [],
    btcpay: {
      configured: false,
      enabled: true,
      baseUrlConfigured: false,
      storeIdConfigured: false,
      apiKeyConfigured: false,
      webhookSecretConfigured: false,
      webhookEndpointUrl: "",
      storeDashboardUrl: null,
      periodDays: 365,
      renewalLeadDays: 14,
      amounts: [],
      lastWebhookProcessedAt: null,
      lastWebhookEventType: null,
      openInvoiceCount: 0,
    },
    ...overrides,
  };
}

function btcpaySlice(
  overrides: Partial<OpsBtcpayIntegrationSlice> = {},
): OpsBtcpayIntegrationSlice {
  return {
    configured: true,
    enabled: true,
    baseUrlConfigured: true,
    storeIdConfigured: true,
    apiKeyConfigured: true,
    webhookSecretConfigured: true,
    webhookEndpointUrl: "https://app.westara.io/api/billing/btcpay/webhook",
    storeDashboardUrl: "https://pay.westara.io",
    periodDays: 365,
    renewalLeadDays: 14,
    amounts: [
      { label: "Solo", configured: true, amountLabel: "12.00 EUR" },
      { label: "Family", configured: true, amountLabel: "18.00 EUR" },
    ],
    lastWebhookProcessedAt: "2026-09-14T11:00:00.000Z",
    lastWebhookEventType: "InvoiceSettled",
    openInvoiceCount: 0,
    ...overrides,
  };
}

describe("buildBtcpayOpsTips", () => {
  it("stays quiet when the rail is off", () => {
    expect(
      buildBtcpayOpsTips(
        btcpaySlice({
          enabled: false,
          configured: false,
          baseUrlConfigured: false,
          webhookSecretConfigured: false,
          amounts: [],
        }),
      ),
    ).toEqual([]);
  });

  it("ranks missing checkout secrets ahead of the webhook secret", () => {
    const tips = buildBtcpayOpsTips(
      btcpaySlice({
        configured: false,
        baseUrlConfigured: false,
        storeIdConfigured: false,
        apiKeyConfigured: false,
        webhookSecretConfigured: false,
        lastWebhookProcessedAt: null,
      }),
    );
    expect(pickStripeNextAction(tips)?.id).toBe("btcpay-secrets-missing");
    expect(tips.map((tip) => tip.id)).toEqual([
      "btcpay-secrets-missing",
      "btcpay-webhook-missing",
    ]);
  });

  it("warns when list EUR or the first webhook is still missing", () => {
    expect(
      buildBtcpayOpsTips(
        btcpaySlice({
          amounts: [
            { label: "Solo", configured: false, amountLabel: null },
            { label: "Family", configured: true, amountLabel: "18.00 EUR" },
          ],
        }),
      ).map((tip) => tip.id),
    ).toEqual(["btcpay-amounts-missing"]);

    expect(
      buildBtcpayOpsTips(btcpaySlice({ lastWebhookProcessedAt: null })).map(
        (tip) => tip.id,
      ),
    ).toEqual(["btcpay-no-webhook-yet"]);
  });

  it("is quiet when the rail is wired and a webhook has landed", () => {
    expect(buildBtcpayOpsTips(btcpaySlice())).toEqual([]);
  });
});

describe("buildStripeOpsTips", () => {
  it("is quiet when card rail is wired and a webhook has landed", () => {
    expect(pickStripeNextAction(buildStripeOpsTips(stripeReport()))).toBeNull();
  });

  it("ranks missing keys as next when subscriptions are on", () => {
    const tips = buildStripeOpsTips(
      stripeReport({ stripeConfigured: false, webhookSecretConfigured: false }),
    );
    expect(pickStripeNextAction(tips)?.id).toBe("stripe-keys-missing");
  });

  it("names a test secret on live mode without calling the mode sandbox", () => {
    const tips = buildStripeOpsTips(
      stripeReport({ stripeSecretClass: "test", stripeTestMode: true }),
    );
    expect(tips.map((tip) => tip.id)).toEqual(["stripe-live-holds-test-key"]);
    expect(tips[0]?.title).toBe("Live mode is using a test key");
    expect(tips[0]?.detail).toContain("The mode is live.");
  });

  it("warns when sandbox is selected and the sandbox secret is a test key", () => {
    const tips = buildStripeOpsTips(
      stripeReport({
        stripeAccountMode: "sandbox",
        stripeSecretClass: "test",
        stripeTestMode: true,
      }),
    );
    expect(tips.map((tip) => tip.id)).toEqual(["stripe-sandbox-selected"]);
    expect(tips[0]?.title).not.toContain("test mode");
  });

  it("treats a live secret on sandbox as the next action", () => {
    const tips = buildStripeOpsTips(
      stripeReport({
        stripeAccountMode: "sandbox",
        stripeSecretClass: "live",
        stripeTestMode: false,
      }),
    );
    expect(pickStripeNextAction(tips)?.id).toBe(
      "stripe-sandbox-holds-live-key",
    );
  });
});
