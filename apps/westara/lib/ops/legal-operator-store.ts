import "server-only";

import {
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  LEGAL_OPERATOR_CACHE_TTL_MS,
  LEGAL_OPERATOR_FALLBACK_TTL_MS,
  legalOperatorToStorage,
  type MarketingLegalOperator,
  parseStoredLegalOperator,
} from "@captain/marketing-shared";
import { eq } from "drizzle-orm";
import { withOwnerDb } from "@/lib/db";
import { platformLegalOperator } from "@/lib/db/platform-schema";

export const PLATFORM_LEGAL_OPERATOR_ID = "default";

export type LegalOperatorSource = "ops" | "defaults";

export type ResolvedLegalOperator = {
  operator: MarketingLegalOperator;
  source: LegalOperatorSource;
  updatedAt: string | null;
  updatedBy: string | null;
  /** True when the DB read failed and catalog defaults were served instead. */
  fallback?: boolean;
};

type CacheEntry = {
  resolved: ResolvedLegalOperator;
  expiresAt: number;
};

let cache: CacheEntry | null = null;

export function invalidateLegalOperatorCache(): void {
  cache = null;
}

/**
 * Cheap shared marker: the row's `updated_at`, checked on every cache hit so a
 * save on another instance is seen at once. Returns undefined when the probe itself fails (caller keeps its cache).
 */
async function probeStoredUpdatedAt(): Promise<string | null | undefined> {
  try {
    return await withOwnerDb(async (db) => {
      const [row] = await db
        .select({ updatedAt: platformLegalOperator.updatedAt })
        .from(platformLegalOperator)
        .where(eq(platformLegalOperator.id, PLATFORM_LEGAL_OPERATOR_ID))
        .limit(1);
      return row?.updatedAt?.toISOString() ?? null;
    });
  } catch {
    return undefined;
  }
}

function catalogDefault(): ResolvedLegalOperator {
  return {
    operator: DEFAULT_MARKETING_LEGAL_OPERATOR,
    source: "defaults",
    updatedAt: null,
    updatedBy: null,
  };
}

/**
 * Identity rarely changes and is cleared on save in this instance, so a long
 * TTL keeps public reads (marketing footer/Imprint via /api/legal/operator)
 * from querying Neon every minute. `fresh` skips the cache for the Ops editor
 * and throws on a DB error instead of returning catalog defaults, so the
 * editor can't mistake "DB down" for "no row" and save defaults over a real
 * identity (it also leaves a good cache entry in place).
 *
 * Other instances never see this instance's invalidation, so every cache hit
 * (except a cached DB-failure fallback) compares the row's `updated_at` with
 * the cached one (one tiny select) and reloads fully on a mismatch. If the
 * probe itself fails, the cached entry is served.
 */
export async function getResolvedLegalOperator(
  options: { fresh?: boolean } = {},
): Promise<ResolvedLegalOperator> {
  const now = Date.now();
  if (!options.fresh && cache && cache.expiresAt > now) {
    if (cache.resolved.fallback) return cache.resolved;
    const marker = await probeStoredUpdatedAt();
    if (marker === undefined || marker === cache.resolved.updatedAt) {
      return cache.resolved;
    }
  }

  try {
    const resolved = await withOwnerDb(async (db) => {
      const [row] = await db
        .select({
          payload: platformLegalOperator.payload,
          updatedAt: platformLegalOperator.updatedAt,
          updatedBy: platformLegalOperator.updatedBy,
        })
        .from(platformLegalOperator)
        .where(eq(platformLegalOperator.id, PLATFORM_LEGAL_OPERATOR_ID))
        .limit(1);

      const stored = parseStoredLegalOperator(row?.payload);
      if (!stored) return catalogDefault();

      return {
        operator: stored,
        source: "ops" as const,
        updatedAt: row?.updatedAt?.toISOString() ?? null,
        updatedBy: row?.updatedBy ?? null,
      };
    });

    cache = { resolved, expiresAt: now + LEGAL_OPERATOR_CACHE_TTL_MS };
    return resolved;
  } catch (error) {
    if (options.fresh) throw error;
    const fallback: ResolvedLegalOperator = {
      ...catalogDefault(),
      fallback: true,
    };
    cache = {
      resolved: fallback,
      expiresAt: now + LEGAL_OPERATOR_FALLBACK_TTL_MS,
    };
    return fallback;
  }
}

export async function setLegalOperator(
  operator: MarketingLegalOperator,
  actorUserId: string,
): Promise<ResolvedLegalOperator> {
  const payload = legalOperatorToStorage(operator);
  const now = new Date();

  await withOwnerDb(async (db) => {
    await db
      .insert(platformLegalOperator)
      .values({
        id: PLATFORM_LEGAL_OPERATOR_ID,
        payload,
        updatedAt: now,
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: platformLegalOperator.id,
        set: {
          payload,
          updatedAt: now,
          updatedBy: actorUserId,
        },
      });
  });

  invalidateLegalOperatorCache();
  return {
    operator,
    source: "ops",
    updatedAt: now.toISOString(),
    updatedBy: actorUserId,
  };
}
