import "server-only";

import { eq } from "drizzle-orm";

import { captainMailGreetingName } from "@/lib/auth/auth-email-copy-shared";
import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import { isSignupTrialActive } from "@/lib/billing/signup-trial-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { households } from "@/lib/db/schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import { sendCaptainEmail } from "@/lib/email/resend-client";
import {
  type AppRequestLocale,
  DEFAULT_APP_REQUEST_LOCALE,
  normalizeAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";
import { logger } from "@/lib/logger";

import { buildWelcomeE0Email } from "./welcome-email-shared";

/** Default off. Nothing sends unless the flag is exactly "1". */
export function isWelcomeE0Enabled(): boolean {
  return process.env.EMAIL_WELCOME_E0 === "1";
}

export async function sendWelcomeE0Email(input: {
  to: string;
  name?: string | null;
  locale: AppRequestLocale;
  trial: boolean;
  actor?: { userId?: string; householdId?: string };
}): Promise<{ ok: boolean }> {
  const to = input.to.trim().toLowerCase();
  const footer = await resolveEmailLegalFooter({ locale: input.locale });
  const copy = buildWelcomeE0Email({
    appOrigin: resolvePublicEmailAssetOrigin({
      nextAuthUrl: process.env.NEXTAUTH_URL,
      authUrl: process.env.AUTH_URL,
    }),
    locale: input.locale,
    name: input.name,
    trial: input.trial,
    legalFooterHtml: footer.html,
    legalFooterText: footer.text,
  });
  const result = await sendCaptainEmail({
    to,
    subject: copy.subject,
    html: copy.html,
    text: copy.text,
    actor: { ...input.actor, email: to },
  });
  if (!result.ok) {
    logger.warn("welcome_e0.send_failed", { error: result.error });
  }
  return { ok: result.ok };
}

/**
 * Hook for a just-confirmed address. Gated by `EMAIL_WELCOME_E0=1`.
 * Never throws: every failure is logged and swallowed.
 */
export async function sendWelcomeE0AfterVerify(email: string): Promise<void> {
  if (!isWelcomeE0Enabled()) return;
  try {
    const normalized = email.trim().toLowerCase();
    const row = await withServiceDb(async (db) => {
      const [user] = await db
        .select({
          id: users.id,
          name: users.name,
          displayName: profiles.displayName,
          locale: userSettings.locale,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.id, users.id))
        .leftJoin(userSettings, eq(userSettings.userId, users.id))
        .where(eq(users.email, normalized))
        .limit(1);
      if (!user) return null;
      const [billing] = await db
        .select({
          householdId: householdBilling.householdId,
          billingMode: householdBilling.billingMode,
          compedUntil: householdBilling.compedUntil,
        })
        .from(households)
        .innerJoin(
          householdBilling,
          eq(householdBilling.householdId, households.id),
        )
        .where(eq(households.ownerId, user.id))
        .limit(1);
      return { user, billing: billing ?? null };
    });
    if (!row) return;

    const trial = row.billing
      ? isSignupTrialActive({
          billingMode: row.billing.billingMode,
          until: row.billing.compedUntil,
        })
      : false;
    await sendWelcomeE0Email({
      to: normalized,
      name: captainMailGreetingName(row.user),
      locale:
        normalizeAppRequestLocale(row.user.locale) ??
        DEFAULT_APP_REQUEST_LOCALE,
      trial,
      actor: {
        userId: row.user.id,
        householdId: row.billing?.householdId,
      },
    });
  } catch (error) {
    logger.warn("welcome_e0.failed", {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
