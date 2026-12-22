import "server-only";

import { and, eq, inArray, lt, sql } from "drizzle-orm";

import {
  OVERVIEW_FACT_HIDE_MS,
  OVERVIEW_STATE_PRUNE_DAYS,
  type OverviewFactState,
} from "@/lib/captain/ai/overview-insights-state-shared";
import { withUserDb } from "@/lib/db";
import { overviewInsightStates } from "@/lib/db/domain-schema";

/**
 * Per-user state for Übersicht facts (P3). Every query runs through
 * `withUserDb`, so RLS keeps each person to their own rows. Ids and
 * timestamps only.
 */

type Db = Parameters<Parameters<typeof withUserDb>[1]>[0];

function toState(row: {
  factId: string;
  firstSeenAt: Date | null;
  movedAt: Date | null;
  hiddenUntil: Date | null;
}): OverviewFactState {
  return {
    factId: row.factId,
    firstSeenAt: row.firstSeenAt?.toISOString() ?? null,
    movedAt: row.movedAt?.toISOString() ?? null,
    hiddenUntil: row.hiddenUntil?.toISOString() ?? null,
  };
}

export async function loadOverviewFactStates(
  userId: string,
  scopeKey: string,
  factIds: readonly string[],
): Promise<OverviewFactState[]> {
  if (factIds.length === 0) return [];
  return withUserDb(userId, async (db) => {
    const rows = await db
      .select({
        factId: overviewInsightStates.factId,
        firstSeenAt: overviewInsightStates.firstSeenAt,
        movedAt: overviewInsightStates.movedAt,
        hiddenUntil: overviewInsightStates.hiddenUntil,
      })
      .from(overviewInsightStates)
      .where(
        and(
          eq(overviewInsightStates.userId, userId),
          eq(overviewInsightStates.scopeKey, scopeKey),
          inArray(overviewInsightStates.factId, [...factIds]),
        ),
      );
    return rows.map(toState);
  });
}

/** Cheap prune on write: this user's rows untouched for 60 days. */
async function pruneOverviewFactStates(db: Db, userId: string, now: Date) {
  const cutoff = new Date(
    now.getTime() - OVERVIEW_STATE_PRUNE_DAYS * 24 * 60 * 60 * 1000,
  );
  await db
    .delete(overviewInsightStates)
    .where(
      and(
        eq(overviewInsightStates.userId, userId),
        lt(overviewInsightStates.updatedAt, cutoff),
      ),
    );
}

export type OverviewStateWrite =
  | { action: "seen"; factIds: readonly string[] }
  | { action: "move"; factIds: readonly string[] }
  | { action: "hide"; factIds: readonly string[] };

/**
 * seen: sets first_seen_at once · move: sets moved_at once ·
 * hide: hidden_until = now + 14 days. Returns the stored rows.
 */
export async function writeOverviewFactStates(
  userId: string,
  scopeKey: string,
  write: OverviewStateWrite,
  now: Date = new Date(),
): Promise<OverviewFactState[]> {
  const ids = [...new Set(write.factIds)];
  if (ids.length === 0) return [];
  return withUserDb(userId, async (db) => {
    await pruneOverviewFactStates(db, userId, now);
    const hiddenUntil = new Date(now.getTime() + OVERVIEW_FACT_HIDE_MS);
    for (const factId of ids) {
      const values = {
        userId,
        scopeKey,
        factId,
        firstSeenAt: now,
        movedAt: write.action === "move" ? now : null,
        hiddenUntil: write.action === "hide" ? hiddenUntil : null,
        updatedAt: now,
      };
      const set =
        write.action === "seen"
          ? { updatedAt: now }
          : write.action === "move"
            ? {
                movedAt: sql`coalesce(${overviewInsightStates.movedAt}, ${now})`,
                updatedAt: now,
              }
            : { hiddenUntil, updatedAt: now };
      await db
        .insert(overviewInsightStates)
        .values(values)
        .onConflictDoUpdate({
          target: [
            overviewInsightStates.userId,
            overviewInsightStates.scopeKey,
            overviewInsightStates.factId,
          ],
          set,
        });
    }
    const rows = await db
      .select({
        factId: overviewInsightStates.factId,
        firstSeenAt: overviewInsightStates.firstSeenAt,
        movedAt: overviewInsightStates.movedAt,
        hiddenUntil: overviewInsightStates.hiddenUntil,
      })
      .from(overviewInsightStates)
      .where(
        and(
          eq(overviewInsightStates.userId, userId),
          eq(overviewInsightStates.scopeKey, scopeKey),
          inArray(overviewInsightStates.factId, ids),
        ),
      );
    return rows.map(toState);
  });
}
