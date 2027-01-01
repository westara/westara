import "server-only";

import { eq } from "drizzle-orm";

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { ensureCaptainProfileShell } from "@/lib/captain/profile/ensure-captain-profile";
import { withServiceDb } from "@/lib/db";
import { userSettings, users } from "@/lib/db/auth-schema";
import type { CaptainLocale } from "@/lib/i18n/config";
import { logger } from "@/lib/logger";

/**
 * Shared first-run shell after a *new* users row exists (password register,
 * OAuth, or magic-link adapter createUser).
 * Does not persist marketing attribution, funnel, or notes consent.
 */
export async function bootstrapNewCaptainAccount(
  userId: string,
  options: {
    email?: string | null;
    displayName?: string | null;
    locale?: CaptainLocale;
    captainFocus?: CaptainFocus;
    /** Stamp users.emailVerified when the IdP / magic-link already proved the mailbox. */
    markEmailVerified?: boolean;
    /** Valid household invite signup: leave personal signupTrialUsedAt null. */
    skipSignupTrial?: boolean;
  } = {},
): Promise<void> {
  const displayName = options.displayName?.trim() ?? "";
  await ensureCaptainProfileShell(userId, { displayName });

  if (options.markEmailVerified) {
    await withServiceDb(async (db) => {
      await db
        .update(users)
        .set({ emailVerified: new Date() })
        .where(eq(users.id, userId));
    });
  }

  if (options.locale || options.captainFocus) {
    await withServiceDb(async (db) => {
      // Paid plans (including the signup trial) start with Sachwerte on by
      // default; Free and self-host are gated at read time.
      const settingsInsert = {
        userId,
        illiquidEnabled: true,
        ...(options.locale ? { locale: options.locale } : {}),
        ...(options.captainFocus ? { captainFocus: options.captainFocus } : {}),
      };
      const settingsUpdate = {
        ...(options.locale ? { locale: options.locale } : {}),
        ...(options.captainFocus ? { captainFocus: options.captainFocus } : {}),
        updatedAt: new Date(),
      };
      await db.insert(userSettings).values(settingsInsert).onConflictDoUpdate({
        target: userSettings.userId,
        set: settingsUpdate,
      });
    });
  }

  const { ensureCaptainDay0Ready } = await import(
    "@/lib/onboarding/onboarding-service"
  );
  try {
    await ensureCaptainDay0Ready(userId, {
      email: options.email ?? null,
      displayName,
      skipSignupTrial: options.skipSignupTrial,
    });
  } catch (error) {
    logger.error("auth.bootstrap.day0_failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
