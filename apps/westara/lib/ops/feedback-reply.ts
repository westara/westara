/**
 * Send a branded ops feedback reply via Resend.
 * From is Westara Support on the verified westara.io domain; Reply-To + Bcc are support@ (Zoho).
 */
import "server-only";

import {
  resolvePublicEmailAssetOrigin,
  WESTARA_SUPPORT_FROM,
  WESTARA_TRANSACTIONAL_REPLY_TO,
} from "@/lib/auth/email-provider-shared";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import {
  claimOpsFeedbackReplySlot,
  getOpsFeedbackDetail,
  revertOpsFeedbackInternalNoteLine,
} from "@/lib/ops/feedback-inbox";
import {
  type OpsFeedbackDetail,
  staffFeedbackReplyRecipient,
  staffMayReplyToFeedback,
} from "@/lib/ops/feedback-inbox-shared";
import {
  assembleFeedbackReplyBody,
  buildFeedbackReplyAppendix,
  buildFeedbackReplyEmailHtml,
  buildFeedbackReplySentNoteLine,
  buildFeedbackReplySubject,
  type FeedbackReplyLocale,
  type FeedbackReplyTemplateId,
  feedbackReplyIsInCooldown,
  parseFeedbackBodyForOps,
  resolveFeedbackPagePath,
} from "@/lib/ops/feedback-ops-care-shared";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export type SendOpsFeedbackReplyInput = {
  feedbackId: string;
  actorUserId: string;
  locale: FeedbackReplyLocale;
  template: FeedbackReplyTemplateId;
  body: string;
};

export type SendOpsFeedbackReplyResult =
  | { ok: true; entry: OpsFeedbackDetail; noteStamped: boolean }
  | { ok: false; status: number; error: string; entry?: OpsFeedbackDetail };

export async function sendOpsFeedbackReply(
  input: SendOpsFeedbackReplyInput,
): Promise<SendOpsFeedbackReplyResult> {
  const body = input.body.trim();
  if (!body) {
    return { ok: false, status: 400, error: "Reply body is empty" };
  }

  const detail = await getOpsFeedbackDetail(input.feedbackId);
  if (!detail) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const to = staffFeedbackReplyRecipient({
    replyRequested: detail.replyRequested,
    userEmail: detail.userEmail,
  });
  if (!to) {
    if (!staffMayReplyToFeedback(detail.replyRequested)) {
      return { ok: false, status: 400, error: "Reply was not requested" };
    }
    return { ok: false, status: 400, error: "No email on file for reply" };
  }

  if (feedbackReplyIsInCooldown(detail.internalNote)) {
    return {
      ok: false,
      status: 409,
      error: "Reply already sent",
      entry: detail,
    };
  }

  if (!isResendConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "Email provider is not configured",
    };
  }

  const parsed = parseFeedbackBodyForOps(detail.body);
  const pagePath = resolveFeedbackPagePath({
    pageUrl: detail.pageUrl,
    pageFromBody: parsed.pageFromBody,
  });
  const fullBody = assembleFeedbackReplyBody(
    body,
    buildFeedbackReplyAppendix({
      userMessage: parsed.userMessage,
      pageUrl: pagePath,
      supportRequestId: parsed.supportRequestId,
      locale: input.locale,
    }),
  );

  const subject = buildFeedbackReplySubject(input.locale);
  const footer = await resolveEmailLegalFooter({ locale: input.locale });
  const html = buildFeedbackReplyEmailHtml({
    assetOrigin: resolvePublicEmailAssetOrigin({
      nextAuthUrl: process.env.NEXTAUTH_URL,
      authUrl: process.env.AUTH_URL,
    }),
    bodyText: fullBody,
    legalFooterHtml: footer.html,
  });

  const stamp = buildFeedbackReplySentNoteLine({
    locale: input.locale,
    template: input.template,
    actorUserId: input.actorUserId,
  });

  let claimed: Awaited<ReturnType<typeof claimOpsFeedbackReplySlot>>;
  try {
    claimed = await claimOpsFeedbackReplySlot(input.feedbackId, stamp);
  } catch (err) {
    logger.error("ops.feedback_reply.claim_failed", {
      feedbackId: detail.id,
      error: err instanceof Error ? err.message : "unknown",
    });
    return { ok: false, status: 500, error: "Could not reserve reply slot" };
  }

  if (!claimed.ok) {
    return {
      ok: false,
      status: claimed.status,
      error: claimed.status === 409 ? "Reply already sent" : "Not found",
      entry: claimed.entry,
    };
  }

  async function releaseClaim(): Promise<void> {
    try {
      await revertOpsFeedbackInternalNoteLine(input.feedbackId, stamp);
    } catch (err) {
      logger.error("ops.feedback_reply.revert_failed", {
        feedbackId: input.feedbackId,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  try {
    await consumeUserRateLimit(input.actorUserId, "ops_feedback_reply");
  } catch (err) {
    await releaseClaim();
    throw err;
  }

  const result = await sendCaptainEmail({
    from: WESTARA_SUPPORT_FROM,
    to,
    replyTo: WESTARA_TRANSACTIONAL_REPLY_TO,
    bcc: WESTARA_TRANSACTIONAL_REPLY_TO,
    subject,
    text: fullBody,
    html,
    actor: { userId: input.actorUserId, email: to },
  });

  if (!result.ok) {
    await releaseClaim();
    logger.error("ops.feedback_reply.send_failed", {
      feedbackId: detail.id,
      configured: result.configured,
      error: result.error,
    });
    return {
      ok: false,
      status: result.configured ? 502 : 503,
      error: result.configured
        ? "Could not send reply"
        : "Email provider is not configured",
    };
  }

  logger.info("ops.feedback_reply.sent", {
    feedbackId: detail.id,
    locale: input.locale,
    template: input.template,
    noteStamped: true,
  });

  return {
    ok: true,
    entry: claimed.entry,
    noteStamped: true,
  };
}
