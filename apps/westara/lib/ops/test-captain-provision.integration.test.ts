import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { COMPED_SUBSCRIPTION_STATUS } from "@/lib/billing/comped-plan-shared";
import { withOwnerDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { householdMembers, households } from "@/lib/db/schema";
import { resetDeploymentModeCacheForTests } from "@/lib/deployment/mode";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import { provisionTestCaptain } from "@/lib/ops/test-captain-provision";
import {
  deleteTestUser,
  registerEphemeralCaptain,
  VITEST_TEST_PASSWORD,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("provisionTestCaptain integration", () => {
  const userIds: string[] = [];
  const previousDeploymentMode = process.env.DEPLOYMENT_MODE;
  const previousStripeAccountMode = process.env.STRIPE_ACCOUNT_MODE;

  beforeAll(() => {
    process.env.DEPLOYMENT_MODE = "saas";
    // grantCompedPlan resolves an explicit account mode.
    process.env.STRIPE_ACCOUNT_MODE = "sandbox";
    resetDeploymentModeCacheForTests();
  });

  afterAll(async () => {
    try {
      for (const userId of [...userIds].reverse()) {
        await deleteTestUser(userId);
      }
    } finally {
      if (previousDeploymentMode === undefined) {
        delete process.env.DEPLOYMENT_MODE;
      } else {
        process.env.DEPLOYMENT_MODE = previousDeploymentMode;
      }
      if (previousStripeAccountMode === undefined) {
        delete process.env.STRIPE_ACCOUNT_MODE;
      } else {
        process.env.STRIPE_ACCOUNT_MODE = previousStripeAccountMode;
      }
      resetDeploymentModeCacheForTests();
    }
  });

  it("creates a new captain with owned household, comped plan, and skipped onboarding", async () => {
    const runId = `provision-new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const email = `vitest-${runId}@example.com`;

    const result = await provisionTestCaptain({
      email,
      password: VITEST_TEST_PASSWORD,
      plan: "saas_pro",
      displayName: "Vitest Beta Captain",
      householdName: "Vitest Beta Household",
    });

    userIds.push(result.userId);

    expect(result.created).toBe(true);
    expect(result.email).toBe(email);
    expect(result.planId).toBe("saas_pro");
    expect(result.skipOnboarding).toBe(true);
    expect(result.householdName).toBe("Vitest Beta Household");

    const [householdRow] = await withOwnerDb(async (db) =>
      db
        .select({
          id: households.id,
          ownerId: households.ownerId,
          name: households.name,
        })
        .from(households)
        .where(eq(households.id, result.householdId))
        .limit(1),
    );
    expect(householdRow?.ownerId).toBe(result.userId);
    expect(householdRow?.name).toBe("Vitest Beta Household");

    const [billingRow] = await withOwnerDb(async (db) =>
      db
        .select({
          planId: householdBilling.planId,
          billingMode: householdBilling.billingMode,
          subscriptionStatus: householdBilling.subscriptionStatus,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, result.householdId))
        .limit(1),
    );
    expect(billingRow?.planId).toBe("saas_pro");
    expect(billingRow?.billingMode).toBe("comped");
    expect(billingRow?.subscriptionStatus).toBe(COMPED_SUBSCRIPTION_STATUS);

    const [userRow] = await withOwnerDb(async (db) =>
      db
        .select({ emailVerified: users.emailVerified })
        .from(users)
        .where(eq(users.id, result.userId))
        .limit(1),
    );
    expect(userRow?.emailVerified).toBeTruthy();

    const [profileRow] = await withOwnerDb(async (db) =>
      db
        .select({
          displayName: profiles.displayName,
          onboardingCompletedAt: profiles.onboardingCompletedAt,
        })
        .from(profiles)
        .where(eq(profiles.id, result.userId))
        .limit(1),
    );
    expect(profileRow?.displayName).toBe("Vitest Beta Captain");
    expect(profileRow?.onboardingCompletedAt).toBeTruthy();
  }, 30_000);

  it("provisions comped billing on a new owned household when user is only an invited member", async () => {
    const owner = await registerEphemeralCaptain("provision-owner");
    userIds.push(owner.id);

    const ownerHousehold = await ensurePersonalHousehold(
      owner.id,
      "Vitest Owner Household",
    );

    const invitee = await registerEphemeralCaptain("provision-invitee");
    userIds.push(invitee.id);

    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: ownerHousehold.id,
        userId: invitee.id,
        role: "member",
      });
    });

    const result = await provisionTestCaptain({
      email: invitee.email,
      password: VITEST_TEST_PASSWORD,
      plan: "saas_family",
      householdName: "Vitest Invitee Owned Household",
    });

    expect(result.created).toBe(false);
    expect(result.householdId).not.toBe(ownerHousehold.id);

    const [ownedHousehold] = await withOwnerDb(async (db) =>
      db
        .select({ ownerId: households.ownerId })
        .from(households)
        .where(eq(households.id, result.householdId))
        .limit(1),
    );
    expect(ownedHousehold?.ownerId).toBe(invitee.id);

    const [billingRow] = await withOwnerDb(async (db) =>
      db
        .select({
          planId: householdBilling.planId,
          billingMode: householdBilling.billingMode,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, result.householdId))
        .limit(1),
    );
    expect(billingRow?.planId).toBe("saas_family");
    expect(billingRow?.billingMode).toBe("comped");

    const [ownerBilling] = await withOwnerDb(async (db) =>
      db
        .select({ billingMode: householdBilling.billingMode })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, ownerHousehold.id))
        .limit(1),
    );
    expect(ownerBilling?.billingMode).not.toBe("comped");
  }, 30_000);
});
