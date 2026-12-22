import "server-only";

import { and, eq } from "drizzle-orm";
import { DEFAULT_CAPTAIN_TIMEZONE } from "@/lib/captain/profile/timezone-shared";
import {
  buildAumSnapshotBreakdown,
  parseAumSnapshotBreakdown,
} from "@/lib/captain/reports/aum-snapshot-breakdown-shared";
import { withUserDb } from "@/lib/db";
import { aumSnapshots } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

function todayBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_CAPTAIN_TIMEZONE,
  }).format(new Date());
}

/**
 * Fill cash/invested on today's existing AUM snapshot when the row is still
 * the legacy `{ refreshedAt }` payload. Does not insert a snapshot.
 */
export async function stampTodayAumSnapshotBreakdown(
  userId: string,
  split: {
    cashAum: number;
    investedAum: number;
    positionCount: number;
  },
): Promise<boolean> {
  const snapshotDate = todayBerlin();
  try {
    return await withUserDb(userId, async (db) => {
      const [row] = await db
        .select({
          id: aumSnapshots.id,
          breakdown: aumSnapshots.breakdown,
        })
        .from(aumSnapshots)
        .where(
          and(
            eq(aumSnapshots.userId, userId),
            eq(aumSnapshots.snapshotDate, snapshotDate),
          ),
        )
        .limit(1);
      if (!row) return false;
      if (parseAumSnapshotBreakdown(row.breakdown)) return false;
      await db
        .update(aumSnapshots)
        .set({ breakdown: buildAumSnapshotBreakdown(split) })
        .where(eq(aumSnapshots.id, row.id));
      return true;
    });
  } catch (error) {
    logger.warn("aum.snapshot.stamp_failed", {
      userId,
      snapshotDate,
      error: error instanceof Error ? error.message : "unknown",
    });
    return false;
  }
}
