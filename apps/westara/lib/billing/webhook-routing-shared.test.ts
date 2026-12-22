import { describe, expect, it } from "vitest";

import {
  deploymentFromBillingRow,
  deploymentFromMetadata,
  extractDeploymentFromEventMetadata,
  extractHouseholdIdFromEvent,
  extractStripeIdsFromEvent,
  persistableStripeHouseholdId,
} from "@/lib/billing/webhook-routing-shared";

describe("deploymentFromMetadata", () => {
  it("reads deployment tag", () => {
    expect(deploymentFromMetadata({ deployment: "saas" })).toBe("saas");
    expect(deploymentFromMetadata({ deployment: "sovereign" })).toBe(
      "sovereign",
    );
    expect(deploymentFromMetadata({})).toBeNull();
  });
});

describe("deploymentFromBillingRow", () => {
  it("routes sovereign and SaaS households", () => {
    expect(
      deploymentFromBillingRow({
        householdId: "hh-1",
        planId: "sovereign_full",
      }),
    ).toBe("sovereign");
    expect(
      deploymentFromBillingRow({
        householdId: "hh-2",
        planId: "saas_pro",
      }),
    ).toBe("saas");
  });
});

describe("extractStripeIdsFromEvent", () => {
  it("reads checkout session stripe IDs", () => {
    const ids = extractStripeIdsFromEvent({
      id: "evt_1",
      type: "checkout.session.completed",
      data: {
        object: {
          customer: "cus_123",
          subscription: "sub_456",
        },
      },
    } as never);

    expect(ids).toEqual({
      customerId: "cus_123",
      subscriptionId: "sub_456",
    });
  });

  it("reads subscription event stripe IDs", () => {
    const ids = extractStripeIdsFromEvent({
      id: "evt_2",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_789",
          customer: "cus_abc",
        },
      },
    } as never);

    expect(ids).toEqual({
      customerId: "cus_abc",
      subscriptionId: "sub_789",
    });
  });
});

describe("extractHouseholdIdFromEvent", () => {
  it("reads household_id from the event object", () => {
    expect(
      extractHouseholdIdFromEvent({
        id: "evt_h",
        type: "customer.subscription.deleted",
        data: {
          object: { metadata: { household_id: "hh-9" } },
        },
      } as never),
    ).toBe("hh-9");
  });

  it("keeps only a uuid household id for the stripe event row", () => {
    expect(persistableStripeHouseholdId("hh-9")).toBeNull();
    expect(
      persistableStripeHouseholdId("11111111-1111-4111-8111-111111111111"),
    ).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("reads household_id from invoice subscription metadata", () => {
    expect(
      extractHouseholdIdFromEvent({
        id: "evt_i",
        type: "invoice.paid",
        data: {
          object: {
            metadata: {},
            parent: {
              subscription_details: {
                metadata: { household_id: "hh-invoice" },
              },
            },
          },
        },
      } as never),
    ).toBe("hh-invoice");
  });
});

describe("extractDeploymentFromEventMetadata", () => {
  it("prefers checkout session metadata", () => {
    const deployment = extractDeploymentFromEventMetadata({
      id: "evt_3",
      type: "checkout.session.completed",
      data: {
        object: {
          metadata: { deployment: "saas" },
        },
      },
    } as never);

    expect(deployment).toBe("saas");
  });

  it("reads invoice subscription_details metadata", () => {
    const deployment = extractDeploymentFromEventMetadata({
      id: "evt_4",
      type: "invoice.payment_failed",
      data: {
        object: {
          metadata: {},
          parent: {
            subscription_details: {
              metadata: { deployment: "saas" },
            },
          },
        },
      },
    } as never);

    expect(deployment).toBe("saas");
  });
});
