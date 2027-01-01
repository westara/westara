import "server-only";

import { and, eq, like } from "drizzle-orm";
import { cache } from "react";
import { AI_AUTO_INSIGHTS_OBJECTION_AUDIT_ACTION } from "@/lib/captain/ai/ai-auto-insights-gate-shared";
import {
  type CaptainFocus,
  normalizeCaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";

import {
  normalizeIlliquidEnabled,
  resolveIlliquidModuleEnabled,
  shouldEnableIlliquidOnFocusChange,
} from "@/lib/captain/core/illiquid-preference-shared";
import type { PricingIntegrationSettings } from "@/lib/captain/integrations/pricing-integration-shared";
import {
  isValidXaiModelId,
  type XaiIntegrationSettings,
  type XaiModelId,
} from "@/lib/captain/integrations/xai-integration-shared";
import { withEnsuredUserSettingsWrite } from "@/lib/captain/profile/ensure-captain-profile";
import type { MomentumWeights } from "@/lib/captain/radar/momentum-indicators";
import { DEFAULT_MOMENTUM_WEIGHTS } from "@/lib/captain/radar/momentum-indicators";
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
} from "@/lib/crypto/integration-secrets";
import { withUserDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import { aiInsightsCache, auditLog } from "@/lib/db/domain-schema";
import { userHasFeature } from "@/lib/entitlements/access";
import {
  type CaptainLocale,
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

export type CaptainTheme = "dark" | "light" | "system";

function normalizeTheme(value: string | null | undefined): CaptainTheme {
  if (value === "light" || value === "system" || value === "dark") return value;
  // Missing / legacy / invalid → system (follow OS; unknown media → light).
  // The column used to default to `dark`. New rows are `system`. Paint follows
  // this browser, not a stored default.
  return "system";
}

export async function getUserTheme(userId: string): Promise<CaptainTheme> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ theme: userSettings.theme })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    return normalizeTheme(row?.theme);
  });
}

export async function setUserTheme(
  userId: string,
  theme: CaptainTheme,
): Promise<void> {
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    await db
      .insert(userSettings)
      .values({ userId, theme, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { theme, updatedAt: new Date() },
      });
  });
}

function normalizeUserLocale(value: string | null | undefined): CaptainLocale {
  return normalizeCaptainLocale(value) ?? DEFAULT_CAPTAIN_LOCALE;
}

export async function getUserLocale(userId: string): Promise<CaptainLocale> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ locale: userSettings.locale })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    return normalizeUserLocale(row?.locale);
  });
}

export async function setUserLocale(
  userId: string,
  locale: CaptainLocale,
): Promise<void> {
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    await db
      .insert(userSettings)
      .values({ userId, locale, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { locale, updatedAt: new Date() },
      });
  });
}

function parseMomentumWeights(raw: unknown): MomentumWeights {
  if (!raw || typeof raw !== "object") return DEFAULT_MOMENTUM_WEIGHTS;
  const o = raw as Record<string, unknown>;
  const rsi = Number(o.rsi);
  const macd = Number(o.macd);
  const strength = Number(o.strength_52w);
  if (![rsi, macd, strength].every((n) => Number.isFinite(n) && n >= 0)) {
    return DEFAULT_MOMENTUM_WEIGHTS;
  }
  return { rsi, macd, strength_52w: strength };
}

export async function getMomentumWeights(
  userId: string,
): Promise<MomentumWeights> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ momentumWeights: userSettings.momentumWeights })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    return parseMomentumWeights(row?.momentumWeights);
  });
}

export async function getAlertEmailEnabled(userId: string): Promise<boolean> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ alertEmail: userSettings.alertEmail })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return row?.alertEmail === true;
  });
}

export async function setAlertEmailEnabled(
  userId: string,
  enabled: boolean,
): Promise<void> {
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    await db
      .insert(userSettings)
      .values({ userId, alertEmail: enabled, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { alertEmail: enabled, updatedAt: new Date() },
      });
  });
}

/** Per-request memo — Bridge metadata, page and recap each read focus. */
export const getCaptainFocus = cache(
  async (userId: string): Promise<CaptainFocus> =>
    withUserDb(userId, async (db) => {
      const [row] = await db
        .select({ captainFocus: userSettings.captainFocus })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
      return normalizeCaptainFocus(row?.captainFocus);
    }),
);

export type UserShellSettings = {
  theme: CaptainTheme;
  captainFocus: CaptainFocus;
  illiquidEnabled: boolean;
  aiAutoInsightsOff: boolean;
};

export async function getUserShellSettings(
  userId: string,
): Promise<UserShellSettings> {
  // Performance: single tx for multiple settings columns used by shell/layout.
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        theme: userSettings.theme,
        captainFocus: userSettings.captainFocus,
        illiquidEnabled: userSettings.illiquidEnabled,
        aiAutoInsightsOff: userSettings.aiAutoInsightsOff,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    return {
      theme: normalizeTheme(row?.theme),
      captainFocus: normalizeCaptainFocus(row?.captainFocus),
      illiquidEnabled:
        row == null ? true : normalizeIlliquidEnabled(row.illiquidEnabled),
      aiAutoInsightsOff: row?.aiAutoInsightsOff === true,
    };
  });
}

export async function getIlliquidEnabled(userId: string): Promise<boolean> {
  const entitled = await userHasFeature(userId, "illiquid_assets");
  if (!entitled) return false;
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ illiquidEnabled: userSettings.illiquidEnabled })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return resolveIlliquidModuleEnabled({
      entitled: true,
      preference: row == null ? null : row.illiquidEnabled,
    });
  });
}

export async function setIlliquidEnabled(
  userId: string,
  enabled: boolean,
): Promise<void> {
  const normalized = normalizeIlliquidEnabled(enabled);
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    await db
      .insert(userSettings)
      .values({
        userId,
        illiquidEnabled: normalized,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { illiquidEnabled: normalized, updatedAt: new Date() },
      });
  });
}

export async function setCaptainFocus(
  userId: string,
  focus: CaptainFocus,
): Promise<void> {
  const normalized = normalizeCaptainFocus(focus);
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    const [existing] = await db
      .select({ captainFocus: userSettings.captainFocus })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    const enableIlliquid = shouldEnableIlliquidOnFocusChange({
      nextFocus: normalized,
      previousFocus: existing?.captainFocus,
    });
    await db
      .insert(userSettings)
      .values({
        userId,
        captainFocus: normalized,
        ...(enableIlliquid ? { illiquidEnabled: true } : {}),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          captainFocus: normalized,
          ...(enableIlliquid ? { illiquidEnabled: true } : {}),
          updatedAt: new Date(),
        },
      });
  });
}

function normalizeAiModelOverride(
  value: string | null | undefined,
): XaiModelId | null {
  if (!value) return null;
  return isValidXaiModelId(value) ? value : null;
}

export async function getXaiIntegrationSettings(
  userId: string,
): Promise<XaiIntegrationSettings> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        modelOverride: userSettings.aiModelOverride,
        apiKey: userSettings.xaiApiKey,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    return {
      modelOverride: normalizeAiModelOverride(row?.modelOverride),
      apiKey: decryptIntegrationSecret(row?.apiKey)?.trim() || null,
      useHeavyForTrading: false,
    };
  });
}

export async function getPricingIntegrationSettings(
  userId: string,
): Promise<PricingIntegrationSettings> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        polygonApiKey: userSettings.polygonApiKey,
        finnhubApiKey: userSettings.finnhubApiKey,
        coingeckoApiKey: userSettings.coingeckoApiKey,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    return {
      polygonApiKey:
        decryptIntegrationSecret(row?.polygonApiKey)?.trim() || null,
      finnhubApiKey:
        decryptIntegrationSecret(row?.finnhubApiKey)?.trim() || null,
      coingeckoApiKey:
        decryptIntegrationSecret(row?.coingeckoApiKey)?.trim() || null,
    };
  });
}

export async function patchPricingIntegrationSettings(
  userId: string,
  patch: Partial<PricingIntegrationSettings>,
): Promise<void> {
  const current = await getPricingIntegrationSettings(userId);
  const next: PricingIntegrationSettings = {
    polygonApiKey:
      patch.polygonApiKey !== undefined
        ? patch.polygonApiKey
        : current.polygonApiKey,
    finnhubApiKey:
      patch.finnhubApiKey !== undefined
        ? patch.finnhubApiKey
        : current.finnhubApiKey,
    coingeckoApiKey:
      patch.coingeckoApiKey !== undefined
        ? patch.coingeckoApiKey
        : current.coingeckoApiKey,
  };

  await withEnsuredUserSettingsWrite(userId, async (db) => {
    await db
      .insert(userSettings)
      .values({
        userId,
        polygonApiKey: encryptIntegrationSecret(next.polygonApiKey),
        finnhubApiKey: encryptIntegrationSecret(next.finnhubApiKey),
        coingeckoApiKey: encryptIntegrationSecret(next.coingeckoApiKey),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          polygonApiKey: encryptIntegrationSecret(next.polygonApiKey),
          finnhubApiKey: encryptIntegrationSecret(next.finnhubApiKey),
          coingeckoApiKey: encryptIntegrationSecret(next.coingeckoApiKey),
          updatedAt: new Date(),
        },
      });
  });
}

export async function patchXaiIntegrationSettings(
  userId: string,
  patch: Partial<XaiIntegrationSettings>,
): Promise<void> {
  const current = await getXaiIntegrationSettings(userId);
  const next: XaiIntegrationSettings = {
    modelOverride:
      patch.modelOverride !== undefined
        ? patch.modelOverride
        : current.modelOverride,
    apiKey: patch.apiKey !== undefined ? patch.apiKey : current.apiKey,
    useHeavyForTrading:
      patch.useHeavyForTrading !== undefined
        ? patch.useHeavyForTrading
        : current.useHeavyForTrading,
  };

  await withEnsuredUserSettingsWrite(userId, async (db) => {
    await db
      .insert(userSettings)
      .values({
        userId,
        aiModelOverride: next.modelOverride,
        xaiApiKey: encryptIntegrationSecret(next.apiKey),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          aiModelOverride: next.modelOverride,
          xaiApiKey: encryptIntegrationSecret(next.apiKey),
          updatedAt: new Date(),
        },
      });
  });
}

/** Art. 21 self-service objection to automatic AI insights (default: not objected). */
export async function getAiAutoInsightsOff(userId: string): Promise<boolean> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ off: userSettings.aiAutoInsightsOff })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return row?.off === true;
  });
}

/**
 * Switch automatic AI insights off/on for the actor's own data. Every change
 * writes one `audit_log` row (`ai_auto_insights_objection`, metadata
 * `{ off }` only) in the same transaction — that row is the Art. 21 record.
 * No role restriction: viewers object for their own data too.
 */
export async function setAiAutoInsightsOff(
  userId: string,
  off: boolean,
): Promise<boolean> {
  const now = new Date();
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    await db
      .insert(userSettings)
      .values({
        userId,
        aiAutoInsightsOff: off,
        aiAutoInsightsOffAt: off ? now : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          aiAutoInsightsOff: off,
          aiAutoInsightsOffAt: off ? now : null,
          updatedAt: now,
        },
      });
    await db.insert(auditLog).values({
      userId,
      action: AI_AUTO_INSIGHTS_OBJECTION_AUDIT_ACTION,
      metadata: { off },
    });
    if (off) {
      // Objection also drops this user's phrased Übersicht text (rows
      // `overview:<scope>`, see overviewPhrasingCacheScope). Own rows only (RLS).
      await db
        .delete(aiInsightsCache)
        .where(
          and(
            eq(aiInsightsCache.userId, userId),
            like(aiInsightsCache.scope, "overview:%"),
          ),
        );
    }
  });
  return off;
}
