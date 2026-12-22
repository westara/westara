import "server-only";

import { eq } from "drizzle-orm";

import {
  parseSignupAttribution,
  type SignupAttribution,
  signupAttributionHasValues,
  signupAttributionWithoutReferralCode,
} from "@/lib/captain/auth/signup-attribution-shared";
import { withServiceDb } from "@/lib/db";
import { signupAttributions } from "@/lib/db/auth-schema";
import { logger } from "@/lib/logger";

export async function persistSignupAttribution(
  userId: string,
  raw: unknown,
): Promise<void> {
  const attribution = signupAttributionWithoutReferralCode(
    parseSignupAttribution(
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, string | null | undefined>)
        : null,
    ),
  );
  if (!signupAttributionHasValues(attribution)) return;

  try {
    await withServiceDb(async (db) => {
      await db
        .insert(signupAttributions)
        .values({
          userId,
          plan: attribution.plan,
          source: attribution.source,
          ref: attribution.ref,
          code: attribution.code,
          utmSource: attribution.utm.utm_source ?? null,
          utmMedium: attribution.utm.utm_medium ?? null,
          utmCampaign: attribution.utm.utm_campaign ?? null,
          utmContent: attribution.utm.utm_content ?? null,
          utmTerm: attribution.utm.utm_term ?? null,
        })
        .onConflictDoNothing({ target: signupAttributions.userId });
    });
  } catch (error) {
    logger.error("auth.signup_attribution.persist_failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function loadSignupAttribution(
  userId: string,
): Promise<SignupAttribution | null> {
  try {
    const row = await withServiceDb(async (db) => {
      const [found] = await db
        .select()
        .from(signupAttributions)
        .where(eq(signupAttributions.userId, userId))
        .limit(1);
      return found ?? null;
    });
    if (!row) return null;
    return parseSignupAttribution({
      plan: row.plan,
      source: row.source,
      ref: row.ref,
      code: row.code,
      utm_source: row.utmSource,
      utm_medium: row.utmMedium,
      utm_campaign: row.utmCampaign,
      utm_content: row.utmContent,
      utm_term: row.utmTerm,
    });
  } catch (error) {
    logger.error("auth.signup_attribution.load_failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
