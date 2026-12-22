import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { assertNoXaiSecretsInPayload } from "@/lib/ops/xai-platform-team-shared";
import { probeXaiZeroDataRetentionHeader } from "@/lib/ops/xai-platform-zdr-probe";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

export const maxDuration = 15;

/** Live ZDR response-header check for the platform inference key — no secrets in response. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:ai_usage", { requestId });
  if (userId instanceof Response) return userId;

  try {
    await consumeUserRateLimit(userId, "ops_xai_zdr_probe");
    const apiKey = process.env.XAI_API_KEY?.trim() ?? "";
    const result = await probeXaiZeroDataRetentionHeader(apiKey);
    assertNoXaiSecretsInPayload(result);

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.xai_zdr_probe",
      entityType: "platform",
      metadata: {
        ok: result.ok,
        headerPresent: result.headerPresent,
        httpStatus: result.httpStatus,
      },
    });

    return Response.json({ result });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const message = err instanceof Error ? err.message : "xAI ZDR probe failed";
    logger.error("ops.xai_zdr_probe.failed", { message, requestId });
    return Response.json(
      { error: "Could not probe xAI ZDR header" },
      {
        status: 500,
      },
    );
  }
}
