import "server-only";

import type { CaptainDb } from "@/lib/db";
import { householdMembershipHistory } from "@/lib/db/schema";

export type ClosedMembershipWindow = {
  householdId: string;
  userId: string;
  joinedAt: Date;
  leftAt: Date;
};

/** Leave cannot predate the join. A same-instant close stays a valid window. */
export function closedMembershipLeftAt(joinedAt: Date, leftAt: Date): Date {
  return leftAt.getTime() < joinedAt.getTime() ? joinedAt : leftAt;
}

export async function insertClosedMembershipWindows(
  db: CaptainDb,
  rows: readonly ClosedMembershipWindow[],
): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(householdMembershipHistory).values(
    rows.map((row) => ({
      householdId: row.householdId,
      userId: row.userId,
      joinedAt: row.joinedAt,
      leftAt: closedMembershipLeftAt(row.joinedAt, row.leftAt),
    })),
  );
}
