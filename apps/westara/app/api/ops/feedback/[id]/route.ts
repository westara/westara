import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  deleteOpsFeedback,
  getOpsFeedbackDetail,
  updateOpsFeedback,
} from "@/lib/ops/feedback-inbox";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { opsFeedbackUpdateSchema } from "@/lib/validations/ops";

/** Single feedback submission — full body and optional screenshot. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = resolveRequestId(_req);
  const userId = await requireOpsApiAccess("feedback:view", { requestId });
  if (userId instanceof Response) return userId;

  const { id } = await ctx.params;
  if (!id || id.length > 64) {
    return Response.json({ error: "Invalid id" }, { status: 400 });
  }

  try {
    const entry = await getOpsFeedbackDetail(id);
    if (!entry) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.feedback_view",
      entityType: "user",
      entityId: entry.userId,
      metadata: {
        feedbackId: entry.id,
        topic: entry.topic,
        hasScreenshot: entry.screenshotDataUrl !== null,
      },
    });

    return Response.json({ entry });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.feedback.id",
      requestId,
      fallbackMessage: "Could not load feedback entry",
    });
  }
}

/** Update triage status and internal operator note. */
export async function PATCH(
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

  const parsed = opsFeedbackUpdateSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return Response.json(
      { error: first?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  try {
    const before = await getOpsFeedbackDetail(id);
    if (!before) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const entry = await updateOpsFeedback(id, actorUserId, {
      status: parsed.data.status,
      internalNote: parsed.data.internal_note,
    });

    if (!entry) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId,
      action: "ops.feedback_status_updated",
      entityType: "user",
      entityId: entry.userId,
      metadata: {
        feedbackId: entry.id,
        previousStatus: before.status,
        nextStatus: entry.status,
        noteUpdated: parsed.data.internal_note !== undefined,
      },
    });

    return Response.json({ entry });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.feedback.id",
      requestId,
      fallbackMessage: "Could not update feedback entry",
    });
  }
}

/** Remove one captain message. Screenshot and alert deliveries go with the row. */
export async function DELETE(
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

  try {
    const removed = await deleteOpsFeedback(id);
    if (!removed) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    try {
      await recordOperatorAudit({
        actorUserId,
        action: "ops.feedback_deleted",
        entityType: "user",
        entityId: removed.userId,
        metadata: {
          feedbackId: removed.id,
          topic: removed.topic,
        },
      });
    } catch (auditErr) {
      console.error("[api/ops/feedback] delete audit failed", auditErr);
    }

    return Response.json({ ok: true, id: removed.id });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.feedback.id",
      requestId,
      fallbackMessage: "Could not delete feedback entry",
    });
  }
}
