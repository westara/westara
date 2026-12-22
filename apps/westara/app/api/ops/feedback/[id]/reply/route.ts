import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { sendOpsFeedbackReply } from "@/lib/ops/feedback-reply";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { RateLimitExceededError } from "@/lib/rate-limit";
import { opsFeedbackReplySchema } from "@/lib/validations/ops";

/** Send a branded support reply via Resend — From support@westara.io. */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("feedback:manage", {
    requestId,
  });
  if (actorUserId instanceof Response) return actorUserId;

  const { id } = await ctx.params;
  if (!id || id.length > 64) {
    return Response.json({ error: "Invalid id" }, { status: 400 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = opsFeedbackReplySchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return Response.json(
      { error: first?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  try {
    const result = await sendOpsFeedbackReply({
      feedbackId: id,
      actorUserId,
      locale: parsed.data.locale,
      template: parsed.data.template,
      body: parsed.data.body,
    });

    if (!result.ok) {
      return Response.json(
        { error: result.error, entry: result.entry ?? null },
        { status: result.status },
      );
    }

    try {
      await recordOperatorAudit({
        actorUserId,
        action: "ops.feedback_reply_sent",
        entityType: "user",
        entityId: result.entry.userId,
        metadata: {
          feedbackId: result.entry.id,
          locale: parsed.data.locale,
          template: parsed.data.template,
          noteStamped: result.noteStamped,
        },
      });
    } catch (err) {
      logger.error("ops.feedback_reply.audit_failed", {
        feedbackId: result.entry.id,
        error: err instanceof Error ? err.message : "unknown",
      });
    }

    return Response.json({
      entry: result.entry,
      noteStamped: result.noteStamped,
    });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    return mapApiError(err, {
      route: "ops.feedback.reply",
      requestId,
      fallbackMessage: "Could not send feedback reply",
    });
  }
}
