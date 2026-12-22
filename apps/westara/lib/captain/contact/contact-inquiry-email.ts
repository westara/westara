import "server-only";

import {
  WESTARA_SUPPORT_FROM,
  WESTARA_TRANSACTIONAL_REPLY_TO,
} from "@/lib/auth/email-provider-shared";
import { getAppBaseUrl } from "@/lib/billing/config";
import {
  buildContactConfirmationEmail,
  buildContactReplyEmail,
} from "@/lib/captain/contact/contact-inquiry-email-shared";
import type { ContactLocale } from "@/lib/captain/contact/contact-inquiry-shared";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";

export async function sendContactConfirmationEmail(input: {
  inquiryId: string;
  to: string;
  locale: ContactLocale;
  message: string;
}): Promise<boolean> {
  if (process.env.NODE_ENV === "development") {
    logger.debug("contact.confirmation.dev", { inquiryId: input.inquiryId });
  }

  if (!isResendConfigured() && process.env.NODE_ENV === "development") {
    return false;
  }

  const footer = await resolveEmailLegalFooter({ locale: input.locale });
  const mail = buildContactConfirmationEmail({
    assetOrigin: getAppBaseUrl(),
    locale: input.locale,
    message: input.message,
    legalFooterHtml: footer.html,
  });

  const result = await sendCaptainEmail({
    to: input.to,
    subject: mail.subject,
    html: mail.html,
    text: `${mail.text}\n\n${footer.text}`,
    actor: { email: input.to },
  });

  if (!result.ok) {
    logger.warn("contact.confirmation.send_failed", {
      inquiryId: input.inquiryId,
      configured: result.configured,
    });
    return false;
  }

  logger.info("contact.confirmation.sent", { inquiryId: input.inquiryId });
  return true;
}

export async function sendContactReplyEmail(input: {
  inquiryId: string;
  to: string;
  locale: ContactLocale;
  name: string;
  reply: string;
  original: string;
}): Promise<boolean> {
  if (!isResendConfigured()) {
    logger.warn("contact.reply.unconfigured", { inquiryId: input.inquiryId });
    return false;
  }
  const footer = await resolveEmailLegalFooter({ locale: input.locale });
  const mail = buildContactReplyEmail({
    assetOrigin: getAppBaseUrl(),
    locale: input.locale,
    name: input.name,
    reply: input.reply,
    original: input.original,
    legalFooterHtml: footer.html,
  });
  const result = await sendCaptainEmail({
    to: input.to,
    from: WESTARA_SUPPORT_FROM,
    replyTo: WESTARA_TRANSACTIONAL_REPLY_TO,
    bcc: WESTARA_TRANSACTIONAL_REPLY_TO,
    subject: mail.subject,
    html: mail.html,
    text: `${mail.text}\n\n${footer.text}`,
    actor: { email: input.to },
  });
  if (!result.ok) {
    logger.warn("contact.reply.send_failed", {
      inquiryId: input.inquiryId,
      configured: result.configured,
    });
    return false;
  }
  logger.info("contact.reply.sent", { inquiryId: input.inquiryId });
  return true;
}
