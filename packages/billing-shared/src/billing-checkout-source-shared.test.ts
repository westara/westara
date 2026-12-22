import { describe, expect, it } from "vitest";

import {
  BILLING_CHECKOUT_SOURCES,
  normalizeBillingCheckoutSource,
} from "./billing-checkout-source-shared";

describe("normalizeBillingCheckoutSource", () => {
  it("returns unknown for empty / garbage", () => {
    expect(normalizeBillingCheckoutSource(null)).toBe("unknown");
    expect(normalizeBillingCheckoutSource("")).toBe("unknown");
    expect(normalizeBillingCheckoutSource("not-a-source")).toBe("unknown");
  });

  it("normalizes case and trims known sources", () => {
    expect(normalizeBillingCheckoutSource("  Marketing_Site ")).toBe(
      "marketing_site",
    );
    expect(normalizeBillingCheckoutSource("AI_GATE")).toBe("ai_gate");
  });

  it("accepts every catalog entry", () => {
    for (const source of BILLING_CHECKOUT_SOURCES) {
      expect(normalizeBillingCheckoutSource(source)).toBe(source);
    }
  });

  it("includes marketing_site and bridge_household_teaser for GTM deep links", () => {
    expect(BILLING_CHECKOUT_SOURCES).toContain("marketing_site");
    expect(BILLING_CHECKOUT_SOURCES).toContain("bridge_household_teaser");
    expect(BILLING_CHECKOUT_SOURCES).toContain("ops_campaign");
    expect(BILLING_CHECKOUT_SOURCES).toContain("account_menu");
    expect(BILLING_CHECKOUT_SOURCES).toContain("setup_invite_family");
    expect(BILLING_CHECKOUT_SOURCES).toContain("setup_open_banking");
    expect(BILLING_CHECKOUT_SOURCES).toContain("integrations_open_banking");
    expect(BILLING_CHECKOUT_SOURCES).toContain("signup_trial");
  });

  it("accepts reports_gate from the Berichte plan upsell", () => {
    expect(BILLING_CHECKOUT_SOURCES).toContain("reports_gate");
    expect(normalizeBillingCheckoutSource("reports_gate")).toBe("reports_gate");
    expect(normalizeBillingCheckoutSource("  Reports_Gate ")).toBe(
      "reports_gate",
    );
  });

  it("accepts calculators_gate from the Rechner plan upsell", () => {
    expect(normalizeBillingCheckoutSource("calculators_gate")).toBe(
      "calculators_gate",
    );
  });
});
