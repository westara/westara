import "server-only";

import { eq } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { platformAiSettings } from "@/lib/db/platform-schema";
import {
  emptyPlatformAiRouting,
  normalizePlatformAiRouting,
  PLATFORM_AI_SETTINGS_ID,
  type PlatformAiRouting,
  type PlatformAiRoutingMeta,
} from "@/lib/ops/platform-ai-routing-shared";

const CACHE_TTL_MS = 15_000;

type CacheEntry = {
  meta: PlatformAiRoutingMeta;
  expiresAt: number;
};

let cache: CacheEntry | null = null;

export function invalidatePlatformAiRoutingCache(): void {
  cache = null;
}

export async function getPlatformAiRoutingMeta(): Promise<PlatformAiRoutingMeta> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) {
    return cache.meta;
  }

  try {
    const meta = await withOwnerDb(async (db) => {
      const [row] = await db
        .select({
          routing: platformAiSettings.routing,
          updatedAt: platformAiSettings.updatedAt,
          updatedBy: platformAiSettings.updatedBy,
        })
        .from(platformAiSettings)
        .where(eq(platformAiSettings.id, PLATFORM_AI_SETTINGS_ID))
        .limit(1);

      if (!row) {
        return {
          routing: emptyPlatformAiRouting(),
          updatedAt: null,
          updatedBy: null,
          source: "defaults" as const,
        };
      }

      return {
        routing: normalizePlatformAiRouting(row.routing),
        updatedAt: row.updatedAt?.toISOString() ?? null,
        updatedBy: row.updatedBy ?? null,
        source: "db" as const,
      };
    });

    cache = { meta, expiresAt: now + CACHE_TTL_MS };
    return meta;
  } catch (error) {
    // Owner/Neon blips must not break every Grok call — fall back to code defaults.
    console.error("[platform-ai-routing] read failed", error);
    const meta: PlatformAiRoutingMeta = {
      routing: emptyPlatformAiRouting(),
      updatedAt: null,
      updatedBy: null,
      source: "defaults",
    };
    cache = { meta, expiresAt: now + 3_000 };
    return meta;
  }
}

export async function getPlatformAiRouting(): Promise<PlatformAiRouting> {
  const meta = await getPlatformAiRoutingMeta();
  return meta.routing;
}

export async function setPlatformAiRouting(
  routing: PlatformAiRouting,
  actorUserId: string,
): Promise<PlatformAiRoutingMeta> {
  const normalized = normalizePlatformAiRouting(routing);

  await withOwnerDb(async (db) => {
    await db
      .insert(platformAiSettings)
      .values({
        id: PLATFORM_AI_SETTINGS_ID,
        routing: normalized,
        updatedAt: new Date(),
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: platformAiSettings.id,
        set: {
          routing: normalized,
          updatedAt: new Date(),
          updatedBy: actorUserId,
        },
      });
  });

  invalidatePlatformAiRoutingCache();
  const meta = await getPlatformAiRoutingMeta();
  return meta;
}
