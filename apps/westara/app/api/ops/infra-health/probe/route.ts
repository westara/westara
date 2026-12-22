import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { buildOpsInfraHealthReport } from "@/lib/ops/infra-health";
import { infraHealthProbeAuditMetadata } from "@/lib/ops/infra-health-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

/** Force live payment-infra probes — no secrets in the response. */
export const maxDuration = 30;

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    await consumeUserRateLimit(userId, "ops_infra_health_probe");
    const report = await buildOpsInfraHealthReport({ forceRefresh: true });
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.infra_health_probe",
      entityType: "platform",
      metadata: infraHealthProbeAuditMetadata(report),
    });
    return Response.json({ report });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const message =
      err instanceof Error ? err.message : "Infrastructure probe failed";
    logger.error("ops.infra_health_probe.failed", { message, requestId });
    return Response.json(
      { error: "Could not probe payment infrastructure" },
      { status: 500 },
    );
  }
}
