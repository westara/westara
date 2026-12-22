import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  OpsOnboardingReopenError,
  reopenOpsTenantOnboarding,
} from "@/lib/ops/tenant-onboarding-reopen";
import { buildOpsOnboardingReopenMessage } from "@/lib/ops/tenant-onboarding-reopen-shared";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

/**
 * Force Einrichten only (Ops secondary action).
 * Path/audit keep historical `reopen-onboarding` / `ops.tenant_onboarding_reopen`
 * names for stability; product copy is “Force Einrichten only”.
 * Skips the preference wizard — use `reset-preference-onboarding` for gated
 * `/onboarding` questions. Does not wipe tenant data.
 * Permission: tenant:view (support+).
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorId = await requireOpsApiAccess("tenant:view", { requestId });
  if (actorId instanceof Response) return actorId;

  const { householdId } = await ctx.params;

  try {
    await consumeUserRateLimit(actorId, "ops_tenant_onboarding_reopen");
    const result = await reopenOpsTenantOnboarding(householdId);

    try {
      await recordOperatorAudit({
        actorUserId: actorId,
        action: "ops.tenant_onboarding_reopen",
        entityType: "household",
        entityId: householdId,
        metadata: {
          ownerUserId: result.ownerUserId,
          ownerEmail: result.ownerEmail,
          alreadyOpen: result.alreadyOpen,
          previousCompletedAt: result.previousCompletedAt,
          previousLastStep: result.previousLastStep,
        },
      });
    } catch (auditErr) {
      logger.error("ops.tenant_onboarding_reopen.audit_failed", {
        householdId,
        message:
          auditErr instanceof Error ? auditErr.message : String(auditErr),
      });
    }

    return Response.json({
      ok: true,
      ...result,
      message: buildOpsOnboardingReopenMessage(result),
    });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    if (err instanceof OpsOnboardingReopenError) {
      return Response.json(
        { error: err.message, code: err.code },
        { status: 404 },
      );
    }
    logger.error("ops.tenant_onboarding_reopen.failed", {
      householdId,
      message: err instanceof Error ? err.message : String(err),
    });
    return Response.json(
      { error: "Could not reopen onboarding" },
      { status: 500 },
    );
  }
}
