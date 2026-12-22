import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { confirmFeedbackAlertWhatsapp } from "@/lib/ops/feedback-staff-alerts";
import { feedbackAlertConfirmSchema } from "@/lib/ops/feedback-staff-alerts-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { RateLimitExceededError } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("feedback:view", { requestId });
  if (userId instanceof Response) return userId;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = feedbackAlertConfirmSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "Confirmation link is invalid or expired" },
      { status: 400 },
    );
  }

  try {
    const result = await confirmFeedbackAlertWhatsapp(
      userId,
      parsed.data.token,
    );
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: result.status });
    }

    try {
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.feedback_alert_pref_updated",
        entityType: "user",
        entityId: userId,
        metadata: {
          emailEnabled: result.pref.emailEnabled,
          whatsappState: result.pref.whatsappState,
          confirmSent: null,
        },
      });
    } catch (err) {
      logger.error("ops.feedback_alert_confirm.audit_failed", {
        error: err instanceof Error ? err.message : "unknown",
      });
    }

    return Response.json(result);
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    return mapApiError(err, {
      route: "ops.feedback_alerts.confirm",
      requestId,
      fallbackMessage: "Could not confirm WhatsApp",
    });
  }
}
