import "server-only";

import {
  authExistingAccountEmailCopy,
  buildAuthCtaButtonHtml,
  buildAuthEmailHtml,
  buildAuthEmailText,
} from "@/lib/auth/auth-email-copy-shared";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import { buildLoginWithEmailUrl } from "@/lib/auth/email-verification-shared";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";

/**
 * Quiet notice when someone tries to register an email that already has a
 * verified account. Same HTTP success as a new signup — inbox is the channel.
 */
export async function sendExistingAccountSignupNotice(
  email: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const publicOrigin = resolvePublicEmailAssetOrigin({
    nextAuthUrl: process.env.NEXTAUTH_URL,
    authUrl: process.env.AUTH_URL,
  });
  const signInUrl = buildLoginWithEmailUrl(publicOrigin, normalized);

  if (process.env.NODE_ENV === "development") {
    logger.debug("auth.existing_account_signup.dev", {
      email: normalized,
      signInUrl,
    });
  }

  if (isResendConfigured()) {
    const locale = await resolveAuthEmailLocale();
    const copy = authExistingAccountEmailCopy(locale);
    const footer = await resolveEmailLegalFooter({ locale });
    const result = await sendCaptainEmail({
      to: normalized,
      subject: copy.subject,
      text: buildAuthEmailText({
        intro: copy.introHtml,
        verifyUrl: signInUrl,
        ctaLabel: copy.ctaLabel,
        expires: copy.expiresHtml,
        legalFooterText: footer.text,
      }),
      html: buildAuthEmailHtml({
        assetOrigin: publicOrigin,
        headline: copy.headline,
        introHtml: copy.introHtml,
        ctaHtml: buildAuthCtaButtonHtml(signInUrl, copy.ctaLabel),
        expiresHtml: copy.expiresHtml,
        legalFooterHtml: footer.html,
      }),
    });
    if (!result.ok) {
      logger.error("auth.existing_account_signup.send_failed", {
        email: normalized,
        error: result.error,
      });
      throw new Error(
        `Failed to send existing-account signup notice: ${result.error}`,
      );
    }
    logger.info("auth.existing_account_signup.sent", { email: normalized });
    return;
  }

  if (process.env.NODE_ENV !== "development") {
    throw new Error("Email provider is not configured");
  }
}
