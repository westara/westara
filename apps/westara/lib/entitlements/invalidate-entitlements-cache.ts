import "server-only";

import { eq } from "drizzle-orm";

import { withServiceDb } from "@/lib/db";
import { householdMembers, households } from "@/lib/db/schema";

type RevalidateTagFn = (
  tag: string,
  profile?: "max" | "default" | { expire?: number },
) => void;

/** Bust short-lived `unstable_cache` entries for the given captains. */
export async function revalidateEntitlementsForUsers(
  userIds: readonly string[],
): Promise<void> {
  if (userIds.length === 0) return;

  try {
    const { revalidateTag } = (await import("next/cache")) as unknown as {
      revalidateTag: RevalidateTagFn;
    };
    for (const userId of userIds) {
      revalidateTag(`entitlements-${userId}`, { expire: 0 });
    }
  } catch {
    // Cache bust is best-effort outside Next request contexts (scripts/tests).
  }
}

/**
 * Bust short-lived `unstable_cache` entries for household members after billing
 * changes. Uses immediate expire so Checkout success does not show Free for ~60s.
 */
export async function revalidateEntitlementsForHousehold(
  householdId: string,
): Promise<void> {
  const userIds = await withServiceDb(async (db) => {
    const [household] = await db
      .select({ ownerId: households.ownerId })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1);

    const members = await db
      .select({ userId: householdMembers.userId })
      .from(householdMembers)
      .where(eq(householdMembers.householdId, householdId));

    const ids = new Set<string>();
    if (household?.ownerId) ids.add(household.ownerId);
    for (const row of members) {
      if (row.userId) ids.add(row.userId);
    }
    return [...ids];
  });

  await revalidateEntitlementsForUsers(userIds);
}
