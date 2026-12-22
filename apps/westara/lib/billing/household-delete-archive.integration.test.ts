import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { HOUSEHOLD_BILLING_ARCHIVE_REASON } from "@/lib/billing/household-billing-archive-shared";
import { withOwnerDb } from "@/lib/db";
import { householdBillingArchive } from "@/lib/db/billing-archive-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { householdMembers, households } from "@/lib/db/schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import { deleteHousehold } from "@/lib/household/member-actions";
import { searchOpsArchivedTenants } from "@/lib/ops/tenant-billing-archive";
import {
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("household delete billing archive", () => {
  const userIds: string[] = [];
  const archiveIds: string[] = [];
  const previousStripeAccountMode = process.env.STRIPE_ACCOUNT_MODE;

  beforeAll(() => {
    // searchOpsArchivedTenants resolves an explicit account mode.
    process.env.STRIPE_ACCOUNT_MODE = "sandbox";
  });

  afterAll(async () => {
    try {
      if (archiveIds.length > 0) {
        await withOwnerDb(async (db) => {
          for (const archiveId of archiveIds) {
            await db
              .delete(householdBillingArchive)
              .where(eq(householdBillingArchive.id, archiveId));
          }
        });
      }
      for (const userId of userIds) {
        await deleteTestUser(userId);
      }
    } finally {
      if (previousStripeAccountMode === undefined) {
        delete process.env.STRIPE_ACCOUNT_MODE;
      } else {
        process.env.STRIPE_ACCOUNT_MODE = previousStripeAccountMode;
      }
    }
  });

  it("archives billing with owner_email before household purge", async () => {
    const captain = await registerEphemeralCaptain("hh-delete-archive");
    userIds.push(captain.id);
    // Disband requires multi-member (solo shells are blocked server-side).
    const partner = await registerEphemeralCaptain("hh-delete-archive-partner");
    userIds.push(partner.id);

    const household = await ensurePersonalHousehold(
      captain.id,
      "Vitest Archive Household",
    );

    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: partner.id,
        role: "member",
      });
      await db
        .update(householdBilling)
        .set({
          stripeCustomerId: "cus_vitest_archive_hh",
          subscriptionStatus: "active",
        })
        .where(eq(householdBilling.householdId, household.id));
    });

    await deleteHousehold({
      actorUserId: captain.id,
      householdId: household.id,
      confirmName: household.name,
    });

    const [archiveRow] = await withOwnerDb(async (db) =>
      db
        .select({
          id: householdBillingArchive.id,
          householdId: householdBillingArchive.householdId,
          ownerEmail: householdBillingArchive.ownerEmail,
          stripeCustomerId: householdBillingArchive.stripeCustomerId,
          archiveReason: householdBillingArchive.archiveReason,
        })
        .from(householdBillingArchive)
        .where(eq(householdBillingArchive.householdId, household.id))
        .limit(1),
    );

    expect(archiveRow).toBeDefined();
    archiveIds.push(archiveRow.id);
    expect(archiveRow.ownerEmail).toBe(captain.email);
    expect(archiveRow.stripeCustomerId).toBe("cus_vitest_archive_hh");
    expect(archiveRow.archiveReason).toBe(
      HOUSEHOLD_BILLING_ARCHIVE_REASON.householdDeleted,
    );

    const [householdRow] = await withOwnerDb(async (db) =>
      db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.id, household.id))
        .limit(1),
    );
    expect(householdRow).toBeUndefined();

    const archivedSearch = await searchOpsArchivedTenants(captain.email);
    expect(archivedSearch.some((row) => row.householdId === household.id)).toBe(
      true,
    );
  });
});
