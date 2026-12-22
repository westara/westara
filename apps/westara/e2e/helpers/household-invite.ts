import { createHash, randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { householdInvites } from "@/lib/db/schema";

/** E2E helper — inserts a pending invite with a known token (bypasses email). */
export async function createE2eHouseholdInvite(input: {
  householdId: string;
  ownerUserId: string;
  email: string;
  role?: "admin" | "member" | "viewer";
}): Promise<{ token: string }> {
  const token = randomBytes(32).toString("hex");
  const email = input.email.trim().toLowerCase();
  const role = input.role ?? "member";

  await withOwnerDb(async (db) => {
    await db.insert(householdInvites).values({
      householdId: input.householdId,
      email,
      role,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      invitedBy: input.ownerUserId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
  });

  return { token };
}

/** E2E helper — bumps household to Family so invite accept passes SaaS quota. */
export async function grantE2eHouseholdFamilyPlan(
  householdId: string,
): Promise<void> {
  await withOwnerDb(async (db) => {
    await db
      .update(householdBilling)
      .set({
        planId: "saas_family",
        billingMode: "comped",
        subscriptionStatus: "comped",
        updatedAt: new Date(),
      })
      .where(eq(householdBilling.householdId, householdId));
  });
}

/** Resolve owner user id from household overview API response. */
export function householdIdFromOverview(body: {
  overview?: { id: string; ownerId: string };
}): { householdId: string; ownerId: string } | null {
  const overview = body.overview;
  if (!overview?.id || !overview.ownerId) return null;
  return { householdId: overview.id, ownerId: overview.ownerId };
}
