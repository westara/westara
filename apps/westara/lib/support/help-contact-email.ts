/**
 * Confirmation mail for a new Hilfe & Kontakt ticket.
 * A failed send leaves confirmationSentAt empty. The ticket still exists.
 */
import "server-only";

import {
  WESTARA_SUPPORT_FROM,
  WESTARA_TRANSACTIONAL_REPLY_TO,
} from "@/lib/auth/email-provider-shared";
import { getAppBaseUrl } from "@/lib/billing/config";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import { buildHelpContactConfirmationEmail } from "@/lib/support/help-contact-email-shared";

export async function sendHelpContactConfirmation(input: {
  ref: string;
  to: string;
  locale: string;
  message: string;
  userId: string;
}): Promise<boolean> {
  if (!isResendConfigured()) {
    logger.warn("support.confirmation.unconfigured", { ref: input.ref });
    return false;
  }
  const footer = await resolveEmailLegalFooter({ locale: input.locale });
  const mail = buildHelpContactConfirmationEmail({
    assetOrigin: getAppBaseUrl(),
    locale: input.locale,
    ref: input.ref,
    message: input.message,
    legalFooterHtml: footer.html,
  });
  const result = await sendCaptainEmail({
    to: input.to,
    from: WESTARA_SUPPORT_FROM,
    replyTo: WESTARA_TRANSACTIONAL_REPLY_TO,
    subject: mail.subject,
    html: mail.html,
    text: `${mail.text}\n\n${footer.text}`,
    actor: { userId: input.userId, email: input.to },
  });
  if (!result.ok) {
    logger.warn("support.confirmation.send_failed", {
      ref: input.ref,
      configured: result.configured,
    });
    return false;
  }
  return true;
}
