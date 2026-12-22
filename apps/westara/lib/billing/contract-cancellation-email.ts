import "server-only";

import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import { buildLayoutHtmlFromPlainText } from "@/lib/email/email-layout-shared";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import { sendCaptainEmail } from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";

export async function sendCancellationConfirmationEmail(input: {
  id: string;
  to: string;
  subject: string;
  text: string;
  locale?: string;
}): Promise<boolean> {
  const locale = input.locale ?? "de";
  const footer = await resolveEmailLegalFooter({ locale });
  const html = buildLayoutHtmlFromPlainText({
    assetOrigin: resolvePublicEmailAssetOrigin({
      nextAuthUrl: process.env.NEXTAUTH_URL,
      authUrl: process.env.AUTH_URL,
    }),
    text: input.text,
    preheader: input.subject,
    legalFooterHtml: footer.html,
    lang: locale,
  });
  const result = await sendCaptainEmail({
    to: input.to,
    subject: input.subject,
    html,
    text: `${input.text.trimEnd()}\n\n--\n${footer.text}`,
    actor: { email: input.to },
  });
  if (!result.ok) {
    logger.warn("billing.cancellation.email_failed", {
      id: input.id,
      configured: result.configured,
    });
    return false;
  }
  logger.info("billing.cancellation.email_sent", { id: input.id });
  return true;
}
