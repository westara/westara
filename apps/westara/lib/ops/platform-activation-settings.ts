import "server-only";

import { eq } from "drizzle-orm";

import {
  clampGettingStartedChromeDays,
  DEFAULT_GETTING_STARTED_CHROME_DAYS,
  effectiveGettingStartedChromeDays,
  type PlatformActivationSettingsPublic,
} from "@/lib/captain/bridge/setup-chrome-shared";
import { withOwnerDb } from "@/lib/db";
import { platformActivationSettings } from "@/lib/db/platform-schema";

export const PLATFORM_ACTIVATION_SETTINGS_ID = "default";

export type PlatformActivationSettings = PlatformActivationSettingsPublic;

const CACHE_TTL_MS = 30_000;

type CacheEntry = {
  settings: PlatformActivationSettings;
  expiresAt: number;
};

let cache: CacheEntry | null = null;

export function invalidatePlatformActivationSettingsCache(): void {
  cache = null;
}

function defaults(): PlatformActivationSettings {
  return {
    gettingStartedChromeDays: DEFAULT_GETTING_STARTED_CHROME_DAYS,
    updatedAt: null,
    updatedBy: null,
    source: "defaults",
  };
}

export async function getPlatformActivationSettings(): Promise<PlatformActivationSettings> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) {
    return cache.settings;
  }

  try {
    const settings = await withOwnerDb(async (db) => {
      const [row] = await db
        .select({
          gettingStartedChromeDays:
            platformActivationSettings.gettingStartedChromeDays,
          updatedAt: platformActivationSettings.updatedAt,
          updatedBy: platformActivationSettings.updatedBy,
        })
        .from(platformActivationSettings)
        .where(
          eq(platformActivationSettings.id, PLATFORM_ACTIVATION_SETTINGS_ID),
        )
        .limit(1);

      if (!row) return defaults();

      const effective = effectiveGettingStartedChromeDays({
        storedDays: row.gettingStartedChromeDays,
        updatedBy: row.updatedBy,
      });
      if (effective.legacySeed) return defaults();

      return {
        gettingStartedChromeDays: effective.gettingStartedChromeDays,
        updatedAt: row.updatedAt?.toISOString() ?? null,
        updatedBy: row.updatedBy ?? null,
        source: "db" as const,
      };
    });

    cache = { settings, expiresAt: now + CACHE_TTL_MS };
    return settings;
  } catch (error) {
    console.error("[platform-activation-settings] read failed", error);
    const settings = defaults();
    cache = { settings, expiresAt: now + 3_000 };
    return settings;
  }
}

export async function getGettingStartedChromeDays(): Promise<number> {
  const s = await getPlatformActivationSettings();
  return s.gettingStartedChromeDays;
}

export async function setGettingStartedChromeDays(
  days: number,
  actorUserId: string,
): Promise<PlatformActivationSettings> {
  const normalized = clampGettingStartedChromeDays(days);
  const now = new Date();

  await withOwnerDb(async (db) => {
    await db
      .insert(platformActivationSettings)
      .values({
        id: PLATFORM_ACTIVATION_SETTINGS_ID,
        gettingStartedChromeDays: normalized,
        updatedAt: now,
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: platformActivationSettings.id,
        set: {
          gettingStartedChromeDays: normalized,
          updatedAt: now,
          updatedBy: actorUserId,
        },
      });
  });

  invalidatePlatformActivationSettingsCache();
  return getPlatformActivationSettings();
}
