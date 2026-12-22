import "server-only";

import { eq, sql } from "drizzle-orm";

import { withUserDb } from "@/lib/db";
import { holdings } from "@/lib/db/domain-schema";

export type PortfolioSummary = {
  totalAum: number;
  positionCount: number;
};

/** Aggregate live AUM from holdings for the Captain's Bar. */
export async function getPortfolioSummary(
  userId: string,
): Promise<PortfolioSummary> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        totalAum: sql<string>`coalesce(sum(${holdings.marketValue}), 0)`,
        positionCount: sql<number>`count(*)::int`,
      })
      .from(holdings)
      .where(eq(holdings.userId, userId));

    return {
      totalAum: Number(row?.totalAum ?? 0),
      positionCount: row?.positionCount ?? 0,
    };
  });
}
