import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { sendContactReplyEmail } from "@/lib/captain/contact/contact-inquiry-email";
import { logger } from "@/lib/logger";
import { getContactInquiry, recordContactReply } from "@/lib/ops/contact-inbox";
import { contactInquiryReplySchema } from "@/lib/ops/contact-inbox-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Branded reply from Westara Support. */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("feedback:manage", {
    requestId,
  });
  if (actorUserId instanceof Response) return actorUserId;
  const { id: raw } = await ctx.params;
  const id = ID_RE.test(raw) ? raw : null;
  if (!id) return Response.json({ error: "Invalid id" }, { status: 400 });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = contactInquiryReplySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  try {
    await consumeUserRateLimit(actorUserId, "ops_contact_reply");
  } catch (err) {
    if (isRateLimitExceededError(err)) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    return mapApiError(err, {
      route: "ops.contact.reply",
      userId: actorUserId,
      requestId,
      fallbackMessage: "Could not send the reply",
    });
  }

  const current = await getContactInquiry(id);
  if (!current) return Response.json({ error: "Not found" }, { status: 404 });

  const sent = await sendContactReplyEmail({
    inquiryId: id,
    to: current.email,
    locale: current.locale,
    name: current.name,
    reply: parsed.data.body,
    original: current.message,
  });
  if (!sent) {
    return Response.json(
      { error: "Could not send the reply" },
      { status: 502 },
    );
  }

  try {
    const entry = await recordContactReply({
      id,
      actorUserId,
      body: parsed.data.body,
    });
    try {
      await recordOperatorAudit({
        actorUserId,
        action: "ops.contact_reply_sent",
        entityType: "platform",
        entityId: id,
        metadata: { locale: current.locale, topic: current.topic },
      });
    } catch (err) {
      logger.error("ops.contact_reply.audit_failed", {
        inquiryId: id,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
    return Response.json({ entry });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.contact.reply",
      userId: actorUserId,
      requestId,
      fallbackMessage: "The reply was sent, but the inbox did not save it",
    });
  }
}
