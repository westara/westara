import "server-only";

import { and, eq } from "drizzle-orm";

import { accounts } from "@/lib/db/domain-schema";
import { withUserDb } from "@/lib/db/with-user";

/** True when this member already has a flagged Portemonnaie account. */
export async function actorHasPortemonnaieAccount(
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId) return false;
  return withUserDb(userId, async (db) => {
    const rows = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.isPortemonnaie, true),
          eq(accounts.isActive, true),
        ),
      )
      .limit(1);
    return rows.length > 0;
  });
}
