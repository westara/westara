import "server-only";

import { and, eq } from "drizzle-orm";

import { buildInsightsDataFingerprint } from "@/lib/captain/ai/ai-insights-fingerprint";
import type {
  AiInsightScope,
  AiInsightsResult,
} from "@/lib/captain/ai/ai-insights-shared";
import { withUserDb } from "@/lib/db";
import { aiInsightsCache } from "@/lib/db/domain-schema";
import type { CaptainLocale } from "@/lib/i18n/config";
import { DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export async function getCachedAiInsights(
  userId: string,
  scope: AiInsightScope,
  year: number,
  month: number,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): Promise<AiInsightsResult | null> {
  const fingerprint = await buildInsightsDataFingerprint(
    userId,
    scope,
    year,
    month,
    locale,
  );

  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        dataFingerprint: aiInsightsCache.dataFingerprint,
        result: aiInsightsCache.result,
        createdAt: aiInsightsCache.createdAt,
      })
      .from(aiInsightsCache)
      .where(
        and(
          eq(aiInsightsCache.userId, userId),
          eq(aiInsightsCache.scope, scope),
          eq(aiInsightsCache.year, year),
          eq(aiInsightsCache.month, month),
        ),
      )
      .limit(1);

    if (!row?.result) return null;
    if (row.dataFingerprint !== fingerprint) return null;
    if (Date.now() - row.createdAt.getTime() > CACHE_TTL_MS) return null;

    return row.result as AiInsightsResult;
  });
}

export async function setCachedAiInsights(
  userId: string,
  scope: AiInsightScope,
  year: number,
  month: number,
  result: AiInsightsResult,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): Promise<void> {
  const fingerprint = await buildInsightsDataFingerprint(
    userId,
    scope,
    year,
    month,
    locale,
  );

  await withUserDb(userId, async (db) => {
    await db
      .insert(aiInsightsCache)
      .values({
        userId,
        scope,
        year,
        month,
        dataFingerprint: fingerprint,
        result,
      })
      .onConflictDoUpdate({
        target: [
          aiInsightsCache.userId,
          aiInsightsCache.scope,
          aiInsightsCache.year,
          aiInsightsCache.month,
        ],
        set: {
          dataFingerprint: fingerprint,
          result,
          createdAt: new Date(),
        },
      });
  });
}

export async function clearCachedAiInsights(
  userId: string,
  scope: AiInsightScope,
  year: number,
  month: number,
): Promise<void> {
  await withUserDb(userId, async (db) => {
    await db
      .delete(aiInsightsCache)
      .where(
        and(
          eq(aiInsightsCache.userId, userId),
          eq(aiInsightsCache.scope, scope),
          eq(aiInsightsCache.year, year),
          eq(aiInsightsCache.month, month),
        ),
      );
  });
}
