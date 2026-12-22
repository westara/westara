import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import {
  HouseholdAiAutoError,
  setHouseholdAiAutoDisabled,
} from "@/lib/ops/household-ai-auto";
import { householdAiAutoUpdateSchema } from "@/lib/ops/household-ai-auto-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireSuperAdminApiAccess } from "@/lib/ops/saas-ops-guard";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

const HOUSEHOLD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Super_admin only. Records who, when, old→new, and the reason on audit_log.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorId = await requireSuperAdminApiAccess({ requestId });
  if (actorId instanceof Response) return actorId;

  const { householdId } = await ctx.params;
  if (!HOUSEHOLD_ID.test(householdId)) {
    return Response.json({ error: "Invalid household id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = householdAiAutoUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "A reason is required" }, { status: 400 });
  }

  try {
    await consumeUserRateLimit(actorId, "ops_tenant_ai_auto");
    const result = await setHouseholdAiAutoDisabled({
      actorUserId: actorId,
      householdId,
      aiAutoDisabled: parsed.data.aiAutoDisabled,
      reason: parsed.data.reason,
    });

    try {
      await recordOperatorAudit({
        actorUserId: actorId,
        action: "ops.tenant_ai_auto_updated",
        entityType: "household",
        entityId: householdId,
        metadata: result.metadata,
      });
    } catch (auditErr) {
      logger.error("ops.tenant_ai_auto.audit_failed", {
        householdId,
        message:
          auditErr instanceof Error ? auditErr.message : String(auditErr),
      });
    }

    return Response.json({
      ok: true,
      aiAutoDisabled: result.next,
      message: result.next
        ? "Automatic AI is off for this household."
        : "Automatic AI is on for this household.",
    });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    if (err instanceof HouseholdAiAutoError) {
      return Response.json(
        { error: err.message, code: err.code },
        { status: err.code === "not_found" ? 404 : 409 },
      );
    }
    logger.error("ops.tenant_ai_auto.failed", {
      householdId,
      message: err instanceof Error ? err.message : String(err),
    });
    return Response.json(
      { error: "Could not update automatic AI" },
      { status: 500 },
    );
  }
}
