import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { markOpsFeedbackAnswered } from "@/lib/ops/feedback-inbox";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { opsFeedbackMarkAnsweredSchema } from "@/lib/validations/ops";

/** Staff marks a feedback ticket answered. Proof stays on the internal note. */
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

  let json: unknown = {};
  const raw = await req.text();
  if (raw.trim()) {
    try {
      json = JSON.parse(raw) as unknown;
    } catch {
      return Response.json({ error: "Invalid JSON" }, { status: 400 });
    }
  }

  const parsed = opsFeedbackMarkAnsweredSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: "Invalid input" }, { status: 400 });
  }

  try {
    const result = await markOpsFeedbackAnswered(
      id,
      actorUserId,
      parsed.data.internal_note,
    );
    if (!result) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    return Response.json({
      entry: result.detail,
      alreadyAnswered: result.alreadyAnswered,
    });
  } catch (err) {
    logger.error("ops.feedback_marked_answered.failed", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return Response.json(
      { error: "Could not mark feedback answered" },
      { status: 500 },
    );
  }
}
