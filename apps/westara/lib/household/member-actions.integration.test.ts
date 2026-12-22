import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { withOwnerDb } from "@/lib/db";
import { householdBillingArchive } from "@/lib/db/billing-archive-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { householdMembers } from "@/lib/db/schema";
import {
  ensurePersonalHousehold,
  getHouseholdForDataScope,
} from "@/lib/entitlements/household";
import {
  endHouseholdSharing,
  type HouseholdMemberError,
  leaveHousehold,
  removeHouseholdMember,
} from "@/lib/household/member-actions";
import { getHouseholdOverview } from "@/lib/household/overview";
import {
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)(
  "household leave / remove (collaboration scope)",
  () => {
    const userIds: string[] = [];

    afterAll(async () => {
      for (const userId of userIds) {
        await deleteTestUser(userId);
      }
    });

    async function provisionSharedHousehold() {
      const owner = await registerEphemeralCaptain("hh-collab-owner");
      const invitee = await registerEphemeralCaptain("hh-collab-invitee");
      userIds.push(owner.id, invitee.id);

      const ownerHousehold = await ensurePersonalHousehold(
        owner.id,
        "Vitest Shared HH",
      );
      const inviteeHousehold = await ensurePersonalHousehold(
        invitee.id,
        "Vitest Invitee Solo",
      );

      await withOwnerDb(async (db) => {
        await db.insert(householdMembers).values({
          householdId: ownerHousehold.id,
          userId: invitee.id,
          role: "member",
        });
      });

      return { owner, invitee, ownerHousehold, inviteeHousehold };
    }

    it("points Haushalt overview at the shared household for an onboarded invitee", async () => {
      const { owner, invitee, ownerHousehold, inviteeHousehold } =
        await provisionSharedHousehold();

      const overview = await getHouseholdOverview(invitee.id);
      expect(overview?.id).toBe(ownerHousehold.id);
      expect(overview?.ownerId).toBe(owner.id);
      expect(overview?.actorRole).toBe("member");
      expect(overview?.id).not.toBe(inviteeHousehold.id);

      const ownerOverview = await getHouseholdOverview(owner.id);
      expect(ownerOverview?.id).toBe(ownerHousehold.id);
      expect(ownerOverview?.actorRole).toBe("owner");
    });

    it("lets the invitee leave and fall back to their own household", async () => {
      const { owner, invitee, ownerHousehold, inviteeHousehold } =
        await provisionSharedHousehold();

      await leaveHousehold({
        userId: invitee.id,
        householdId: ownerHousehold.id,
      });

      const scope = await getHouseholdForDataScope(invitee.id);
      expect(scope?.id).toBe(inviteeHousehold.id);
      expect(scope?.ownerId).toBe(invitee.id);
      expect(scope?.role).toBe("owner");

      const overview = await getHouseholdOverview(invitee.id);
      expect(overview?.id).toBe(inviteeHousehold.id);
      expect(overview?.actorRole).toBe("owner");

      const ownerScope = await getHouseholdForDataScope(owner.id);
      expect(ownerScope?.id).toBe(ownerHousehold.id);
    });

    it("lets the owner remove the invitee without touching owner data", async () => {
      const { owner, invitee, ownerHousehold, inviteeHousehold } =
        await provisionSharedHousehold();

      await removeHouseholdMember({
        actorUserId: owner.id,
        householdId: ownerHousehold.id,
        targetUserId: invitee.id,
      });

      const inviteeScope = await getHouseholdForDataScope(invitee.id);
      expect(inviteeScope?.id).toBe(inviteeHousehold.id);
      expect(inviteeScope?.ownerId).toBe(invitee.id);

      const ownerScope = await getHouseholdForDataScope(owner.id);
      expect(ownerScope?.id).toBe(ownerHousehold.id);
    });

    it("blocks the owner from leaving", async () => {
      const { owner, ownerHousehold } = await provisionSharedHousehold();

      await expect(
        leaveHousehold({
          userId: owner.id,
          householdId: ownerHousehold.id,
        }),
      ).rejects.toMatchObject({
        name: "HouseholdMemberError",
        code: "OWNER_PROTECTED",
      } satisfies Partial<HouseholdMemberError>);
    });

    it("creates an owned shell when an invite-first partner leaves", async () => {
      const owner = await registerEphemeralCaptain("hh-invite-first-owner");
      const invitee = await registerEphemeralCaptain("hh-invite-first-invitee");
      userIds.push(owner.id, invitee.id);

      const ownerHousehold = await ensurePersonalHousehold(
        owner.id,
        "Vitest Invite-First HH",
      );
      const inviteeBefore = await getHouseholdForDataScope(invitee.id);
      if (inviteeBefore) {
        expect(inviteeBefore.ownerId).toBe(invitee.id);
        expect(inviteeBefore.id).not.toBe(ownerHousehold.id);
      }

      await withOwnerDb(async (db) => {
        await db.insert(householdMembers).values({
          householdId: ownerHousehold.id,
          userId: invitee.id,
          role: "member",
        });
      });

      await leaveHousehold({
        userId: invitee.id,
        householdId: ownerHousehold.id,
      });

      const scope = await getHouseholdForDataScope(invitee.id);
      expect(scope?.ownerId).toBe(invitee.id);
      expect(scope?.role).toBe("owner");
      expect(scope?.id).not.toBe(ownerHousehold.id);
    });

    it("ends sharing without cancelling billing or deleting the household", async () => {
      const { owner, invitee, ownerHousehold, inviteeHousehold } =
        await provisionSharedHousehold();

      await withOwnerDb(async (db) => {
        await db
          .update(householdBilling)
          .set({
            planId: "saas_family",
            stripeCustomerId: "cus_vitest_end_sharing",
            stripeSubscriptionId: "sub_vitest_end_sharing",
            subscriptionStatus: "active",
          })
          .where(eq(householdBilling.householdId, ownerHousehold.id));
      });

      await endHouseholdSharing({
        actorUserId: owner.id,
        householdId: ownerHousehold.id,
      });

      const inviteeScope = await getHouseholdForDataScope(invitee.id);
      expect(inviteeScope?.id).toBe(inviteeHousehold.id);
      expect(inviteeScope?.ownerId).toBe(invitee.id);

      const ownerScope = await getHouseholdForDataScope(owner.id);
      expect(ownerScope?.id).toBe(ownerHousehold.id);
      expect(ownerScope?.role).toBe("owner");

      const ownerOverview = await getHouseholdOverview(owner.id);
      expect(ownerOverview?.memberCount).toBe(1);

      const [billing] = await withOwnerDb(async (db) =>
        db
          .select({
            planId: householdBilling.planId,
            stripeCustomerId: householdBilling.stripeCustomerId,
            stripeSubscriptionId: householdBilling.stripeSubscriptionId,
            subscriptionStatus: householdBilling.subscriptionStatus,
          })
          .from(householdBilling)
          .where(eq(householdBilling.householdId, ownerHousehold.id))
          .limit(1),
      );
      expect(billing?.planId).toBe("saas_family");
      expect(billing?.stripeCustomerId).toBe("cus_vitest_end_sharing");
      expect(billing?.stripeSubscriptionId).toBe("sub_vitest_end_sharing");
      expect(billing?.subscriptionStatus).toBe("active");

      const [archiveRow] = await withOwnerDb(async (db) =>
        db
          .select({ id: householdBillingArchive.id })
          .from(householdBillingArchive)
          .where(eq(householdBillingArchive.householdId, ownerHousehold.id))
          .limit(1),
      );
      expect(archiveRow).toBeUndefined();
    });

    it("blocks a non-owner from ending sharing", async () => {
      const { invitee, ownerHousehold } = await provisionSharedHousehold();

      await expect(
        endHouseholdSharing({
          actorUserId: invitee.id,
          householdId: ownerHousehold.id,
        }),
      ).rejects.toMatchObject({
        name: "HouseholdMemberError",
        code: "FORBIDDEN",
      } satisfies Partial<HouseholdMemberError>);
    });

    it("blocks ending sharing when there are no seats or invites", async () => {
      const owner = await registerEphemeralCaptain("hh-end-sharing-solo");
      userIds.push(owner.id);
      const household = await ensurePersonalHousehold(
        owner.id,
        "Vitest Solo End Sharing",
      );

      await expect(
        endHouseholdSharing({
          actorUserId: owner.id,
          householdId: household.id,
        }),
      ).rejects.toMatchObject({
        name: "HouseholdMemberError",
        code: "END_SHARING_EMPTY",
      } satisfies Partial<HouseholdMemberError>);
    });
  },
);
