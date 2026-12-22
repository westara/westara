import { describe, expect, it } from "vitest";

import { archiveHouseholdBillingBeforeDelete } from "@/lib/billing/archive-household-billing";
import type { CaptainDb } from "@/lib/db";

const HOUSEHOLD = {
  id: "hh_1",
  name: "Ada",
  ownerId: "user_1",
  ownerEmail: "ada@westara.io",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

function billingRow(firstPaidAt: Date | null) {
  return {
    planId: "saas_pro",
    billingMode: "subscription",
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: "sub_1",
    subscriptionStatus: "active",
    currentPeriodEnd: null,
    paymentMethod: "stripe",
    btcpayInvoiceId: null,
    supporterTier: "none",
    supporterSince: null,
    compedUntil: null,
    compedNote: null,
    signupTrialUsedAt: null,
    firstPaidAt,
    updatedAt: new Date("2026-02-01T00:00:00.000Z"),
  };
}

function archiveDb(firstPaidAt: Date | null) {
  const inserts: Record<string, unknown>[] = [];
  let whereCalls = 0;
  const db = {
    select: () => ({
      from: () => ({
        leftJoin: () => ({
          where: () => ({
            limit: async () => [HOUSEHOLD],
          }),
        }),
        where: () => {
          whereCalls += 1;
          const rows =
            whereCalls === 1
              ? []
              : whereCalls === 2
                ? [billingRow(firstPaidAt)]
                : [];
          return Object.assign(Promise.resolve(rows), {
            limit: async () => rows,
          });
        },
      }),
    }),
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        inserts.push(values);
        return Promise.resolve();
      },
    }),
  };
  return { db: db as unknown as CaptainDb, inserts };
}

describe("household billing archive copies first_paid_at", () => {
  it("copies a stored first payment onto the archive row", async () => {
    const firstPaidAt = new Date("2026-01-10T12:00:00.000Z");
    const { db, inserts } = archiveDb(firstPaidAt);
    await archiveHouseholdBillingBeforeDelete(db, HOUSEHOLD.id);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({
      householdId: HOUSEHOLD.id,
      planId: "saas_pro",
      firstPaidAt,
    });
  });

  it("copies null when the paid week is unknown", async () => {
    const { db, inserts } = archiveDb(null);
    await archiveHouseholdBillingBeforeDelete(db, HOUSEHOLD.id);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.firstPaidAt).toBeNull();
  });
});
