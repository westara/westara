import "server-only";

import { and, eq, sql } from "drizzle-orm";

import {
  type AuthFunnelDailyRow,
  type AuthFunnelOutcomeEvent,
  type AuthFunnelPulseSlice,
  authFunnelWindowStartDay,
  buildAuthFunnelPulseSlice,
  clampAuthFunnelLoadDays,
  emptyAuthFunnelPulseSlice,
  isAuthFunnelOutcomeEvent,
  normalizeAuthFunnelLayout,
  utcDayString,
} from "@/lib/analytics/auth-funnel-outcomes-shared";
import { withOwnerDb } from "@/lib/db";
import { authFunnelDaily } from "@/lib/db/platform-schema";
import { logger } from "@/lib/logger";

/**
 * Increment a daily outcome counter. Fire-and-forget safe: never throws to callers.
 * Uses owner connection (no tenant RLS). No PII.
 */
export async function recordAuthFunnelOutcome(
  event: AuthFunnelOutcomeEvent,
  options?: { layout?: string; at?: Date },
): Promise<void> {
  if (!isAuthFunnelOutcomeEvent(event)) return;
  const layout = normalizeAuthFunnelLayout(options?.layout);
  const day = utcDayString(options?.at ?? new Date());

  try {
    await withOwnerDb(async (db) => {
      await db
        .insert(authFunnelDaily)
        .values({ day, event, layout, count: 1 })
        .onConflictDoUpdate({
          target: [
            authFunnelDaily.day,
            authFunnelDaily.event,
            authFunnelDaily.layout,
          ],
          set: {
            count: sql`${authFunnelDaily.count} + 1`,
          },
        });
    });
  } catch (err) {
    logger.warn("auth.funnel.record_failed", {
      event,
      layout,
      day,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Void-and-ignore wrapper for authorize() and hot paths. */
export function recordAuthFunnelOutcomeFireAndForget(
  event: AuthFunnelOutcomeEvent,
  options?: { layout?: string },
): void {
  void recordAuthFunnelOutcome(event, options);
}

/** Load summed outcome counts for the last `days` UTC calendar days (inclusive of today). */
export async function loadAuthFunnelRowsLastDays(
  days: number,
  layout?: string,
  now: Date = new Date(),
): Promise<AuthFunnelDailyRow[]> {
  const windowDays = clampAuthFunnelLoadDays(days);
  const resolvedLayout = normalizeAuthFunnelLayout(layout);
  const sinceDay = authFunnelWindowStartDay(windowDays, now);

  try {
    return await withOwnerDb(async (db) => {
      const rows = await db
        .select({
          event: authFunnelDaily.event,
          count:
            sql<number>`coalesce(sum(${authFunnelDaily.count}), 0)::int`.mapWith(
              Number,
            ),
        })
        .from(authFunnelDaily)
        .where(
          and(
            // Explicit cast: day is Postgres date; sinceDay is YYYY-MM-DD text.
            sql`${authFunnelDaily.day} >= ${sinceDay}::date`,
            eq(authFunnelDaily.layout, resolvedLayout),
          ),
        )
        .groupBy(authFunnelDaily.event);

      return rows.map((r) => ({
        event: r.event,
        count: Number(r.count ?? 0),
      }));
    });
  } catch (err) {
    logger.warn("auth.funnel.load_failed", {
      sinceDay,
      layout: resolvedLayout,
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

export async function loadAuthFunnelPulseSlice(
  days = 7,
  layout?: string,
): Promise<AuthFunnelPulseSlice> {
  const resolvedLayout = normalizeAuthFunnelLayout(layout);
  const rows = await loadAuthFunnelRowsLastDays(days, resolvedLayout);
  if (rows.length === 0) return emptyAuthFunnelPulseSlice(resolvedLayout);
  return buildAuthFunnelPulseSlice(rows, resolvedLayout);
}
