/**
 * WS3 Household Invite DB integration tests:
 * - Signup with a valid pending invite preserves the invitee's personal
 *   signup trial (`signup_trial_used_at = null`, `plan_id = saas_free`).
 * - Signup with an expired invite receives the normal 34-day Solo trial.
 * - Accepting an invite is idempotent (no duplicate membership, no error on
 *   repeat accept) and marks onboarding + setup checklist complete so the
 *   invitee does not get double onboarding on top of HouseholdWelcomeDialog.
 *
 * Skips when DATABASE_URL is unset. Synthetic users only.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/deployment/mode", async (original) => ({
  ...(await original<typeof import("@/lib/deployment/mode")>()),
  isSaaS: () => true,
  isSovereign: () => false,
}));

import { bootstrapNewCaptainAccount } from "@/lib/auth/bootstrap-new-captain-account";
import { registerCaptainAccount } from "@/lib/auth/credentials";
import { withServiceDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import {
  householdBilling,
  householdInvites,
  householdMembers,
  households,
} from "@/lib/db/schema";
import {
  acceptHouseholdInvite,
  hasLivePendingHouseholdInviteForEmail,
  isInviteAlreadyAcceptedByUser,
} from "@/lib/household/invites";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DAY = 24 * 60 * 60 * 1000;

function sha256(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

describe.skipIf(!hasDb)(
  "WS3 household invite signup trial & acceptance",
  () => {
    const createdUserIds: string[] = [];
    const createdHouseholdIds: string[] = [];

    async function createSyntheticUser(email: string): Promise<string> {
      const [row] = await withServiceDb((db) =>
        db
          .insert(users)
          .values({
            email,
            name: "Synthetic Captain",
            emailVerified: new Date(),
          })
          .returning({ id: users.id }),
      );
      if (!row) throw new Error("failed to create synthetic user");
      createdUserIds.push(row.id);
      return row.id;
    }

    async function createFamilyOwnerWithHousehold(tag: string) {
      const email = `vitest-ws3-owner-${tag}-${randomUUID().slice(0, 8)}@example.com`;
      const userId = await createSyntheticUser(email);
      await bootstrapNewCaptainAccount(userId, { email, displayName: "Owner" });
      const [hh] = await withServiceDb((db) =>
        db
          .select({ id: households.id })
          .from(households)
          .where(eq(households.ownerId, userId))
          .limit(1),
      );
      if (!hh) throw new Error("expected owner household");
      createdHouseholdIds.push(hh.id);
      // Upgrade owner household to saas_family so member seats allow invites.
      await withServiceDb((db) =>
        db
          .update(householdBilling)
          .set({ planId: "saas_family", billingMode: "comped" })
          .where(eq(householdBilling.householdId, hh.id)),
      );
      return { userId, householdId: hh.id };
    }

    async function insertInvite(input: {
      householdId: string;
      invitedBy: string;
      email: string;
      expiresAt: Date;
    }): Promise<string> {
      const token = randomBytes(32).toString("hex");
      await withServiceDb((db) =>
        db.insert(householdInvites).values({
          householdId: input.householdId,
          email: input.email.toLowerCase(),
          role: "member",
          tokenHash: sha256(token),
          invitedBy: input.invitedBy,
          expiresAt: input.expiresAt,
        }),
      );
      return token;
    }

    afterAll(async () => {
      if (createdUserIds.length === 0 && createdHouseholdIds.length === 0)
        return;
      await withServiceDb(async (db) => {
        if (createdUserIds.length > 0) {
          const owned = await db
            .select({ id: households.id })
            .from(households)
            .where(inArray(households.ownerId, createdUserIds));
          for (const h of owned) {
            if (!createdHouseholdIds.includes(h.id)) {
              createdHouseholdIds.push(h.id);
            }
          }
        }
        if (createdHouseholdIds.length > 0) {
          await db
            .delete(householdInvites)
            .where(inArray(householdInvites.householdId, createdHouseholdIds));
          await db
            .delete(householdMembers)
            .where(inArray(householdMembers.householdId, createdHouseholdIds));
          await db
            .delete(householdBilling)
            .where(inArray(householdBilling.householdId, createdHouseholdIds));
          await db
            .delete(households)
            .where(inArray(households.id, createdHouseholdIds));
        }
        if (createdUserIds.length > 0) {
          await db
            .delete(userSettings)
            .where(inArray(userSettings.userId, createdUserIds));
          await db.delete(profiles).where(inArray(profiles.id, createdUserIds));
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      });
    });

    it("preserves personal signupTrialUsedAt=null for a valid invite signup, accepts idempotently, and marks onboarding complete", async () => {
      const owner = await createFamilyOwnerWithHousehold("valid");
      const inviteeEmail = `vitest-ws3-invitee-${randomUUID().slice(0, 8)}@example.com`;
      const token = await insertInvite({
        householdId: owner.householdId,
        invitedBy: owner.userId,
        email: inviteeEmail,
        expiresAt: new Date(Date.now() + 7 * DAY),
      });

      expect(await hasLivePendingHouseholdInviteForEmail(inviteeEmail)).toBe(
        true,
      );

      // Simulate email-link createUser bootstrap flow (checks live pending invite).
      const inviteeId = await createSyntheticUser(inviteeEmail);
      const skipSignupTrial =
        await hasLivePendingHouseholdInviteForEmail(inviteeEmail);
      await bootstrapNewCaptainAccount(inviteeId, {
        email: inviteeEmail,
        displayName: "Invitee",
        skipSignupTrial,
      });

      // Verify personal bootstrap household did NOT burn the 34-day Solo trial.
      const [personalBilling] = await withServiceDb((db) =>
        db
          .select({
            planId: householdBilling.planId,
            billingMode: householdBilling.billingMode,
            subscriptionStatus: householdBilling.subscriptionStatus,
            signupTrialUsedAt: householdBilling.signupTrialUsedAt,
            compedUntil: householdBilling.compedUntil,
          })
          .from(households)
          .innerJoin(
            householdBilling,
            eq(householdBilling.householdId, households.id),
          )
          .where(eq(households.ownerId, inviteeId))
          .limit(1),
      );
      expect(personalBilling).toBeDefined();
      expect(personalBilling?.planId).toBe("saas_free");
      expect(personalBilling?.billingMode).toBe("none");
      expect(personalBilling?.subscriptionStatus).toBeNull();
      expect(personalBilling?.signupTrialUsedAt).toBeNull();
      expect(personalBilling?.compedUntil).toBeNull();

      // First accept joins shared household and stamps onboarding + setup dismissed.
      const first = await acceptHouseholdInvite({
        userId: inviteeId,
        userEmail: inviteeEmail,
        token,
      });
      expect(first.householdId).toBe(owner.householdId);

      // Second accept is idempotent (no error, still exactly one membership row).
      const second = await acceptHouseholdInvite({
        userId: inviteeId,
        userEmail: inviteeEmail,
        token,
      });
      expect(second).toEqual(first);

      const memberships = await withServiceDb((db) =>
        db
          .select({ userId: householdMembers.userId })
          .from(householdMembers)
          .where(
            and(
              eq(householdMembers.householdId, owner.householdId),
              eq(householdMembers.userId, inviteeId),
            ),
          ),
      );
      expect(memberships).toHaveLength(1);

      // Already-accepted check returns true for invitee, false for another user.
      expect(await isInviteAlreadyAcceptedByUser(token, inviteeId)).toBe(true);
      expect(await isInviteAlreadyAcceptedByUser(token, owner.userId)).toBe(
        false,
      );

      // Invitee's onboarding and setup card are marked complete (no double onboarding).
      const [profileRow] = await withServiceDb((db) =>
        db
          .select({ onboardingCompletedAt: profiles.onboardingCompletedAt })
          .from(profiles)
          .where(eq(profiles.id, inviteeId))
          .limit(1),
      );
      const [settingsRow] = await withServiceDb((db) =>
        db
          .select({ setupDismissedAt: userSettings.setupDismissedAt })
          .from(userSettings)
          .where(eq(userSettings.userId, inviteeId))
          .limit(1),
      );
      expect(profileRow?.onboardingCompletedAt).not.toBeNull();
      expect(settingsRow?.setupDismissedAt).not.toBeNull();
    });

    it("grants the normal 34-day Solo trial when the invite is expired", async () => {
      const owner = await createFamilyOwnerWithHousehold("expired");
      const inviteeEmail = `vitest-ws3-expired-${randomUUID().slice(0, 8)}@example.com`;
      const expiredToken = await insertInvite({
        householdId: owner.householdId,
        invitedBy: owner.userId,
        email: inviteeEmail,
        expiresAt: new Date(Date.now() - DAY),
      });

      expect(
        await hasLivePendingHouseholdInviteForEmail(inviteeEmail, expiredToken),
      ).toBe(false);

      const created = await registerCaptainAccount({
        email: inviteeEmail,
        password: "TestPassword!2026#",
        displayName: "Expired Invitee",
        householdInviteToken: expiredToken,
      });
      createdUserIds.push(created.id);

      const [personalBilling] = await withServiceDb((db) =>
        db
          .select({
            planId: householdBilling.planId,
            billingMode: householdBilling.billingMode,
            subscriptionStatus: householdBilling.subscriptionStatus,
            signupTrialUsedAt: householdBilling.signupTrialUsedAt,
            compedUntil: householdBilling.compedUntil,
          })
          .from(households)
          .innerJoin(
            householdBilling,
            eq(householdBilling.householdId, households.id),
          )
          .where(eq(households.ownerId, created.id))
          .limit(1),
      );
      expect(personalBilling).toBeDefined();
      expect(personalBilling?.planId).not.toBe("saas_free");
      expect(personalBilling?.subscriptionStatus).toBe("trial");
      expect(personalBilling?.signupTrialUsedAt).not.toBeNull();
      expect(personalBilling?.compedUntil).not.toBeNull();
    });
  },
);
