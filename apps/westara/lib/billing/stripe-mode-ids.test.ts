import { describe, expect, it } from "vitest";

import {
  isSandboxCheckoutEmailAllowed,
  STRIPE_SANDBOX_CHECKOUT_EMAILS_ENV,
  stripeCustomerIdField,
  stripeIdForMode,
  stripeSubscriptionIdField,
} from "@/lib/billing/stripe-mode-ids";

describe("stripe mode ids", () => {
  it("keeps live and sandbox customers on different columns", () => {
    const row = {
      stripeCustomerId: "cus_live",
      stripeCustomerIdSandbox: "cus_test",
      stripeSubscriptionId: "sub_live",
      stripeSubscriptionIdSandbox: "sub_test",
    };
    expect(stripeCustomerIdField("live")).toBe("stripeCustomerId");
    expect(stripeCustomerIdField("sandbox")).toBe("stripeCustomerIdSandbox");
    expect(stripeSubscriptionIdField("sandbox")).toBe(
      "stripeSubscriptionIdSandbox",
    );
    expect(stripeIdForMode(row, "live", "customer")).toBe("cus_live");
    expect(stripeIdForMode(row, "sandbox", "customer")).toBe("cus_test");
    expect(stripeIdForMode(row, "sandbox", "subscription")).toBe("sub_test");
    expect(
      stripeIdForMode({ stripeCustomerId: "cus_live" }, "sandbox", "customer"),
    ).toBeNull();
  });
});

describe("sandbox checkout allowlist", () => {
  it("allows fixture captains and an explicit email list, and fails closed", () => {
    const empty = {} as NodeJS.ProcessEnv;
    expect(isSandboxCheckoutEmailAllowed("e2e-owner@example.com", empty)).toBe(
      true,
    );
    expect(isSandboxCheckoutEmailAllowed("captain@example.com", empty)).toBe(
      true,
    );
    expect(isSandboxCheckoutEmailAllowed("ada@westara.io", empty)).toBe(false);
    expect(isSandboxCheckoutEmailAllowed(null, empty)).toBe(false);
    expect(
      isSandboxCheckoutEmailAllowed("ada@westara.io", {
        [STRIPE_SANDBOX_CHECKOUT_EMAILS_ENV]: "ada@westara.io, other@x.test",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(true);
    expect(
      isSandboxCheckoutEmailAllowed("stranger@x.test", {
        [STRIPE_SANDBOX_CHECKOUT_EMAILS_ENV]: "",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(false);
  });
});
