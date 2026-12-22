import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { addOpsSupportNote } from "@/lib/ops/ops-support-reply";
import { parseOpsSupportReply } from "@/lib/ops/ops-support-reply-shared";
import { isOpsSupportRef } from "@/lib/ops/ops-support-ticket-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Internal note. This route does not send mail. */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ ref: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("support:view", { requestId });
  if (actorUserId instanceof Response) return actorUserId;

  const { ref } = await ctx.params;
  if (!isOpsSupportRef(ref)) {
    return Response.json({ error: "Invalid ref" }, { status: 400 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const input = parseOpsSupportReply(json);
  if (!input) {
    return Response.json({ error: "Invalid note" }, { status: 400 });
  }

  try {
    const result = await addOpsSupportNote({
      ref,
      actorUserId,
      body: input.body,
    });
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: result.status });
    }
    try {
      await recordOperatorAudit({
        actorUserId,
        action: "ops.support_note",
        metadata: { ref },
      });
    } catch (err) {
      logger.error("ops.support_note.audit_failed", {
        ref,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
    return Response.json(result.detail);
  } catch (err) {
    return mapApiError(err, {
      route: "ops.support_note",
      userId: actorUserId,
      requestId,
      fallbackMessage: "Could not save the note.",
    });
  }
}
