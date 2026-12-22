import "server-only";

import { desc, eq } from "drizzle-orm";
import { withOwnerDb } from "@/lib/db";
import { householdMembers, households } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

/** One log line when an automatic xAI call is skipped for an Art. 21 objection. */
export const HOUSEHOLD_AI_AUTO_SKIP_EVENT =
  "skipped: household ai_auto_disabled";

type MembershipFlag = {
  disabled: boolean;
  isDemo: boolean;
  ownerId: string;
  joinedAt: Date;
};

/**
 * True when the household this captain's automatic jobs run against
 * has automatic AI turned off.
 *
 * Same book as getHouseholdForDataScope: the newest invited household,
 * otherwise the one they own. A personal shell must not hide an objection
 * on the shared book. Owner connection so cron jobs still see the flag.
 */
export async function isHouseholdAiAutoDisabled(
  userId: string,
): Promise<boolean> {
  const rows = await withOwnerDb((db) =>
    db
      .select({
        disabled: households.aiAutoDisabled,
        isDemo: households.isDemo,
        ownerId: households.ownerId,
        joinedAt: householdMembers.joinedAt,
      })
      .from(householdMembers)
      .innerJoin(households, eq(householdMembers.householdId, households.id))
      .where(eq(householdMembers.userId, userId))
      .orderBy(desc(householdMembers.joinedAt)),
  );
  return dataScopeDisabled(userId, rows);
}

/** Newest invited membership, else the owned household. */
function dataScopeDisabled(
  userId: string,
  rows: readonly MembershipFlag[],
): boolean {
  const ordered = rows.toSorted(
    (a, b) => b.joinedAt.getTime() - a.joinedAt.getTime(),
  );
  const invited = ordered.filter((row) => row.ownerId !== userId);
  const scoped = invited[0] ?? ordered.find((row) => row.ownerId === userId);
  return scoped?.disabled === true || scoped?.isDemo === true;
}

/**
 * Shared gate for automatic (not user-asked) xAI calls.
 * Returns true when the caller must skip the model and keep the non-AI path.
 * A failed read skips too, so an objection is never bypassed by a lookup error.
 */
export async function skipHouseholdAutomaticAi(
  userId: string,
): Promise<boolean> {
  let disabled = false;
  try {
    disabled = await isHouseholdAiAutoDisabled(userId);
  } catch (err) {
    logger.error("household_ai_auto.read_failed", {
      userId,
      message: err instanceof Error ? err.message : String(err),
    });
    return true;
  }
  if (!disabled) return false;
  logger.info(HOUSEHOLD_AI_AUTO_SKIP_EVENT, { userId });
  return true;
}
