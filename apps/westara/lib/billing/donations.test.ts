import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionsCreate = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    checkout: { sessions: { create: sessionsCreate } },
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
  assertSovereignDonationsEnabled: vi.fn(),
}));

vi.mock("@/lib/billing/config", () => ({
  getAppBaseUrl: () => "https://app.example.test",
  getBtcDonationAddress: () => null,
  getLightningDonationUri: () => null,
  getLiquidDonationAddress: () => null,
  isDonationBillingEnabled: () => true,
  isSovereignDonationsAvailable: () => true,
  isStripeConfigured: () => true,
}));

vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: async () => "en",
}));

vi.mock("@/lib/entitlements/household", () => ({
  getPrimaryHouseholdForUser: vi.fn(async () => ({
    id: "hh_1",
    role: "owner",
    name: "Test",
  })),
}));

vi.mock("@/lib/db", () => ({
  withServiceDb: vi.fn(async () => [{ stripeCustomerId: null }]),
  withUserDb: vi.fn(async () => undefined),
}));

import {
  createDonationCheckoutSession,
  DonationError,
} from "@/lib/billing/donations";

describe("createDonationCheckoutSession", () => {
  beforeEach(() => {
    sessionsCreate.mockReset();
    sessionsCreate.mockResolvedValue({
      id: "cs_test_d",
      url: "https://checkout.stripe.test/cs_test_d",
    });
  });

  it.each([
    ["one_time", "payment", 2_500],
    ["recurring", "subscription", 500],
  ] as const)(
    "charges the amount the supporter chose for %s",
    async (kind, mode, amountCents) => {
      const result = await createDonationCheckoutSession(
        "user_1",
        kind,
        amountCents,
      );
      expect(result.url).toBe("https://checkout.stripe.test/cs_test_d");
      const params = sessionsCreate.mock
        .calls[0]?.[0] as Stripe.Checkout.SessionCreateParams;
      expect(params.mode).toBe(mode);
      expect(params.line_items?.[0]?.price_data?.unit_amount).toBe(amountCents);
      expect(params.line_items?.[0]?.price_data?.currency).toBe("eur");
      expect(params.line_items?.[0]?.price).toBeUndefined();
      expect(params.metadata?.amount_cents).toBe(String(amountCents));
      const submit = params.custom_text?.submit;
      const message =
        submit && typeof submit === "object" ? submit.message : "";
      expect(message).toContain("You chose");
      expect(params.managed_payments).toEqual({ enabled: false });
      expect(params.adaptive_pricing).toEqual({ enabled: false });
      if (kind === "recurring") {
        expect(params.line_items?.[0]?.price_data?.recurring?.interval).toBe(
          "month",
        );
      }
    },
  );

  it("refuses an amount outside the published range", async () => {
    await expect(
      createDonationCheckoutSession("user_1", "one_time", 100),
    ).rejects.toBeInstanceOf(DonationError);
    expect(sessionsCreate).not.toHaveBeenCalled();
  });
});
