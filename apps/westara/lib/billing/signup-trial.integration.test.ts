import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import {
  expireSignupTrialIfNeeded,
  saasHouseholdBillingInsertValues,
} from "@/lib/billing/signup-trial";
import { SIGNUP_TRIAL_BILLING_MODE } from "@/lib/billing/signup-trial-shared";
import { withOwnerDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import { getEntitlementsForHousehold } from "@/lib/entitlements/resolve";
import {
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("signup Solo trial on new household", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("grants Solo trial on create and expires to Free", async () => {
    const captain = await registerEphemeralCaptain("signup-trial");
    userIds.push(captain.id);

    const household = await ensurePersonalHousehold(
      captain.id,
      "Vitest Signup Trial",
    );

    const [row] = await withOwnerDb(async (db) =>
      db
        .select({
          planId: householdBilling.planId,
          billingMode: householdBilling.billingMode,
          subscriptionStatus: householdBilling.subscriptionStatus,
          signupTrialUsedAt: householdBilling.signupTrialUsedAt,
          compedUntil: householdBilling.compedUntil,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, household.id))
        .limit(1),
    );

    const bootstrap = saasHouseholdBillingInsertValues();
    if (bootstrap.billingMode !== SIGNUP_TRIAL_BILLING_MODE) {
      expect(row?.planId).toBe("saas_free");
      return;
    }

    expect(row?.planId).toBe("saas_pro");
    expect(row?.billingMode).toBe("trial");
    expect(row?.subscriptionStatus).toBe("trial");
    expect(row?.signupTrialUsedAt).toBeTruthy();
    expect(row?.compedUntil).toBeTruthy();

    const live = await getEntitlementsForHousehold(household.id, captain.id);
    expect(live.planId).toBe("saas_pro");
    expect(live.billingMode).toBe("trial");
    expect(live.features.bank_open_banking).toBe(true);
    expect(live.trialEndsAt).toBeTruthy();

    await withOwnerDb(async (db) => {
      await db
        .update(householdBilling)
        .set({
          compedUntil: new Date("2020-01-01T00:00:00.000Z"),
        })
        .where(eq(householdBilling.householdId, household.id));
    });

    const expired = await expireSignupTrialIfNeeded(household.id);
    expect(expired.expired).toBe(true);
    expect(expired.planId).toBe("saas_free");

    const after = await getEntitlementsForHousehold(household.id, captain.id);
    expect(after.planId).toBe("saas_free");
    expect(after.billingMode).toBe("none");
    expect(after.features.bank_open_banking).toBe(false);

    const [used] = await withOwnerDb(async (db) =>
      db
        .select({ usedAt: householdBilling.signupTrialUsedAt })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, household.id))
        .limit(1),
    );
    expect(used?.usedAt).toBeTruthy();
  });

  it("does not stamp Free over a paid Solo conversion", async () => {
    const captain = await registerEphemeralCaptain("signup-trial-paid");
    userIds.push(captain.id);

    const household = await ensurePersonalHousehold(
      captain.id,
      "Vitest Signup Trial Paid",
    );

    await withOwnerDb(async (db) => {
      await db
        .update(householdBilling)
        .set({
          planId: "saas_pro",
          billingMode: "subscription",
          subscriptionStatus: "active",
          compedUntil: new Date("2020-01-01T00:00:00.000Z"),
        })
        .where(eq(householdBilling.householdId, household.id));
    });

    const expired = await expireSignupTrialIfNeeded(household.id);
    expect(expired.expired).toBe(false);

    const [row] = await withOwnerDb(async (db) =>
      db
        .select({
          planId: householdBilling.planId,
          billingMode: householdBilling.billingMode,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, household.id))
        .limit(1),
    );
    expect(row?.planId).toBe("saas_pro");
    expect(row?.billingMode).toBe("subscription");
  });

  it("expires an elapsed trial even when plan_id drifted to Free", async () => {
    const captain = await registerEphemeralCaptain("signup-trial-drift");
    userIds.push(captain.id);

    const household = await ensurePersonalHousehold(
      captain.id,
      "Vitest Signup Trial Drift",
    );

    await withOwnerDb(async (db) => {
      await db
        .update(householdBilling)
        .set({
          planId: "saas_free",
          billingMode: SIGNUP_TRIAL_BILLING_MODE,
          compedUntil: new Date("2020-01-01T00:00:00.000Z"),
        })
        .where(eq(householdBilling.householdId, household.id));
    });

    const expired = await expireSignupTrialIfNeeded(household.id);
    expect(expired.expired).toBe(true);
    expect(expired.planId).toBe("saas_free");

    const after = await getEntitlementsForHousehold(household.id, captain.id);
    expect(after.planId).toBe("saas_free");
    expect(after.billingMode).toBe("none");
    expect(after.features.bank_open_banking).toBe(false);
  });
});
