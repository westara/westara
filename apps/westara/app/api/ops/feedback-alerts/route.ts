import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import {
  getFeedbackAlertPref,
  updateFeedbackAlertPref,
} from "@/lib/ops/feedback-staff-alerts";
import {
  feedbackAlertPrefPatchSchema,
  normalizeWhatsAppE164,
} from "@/lib/ops/feedback-staff-alerts-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { RateLimitExceededError } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("feedback:view", { requestId });
  if (userId instanceof Response) return userId;

  try {
    const pref = await getFeedbackAlertPref(userId);
    if (!pref) {
      return Response.json({ error: "Operator not found" }, { status: 404 });
    }
    return Response.json(pref);
  } catch (err) {
    return mapApiError(err, {
      route: "ops.feedback_alerts",
      requestId,
      fallbackMessage: "Could not load alert settings",
    });
  }
}

export async function PUT(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("feedback:view", { requestId });
  if (userId instanceof Response) return userId;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = feedbackAlertPrefPatchSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid alert settings" },
      { status: 400 },
    );
  }

  try {
    const result = await updateFeedbackAlertPref(userId, {
      emailEnabled: parsed.data.emailEnabled,
      whatsappEnabled: parsed.data.whatsappEnabled,
      whatsappE164: parsed.data.whatsappEnabled
        ? normalizeWhatsAppE164(parsed.data.whatsappE164)
        : null,
      resendConfirmation: parsed.data.resendConfirmation,
    });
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
          confirmSent: result.confirmSent,
        },
      });
    } catch (err) {
      logger.error("ops.feedback_alert_pref.audit_failed", {
        error: err instanceof Error ? err.message : "unknown",
      });
    }

    return Response.json(result);
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    return mapApiError(err, {
      route: "ops.feedback_alerts",
      requestId,
      fallbackMessage: "Could not save alert settings",
    });
  }
}
