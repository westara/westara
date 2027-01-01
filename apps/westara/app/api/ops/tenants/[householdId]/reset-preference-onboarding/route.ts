import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  OpsOnboardingReopenError,
  resetOpsTenantPreferenceWizard,
} from "@/lib/ops/tenant-onboarding-reopen";
import { buildOpsPreferenceWizardResetMessage } from "@/lib/ops/tenant-onboarding-reopen-shared";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

/**
 * Re-open multi-step /onboarding for the household owner (smoke / support).
 * Clears completion and ops_force_setup so the preference wizard gates again.
 * Does not wipe tenant data. Permission: tenant:view (support+).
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
    await consumeUserRateLimit(
      actorId,
      "ops_tenant_onboarding_preference_reset",
    );
    const result = await resetOpsTenantPreferenceWizard(householdId);

    try {
      await recordOperatorAudit({
        actorUserId: actorId,
        action: "ops.tenant_onboarding_preference_reset",
        entityType: "household",
        entityId: householdId,
        metadata: {
          ownerUserId: result.ownerUserId,
          ownerEmail: result.ownerEmail,
          alreadyRequired: result.alreadyRequired,
          previousCompletedAt: result.previousCompletedAt,
          previousLastStep: result.previousLastStep,
        },
      });
    } catch (auditErr) {
      logger.error("ops.tenant_onboarding_preference_reset.audit_failed", {
        householdId,
        message:
          auditErr instanceof Error ? auditErr.message : String(auditErr),
      });
    }

    return Response.json({
      ok: true,
      ...result,
      message: buildOpsPreferenceWizardResetMessage(result),
    });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    if (err instanceof OpsOnboardingReopenError) {
      return Response.json(
        { error: err.message, code: err.code },
        { status: err.code === "WIZARD_PARKED" ? 409 : 404 },
      );
    }
    logger.error("ops.tenant_onboarding_preference_reset.failed", {
      householdId,
      message: err instanceof Error ? err.message : String(err),
    });
    return Response.json(
      { error: "Could not reset preference onboarding" },
      { status: 500 },
    );
  }
}
