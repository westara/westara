import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { updateNeonEndpointCompute } from "@/lib/ops/neon-ops";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

const patchSchema = z.object({
  endpointId: z.string().min(3).max(80),
  minCu: z.number().min(0.25).max(16),
  maxCu: z.number().min(0.25).max(16),
  suspendTimeoutSeconds: z.number().int().min(-1).max(604800),
});

/** Confirm-first compute resize / suspend — restarts the endpoint. */
export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    await consumeUserRateLimit(userId, "ops_neon_compute_update");
    const json: unknown = await request.json();
    const parsed = patchSchema.safeParse(json);
    if (!parsed.success) {
      return Response.json({ error: "Invalid compute patch" }, { status: 400 });
    }
    const result = await updateNeonEndpointCompute(parsed.data);
    try {
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.neon_compute_update",
        entityType: "platform",
        metadata: {
          endpointId: result.endpointId,
          minCu: result.minCu,
          maxCu: result.maxCu,
          suspendTimeoutSeconds: parsed.data.suspendTimeoutSeconds,
        },
      });
    } catch (auditErr) {
      logger.error("ops.neon_compute_update.audit_failed", {
        message:
          auditErr instanceof Error ? auditErr.message : String(auditErr),
        endpointId: result.endpointId,
      });
      return Response.json({
        ok: true,
        ...result,
        auditWarning: "Compute updated; audit write failed",
      });
    }
    return Response.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    logger.error("ops.neon_compute_update.failed", {
      message: err instanceof Error ? err.message : String(err),
    });
    return mapApiError(err, {
      route: "ops.neon_compute",
      userId,
      requestId,
      fallbackMessage: "Could not update Neon compute",
    });
  }
}
