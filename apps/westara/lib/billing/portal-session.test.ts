import { describe, expect, it, vi } from "vitest";

import {
  openStripeBillingPortalSession,
  PortalSessionError,
} from "@/lib/billing/portal-session";

function stripeFake(input?: {
  create?: (customer: string) => Promise<{ url: string | null }>;
  subscription?: { customer: string | { id: string; deleted?: boolean } };
  subscriptionError?: unknown;
}) {
  const create = vi.fn(async (params: { customer: string }) => {
    if (input?.create) return input.create(params.customer);
    return { url: "https://billing.test/sess" };
  });
  const retrieve = vi.fn(async () => {
    if (input?.subscriptionError) throw input.subscriptionError;
    return { customer: input?.subscription?.customer ?? "cus_repaired" };
  });
  return {
    stripe: {
      billingPortal: { sessions: { create } },
      subscriptions: { retrieve },
    },
    create,
    retrieve,
  };
}

describe("openStripeBillingPortalSession", () => {
  it("returns the portal url for the stored customer", async () => {
    const { stripe, create, retrieve } = stripeFake();
    const result = await openStripeBillingPortalSession({
      stripe,
      customerId: "cus_live",
      returnUrl: "https://app.test/settings/billing",
    });
    expect(result).toEqual({
      url: "https://billing.test/sess",
      customerId: "cus_live",
    });
    expect(create).toHaveBeenCalledWith({
      customer: "cus_live",
      return_url: "https://app.test/settings/billing",
    });
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("repairs a stale customer from the subscription and opens that portal", async () => {
    const { stripe, create } = stripeFake({
      create: async (customer) => {
        if (customer === "cus_stale") {
          throw Object.assign(new Error("No such customer: 'cus_stale'"), {
            code: "resource_missing",
          });
        }
        return { url: "https://billing.test/repaired" };
      },
      subscription: { customer: "cus_real" },
    });
    const result = await openStripeBillingPortalSession({
      stripe,
      customerId: "cus_stale",
      subscriptionId: "sub_real",
      returnUrl: "https://app.test/settings/billing",
    });
    expect(result).toEqual({
      url: "https://billing.test/repaired",
      customerId: "cus_real",
    });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("does not open a portal for a deleted subscription customer", async () => {
    const { stripe, create } = stripeFake({
      create: async () => {
        throw Object.assign(new Error("No such customer: 'cus_dead'"), {
          code: "resource_missing",
        });
      },
      subscription: { customer: { id: "cus_dead", deleted: true } },
    });
    await expect(
      openStripeBillingPortalSession({
        stripe,
        customerId: "cus_stale",
        subscriptionId: "sub_dead",
        returnUrl: "https://app.test/settings/billing",
      }),
    ).rejects.toMatchObject({ code: "PORTAL_CUSTOMER_MISSING" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("does not invent a customer when Stripe has neither id", async () => {
    const { stripe, create } = stripeFake({
      create: async () => {
        throw Object.assign(new Error("No such customer: 'cus_gone'"), {
          code: "resource_missing",
        });
      },
      subscriptionError: Object.assign(new Error("No such subscription"), {
        code: "resource_missing",
      }),
    });
    await expect(
      openStripeBillingPortalSession({
        stripe,
        customerId: "cus_gone",
        subscriptionId: "sub_gone",
        returnUrl: "https://app.test/settings/billing",
      }),
    ).rejects.toMatchObject({ code: "PORTAL_CUSTOMER_MISSING" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("names a missing portal configuration", async () => {
    const { stripe, retrieve } = stripeFake({
      create: async () => {
        throw new Error(
          "No configuration provided, and your live mode default configuration has not been created.",
        );
      },
    });
    await expect(
      openStripeBillingPortalSession({
        stripe,
        customerId: "cus_live",
        subscriptionId: "sub_live",
        returnUrl: "https://app.test/settings/billing",
      }),
    ).rejects.toBeInstanceOf(PortalSessionError);
    await expect(
      openStripeBillingPortalSession({
        stripe,
        customerId: "cus_live",
        returnUrl: "https://app.test/settings/billing",
      }),
    ).rejects.toMatchObject({ code: "PORTAL_NOT_CONFIGURED" });
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("hides other Stripe failures behind PORTAL_UNAVAILABLE and keeps the cause", async () => {
    const boom = new Error("stripe network boom");
    const { stripe } = stripeFake({
      create: async () => {
        throw boom;
      },
    });
    await expect(
      openStripeBillingPortalSession({
        stripe,
        customerId: "cus_live",
        returnUrl: "https://app.test/settings/billing",
      }),
    ).rejects.toMatchObject({
      code: "PORTAL_UNAVAILABLE",
      message: "PORTAL_UNAVAILABLE",
      cause: boom,
    });
  });
});
