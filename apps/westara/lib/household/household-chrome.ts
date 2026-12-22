import "server-only";

import { eq } from "drizzle-orm";

import { withUserDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { HouseholdAccessError } from "@/lib/household/access";
import {
  appendHouseholdWelcomeDismissed,
  buildHouseholdChromeSnapshot,
  type HouseholdChromeSnapshot,
  normalizeHouseholdWelcomeDismissed,
} from "@/lib/household/household-chrome-shared";
import { countHouseholdMembers } from "@/lib/household/members";

export type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";

async function loadWelcomeDismissed(userId: string): Promise<string[]> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        dismissed: userSettings.householdWelcomeDismissed,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return normalizeHouseholdWelcomeDismissed(row?.dismissed);
  });
}

export async function getHouseholdChrome(
  userId: string,
): Promise<HouseholdChromeSnapshot | null> {
  const household = await getHouseholdForDataScope(userId);
  if (!household) return null;

  const [memberCount, dismissedIds] = await Promise.all([
    countHouseholdMembers(household.id),
    loadWelcomeDismissed(userId),
  ]);

  return buildHouseholdChromeSnapshot({
    householdId: household.id,
    householdName: household.name,
    actorRole: household.role,
    ownerId: household.ownerId,
    actorUserId: userId,
    memberCount,
    dismissedIds,
  });
}

export async function dismissHouseholdWelcome(
  userId: string,
  householdId: string,
): Promise<void> {
  const household = await getHouseholdForDataScope(userId);
  if (!household || household.id !== householdId) {
    throw new HouseholdAccessError(
      "NOT_FOUND",
      "Household not found or access denied.",
    );
  }

  await withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        dismissed: userSettings.householdWelcomeDismissed,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    const next = appendHouseholdWelcomeDismissed(
      normalizeHouseholdWelcomeDismissed(row?.dismissed),
      householdId,
    );

    await db
      .insert(userSettings)
      .values({
        userId,
        householdWelcomeDismissed: next,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          householdWelcomeDismissed: next,
          updatedAt: new Date(),
        },
      });
  });
}
