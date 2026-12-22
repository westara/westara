import "server-only";

import { eq } from "drizzle-orm";

import {
  buildFeedbackReceiptCopy,
  buildFeedbackReceiptEmailHtml,
  type FeedbackReceiptLocale,
  feedbackReceiptBodyPreview,
  resolveFeedbackReceiptLocale,
} from "@/lib/captain/feedback/feedback-receipt-email-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";

export async function sendFeedbackReceiptEmail(input: {
  userId: string;
  locale?: string | null;
  body: string;
  /** Default off. Service receipt only — demo actors stay blocked in sendCaptainEmail. */
  replyRequested?: boolean;
}): Promise<boolean> {
  const to = await withServiceDb(async (db) => {
    const [row] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);
    return row?.email?.trim().toLowerCase() ?? null;
  });

  if (!to) {
    logger.warn("feedback.receipt.missing_email", { userId: input.userId });
    return false;
  }

  const locale: FeedbackReceiptLocale = resolveFeedbackReceiptLocale(
    input.locale,
  );
  const replyRequested = input.replyRequested === true;
  const copy = buildFeedbackReceiptCopy(locale, { replyRequested });
  const baseUrl =
    process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "http://localhost:3003";

  if (process.env.NODE_ENV === "development") {
    logger.debug("feedback.receipt.dev", { to, subject: copy.subject });
  }

  if (!isResendConfigured() && process.env.NODE_ENV === "development") {
    return false;
  }

  const footer = await resolveEmailLegalFooter({ locale });
  const html = buildFeedbackReceiptEmailHtml({
    assetOrigin: baseUrl,
    locale,
    bodyPreview: feedbackReceiptBodyPreview(input.body),
    legalFooterHtml: footer.html,
    replyRequested,
  });

  const result = await sendCaptainEmail({
    to,
    subject: copy.subject,
    html,
    actor: { userId: input.userId, email: to },
  });

  if (!result.ok) {
    logger.warn("feedback.receipt.send_failed", {
      userId: input.userId,
      error: result.error,
    });
    return false;
  }

  logger.info("feedback.receipt.sent", { userId: input.userId });
  return true;
}
