import "server-only";

import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import type { TriggeredAlert } from "@/lib/captain/alerts/alert-checker";
import { buildAlertEmailCopy } from "@/lib/captain/alerts/alert-email-shared";
import { getAlertEmailEnabled } from "@/lib/captain/profile/user-settings";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { resolveUserEmailLocale } from "@/lib/email/user-email-locale";
import { logger } from "@/lib/logger";

export async function sendAlertEmails(
  userId: string,
  userEmail: string | null | undefined,
  triggered: TriggeredAlert[],
): Promise<number> {
  if (!triggered.length || !userEmail || !isResendConfigured()) return 0;

  const enabled = await getAlertEmailEnabled(userId);
  if (!enabled) return 0;

  const origin = resolvePublicEmailAssetOrigin({
    nextAuthUrl: process.env.NEXTAUTH_URL,
    authUrl: process.env.AUTH_URL,
  });
  const locale = await resolveUserEmailLocale(userId);
  const footer = await resolveEmailLegalFooter({ locale });
  const copy = buildAlertEmailCopy({
    triggered,
    assetOrigin: origin,
    radarUrl: `${origin}/radar`,
    legalFooterHtml: footer.html,
    locale,
  });

  const result = await sendCaptainEmail({
    to: userEmail,
    subject: copy.subject,
    text: copy.text,
    html: copy.html,
    actor: { userId, email: userEmail },
  });

  if (!result.ok) {
    logger.error("alerts.email.send_failed", {
      error: result.error,
    });
    return 0;
  }

  return triggered.length;
}
