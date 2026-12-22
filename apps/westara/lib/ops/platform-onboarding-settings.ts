import "server-only";

import { eq } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { platformOnboardingSettings } from "@/lib/db/platform-schema";
import {
  emptyPlatformOnboardingSettings,
  normalizePlatformOnboardingSettings,
  PLATFORM_ONBOARDING_SETTINGS_ID,
  type PlatformOnboardingSettingsPublic,
} from "@/lib/ops/platform-onboarding-settings-shared";

export type PlatformOnboardingSettings = PlatformOnboardingSettingsPublic;

const CACHE_TTL_MS = 30_000;

type CacheEntry = {
  settings: PlatformOnboardingSettings;
  expiresAt: number;
};

let cache: CacheEntry | null = null;

export function invalidatePlatformOnboardingSettingsCache(): void {
  cache = null;
}

function defaults(): PlatformOnboardingSettings {
  return emptyPlatformOnboardingSettings();
}

export async function getPlatformOnboardingSettings(): Promise<PlatformOnboardingSettings> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) {
    return cache.settings;
  }

  try {
    const settings = await withOwnerDb(async (db) => {
      const [row] = await db
        .select({
          starterShells: platformOnboardingSettings.starterShells,
          matchFocus: platformOnboardingSettings.matchFocus,
          updatedAt: platformOnboardingSettings.updatedAt,
          updatedBy: platformOnboardingSettings.updatedBy,
        })
        .from(platformOnboardingSettings)
        .where(
          eq(platformOnboardingSettings.id, PLATFORM_ONBOARDING_SETTINGS_ID),
        )
        .limit(1);

      if (!row) return defaults();

      const policy = normalizePlatformOnboardingSettings({
        starterShells: row.starterShells,
        matchFocus: row.matchFocus,
      });

      return {
        ...policy,
        updatedAt: row.updatedAt?.toISOString() ?? null,
        updatedBy: row.updatedBy ?? null,
        source: "db" as const,
      };
    });

    cache = { settings, expiresAt: now + CACHE_TTL_MS };
    return settings;
  } catch (error) {
    console.error("[platform-onboarding-settings] read failed", error);
    const settings = defaults();
    cache = { settings, expiresAt: now + 3_000 };
    return settings;
  }
}

export async function setPlatformOnboardingSettings(
  input: {
    starterShells: unknown;
    matchFocus: unknown;
  },
  actorUserId: string,
): Promise<PlatformOnboardingSettings> {
  const policy = normalizePlatformOnboardingSettings(input);
  const now = new Date();

  await withOwnerDb(async (db) => {
    await db
      .insert(platformOnboardingSettings)
      .values({
        id: PLATFORM_ONBOARDING_SETTINGS_ID,
        starterShells: policy.starterShells,
        matchFocus: policy.matchFocus,
        updatedAt: now,
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: platformOnboardingSettings.id,
        set: {
          starterShells: policy.starterShells,
          matchFocus: policy.matchFocus,
          updatedAt: now,
          updatedBy: actorUserId,
        },
      });
  });

  invalidatePlatformOnboardingSettingsCache();
  return getPlatformOnboardingSettings();
}
