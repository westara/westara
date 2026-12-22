import "server-only";

import { count, eq } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { helpArticleVotes } from "@/lib/db/domain-schema";
import { helpPublicVotes } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { isExcludedFromRealMetrics } from "@/lib/ops/fixture-tenant-shared";
import {
  buildHelpUsefulStatsSnapshot,
  emptyHelpUsefulStatsSnapshot,
  type HelpUsefulRawCount,
  type HelpUsefulStatsSnapshot,
} from "@/lib/ops/help-useful-stats-shared";

/**
 * Cross-tenant Help & Learn thumbs for Ops, plus public help-page votes.
 * Owner DB (FORCE RLS bypass). Fixture / e2e example.com tenants excluded.
 * Item ids only — no emails or free text.
 */
export async function getOpsHelpUsefulStats(options?: {
  topLimit?: number;
  now?: Date;
}): Promise<HelpUsefulStatsSnapshot> {
  const now = options?.now ?? new Date();
  let captainRows: HelpUsefulRawCount[];
  try {
    captainRows = await withOwnerDb(async (db) => {
      const rows = await db
        .select({
          itemId: helpArticleVotes.itemId,
          value: helpArticleVotes.value,
          email: users.email,
        })
        .from(helpArticleVotes)
        .innerJoin(users, eq(helpArticleVotes.userId, users.id));

      const folded = new Map<string, number>();
      for (const row of rows) {
        if (
          isExcludedFromRealMetrics(row.email, {
            includeSharedE2eCaptain: true,
          })
        ) {
          continue;
        }
        const key = `${row.itemId}\0${row.value}`;
        folded.set(key, (folded.get(key) ?? 0) + 1);
      }

      const raw: HelpUsefulRawCount[] = [];
      for (const [key, n] of folded) {
        const [itemId, value] = key.split("\0");
        if (!itemId || !value) continue;
        raw.push({ itemId, value, count: n });
      }

      return raw;
    });
  } catch (err) {
    logger.warn("ops.help_useful_stats.failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return emptyHelpUsefulStatsSnapshot(now.toISOString());
  }

  let publicRows: HelpUsefulRawCount[] = [];
  try {
    publicRows = await withOwnerDb(async (db) => {
      const rows = await db
        .select({
          itemId: helpPublicVotes.itemId,
          value: helpPublicVotes.value,
          n: count(),
        })
        .from(helpPublicVotes)
        .groupBy(helpPublicVotes.itemId, helpPublicVotes.value);
      return rows.map((row) => ({
        itemId: row.itemId,
        value: row.value,
        count: Number(row.n),
      }));
    });
  } catch (err) {
    logger.warn("ops.help_public_votes.failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return buildHelpUsefulStatsSnapshot({
    rows: [...captainRows, ...publicRows],
    asOf: now,
    topLimit: options?.topLimit,
  });
}
