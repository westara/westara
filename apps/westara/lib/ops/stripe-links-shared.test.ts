import { describe, expect, it } from "vitest";

import {
  buildStripeCustomerDashboardUrl,
  buildStripeDashboardSettingsUrl,
  buildStripeInvoiceDashboardUrl,
  buildStripePaymentDashboardUrl,
  buildStripeSubscriptionDashboardUrl,
  isStripeTestModeFromSecretKey,
  resolvePrimaryStripeDashboardUrl,
  stripeSecretKeyClass,
} from "@/lib/ops/stripe-links-shared";

describe("stripe dashboard urls", () => {
  it("builds live customer links", () => {
    expect(buildStripeCustomerDashboardUrl("cus_abc")).toBe(
      "https://dashboard.stripe.com/customers/cus_abc",
    );
  });

  it("builds test subscription links", () => {
    expect(buildStripeSubscriptionDashboardUrl("sub_abc", true)).toBe(
      "https://dashboard.stripe.com/test/subscriptions/sub_abc",
    );
  });

  it("builds payment intent links", () => {
    expect(buildStripePaymentDashboardUrl("pi_abc", true)).toBe(
      "https://dashboard.stripe.com/test/payments/pi_abc",
    );
  });

  it("builds invoice links", () => {
    expect(buildStripeInvoiceDashboardUrl("in_abc", true)).toBe(
      "https://dashboard.stripe.com/test/invoices/in_abc",
    );
  });

  it("builds dashboard settings links", () => {
    expect(buildStripeDashboardSettingsUrl("webhooks", true)).toBe(
      "https://dashboard.stripe.com/test/webhooks",
    );
  });
});

describe("isStripeTestModeFromSecretKey", () => {
  it("detects test keys and leaves live keys alone", () => {
    expect(isStripeTestModeFromSecretKey("sk_test_x")).toBe(true);
    expect(isStripeTestModeFromSecretKey("rk_test_x")).toBe(true);
    expect(isStripeTestModeFromSecretKey("sk_live_x")).toBe(false);
    expect(isStripeTestModeFromSecretKey("rk_live_x")).toBe(false);
    expect(stripeSecretKeyClass("sk_live_x")).toBe("live");
    expect(stripeSecretKeyClass(null)).toBe("missing");
    expect(stripeSecretKeyClass("not-a-stripe-key")).toBe("unknown");
  });
});

describe("resolvePrimaryStripeDashboardUrl", () => {
  it("prefers subscription over customer", () => {
    expect(
      resolvePrimaryStripeDashboardUrl({
        stripeCustomerId: "cus_1",
        stripeSubscriptionId: "sub_1",
      }),
    ).toEqual({
      href: "https://dashboard.stripe.com/subscriptions/sub_1",
      label: "Subscription in Stripe",
    });
  });

  it("falls back to customer", () => {
    expect(
      resolvePrimaryStripeDashboardUrl({
        stripeCustomerId: "cus_1",
      }),
    ).toEqual({
      href: "https://dashboard.stripe.com/customers/cus_1",
      label: "Customer in Stripe",
    });
  });
});
