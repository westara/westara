import "server-only";

import { eq } from "drizzle-orm";

import {
  isSignupTrialReminderDue,
  SIGNUP_TRIAL_TIME_ZONE,
} from "@/lib/billing/signup-trial-shared";
import { withEnsuredUserSettingsWrite } from "@/lib/captain/profile/ensure-captain-profile";
import { calendarDayYmdInTimeZone } from "@/lib/captain/profile/timezone-shared";
import { withUserDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";

/** What the Übersicht needs to name the end of the Solo signup trial. */
export type SignupTrialReminder = {
  /** Last trial day, `YYYY-MM-DD` in Berlin. */
  endsOn: string;
};

/**
 * The note for the last days of the trial, or null. The dismissal is read only
 * while the note is due, so every other page load costs no query.
 */
export async function loadSignupTrialReminder(
  userId: string,
  entitlements: Pick<EntitlementSnapshot, "billingMode" | "trialEndsAt"> | null,
  now: Date = new Date(),
): Promise<SignupTrialReminder | null> {
  const endsAt = entitlements?.trialEndsAt;
  if (
    !endsAt ||
    !isSignupTrialReminderDue({
      billingMode: entitlements.billingMode,
      endsAt,
      now,
    })
  ) {
    return null;
  }
  const dismissed = await withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ at: userSettings.signupTrialReminderDismissedAt })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return row?.at != null;
  });
  if (dismissed) return null;
  return {
    endsOn: calendarDayYmdInTimeZone(SIGNUP_TRIAL_TIME_ZONE, new Date(endsAt)),
  };
}

/** Close the note for this captain on every device. */
export async function dismissSignupTrialReminder(
  userId: string,
): Promise<void> {
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    const now = new Date();
    await db
      .update(userSettings)
      .set({ signupTrialReminderDismissedAt: now, updatedAt: now })
      .where(eq(userSettings.userId, userId));
  });
}
