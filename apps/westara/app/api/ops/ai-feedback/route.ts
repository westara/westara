import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { buildAiFeedbackOpsReport } from "@/lib/ops/ai-answer-feedback-ops";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Cross-household AI thumbs. Same gate as the Feedback page. */
export async function GET(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("feedback:view", { requestId });
  if (userId instanceof Response) return userId;

  try {
    const report = await buildAiFeedbackOpsReport();

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.ai_feedback_view",
      metadata: {
        recentCount: report.recent.length,
        skippedInvalidRows: report.skippedInvalidRows,
      },
    });

    return Response.json({ report });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not load AI feedback";
    logger.error("ops.ai_feedback.failed", { message, requestId });
    return Response.json(
      { error: "Could not load AI feedback", requestId },
      { status: 500 },
    );
  }
}
