import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  deleteOpsOwnerAccount,
  mapOpsTenantDeleteError,
} from "@/lib/ops/tenant-delete";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";
import { opsOwnerAccountDeleteSchema } from "@/lib/validations/ops";

/**
 * Permanently delete an owner account with no owned households
 * (abandoned registration / testing clean slate). Super_admin only.
 */
export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ userId: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorId = await requireOpsApiAccess("tenant:delete", { requestId });
  if (actorId instanceof Response) return actorId;

  const { userId: ownerUserId } = await ctx.params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      ownerUserId,
    )
  ) {
    return Response.json({ error: "Invalid user id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = opsOwnerAccountDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    await consumeUserRateLimit(actorId, "ops_tenant_delete");
    const result = await deleteOpsOwnerAccount({
      actorUserId: actorId,
      ownerUserId,
      confirmEmail: parsed.data.confirmEmail,
      confirmPhrase: parsed.data.confirmPhrase,
    });

    try {
      await recordOperatorAudit({
        actorUserId: actorId,
        action: "ops.tenant_delete",
        entityType: "user",
        entityId: ownerUserId,
        metadata: {
          ownerUserId: result.ownerUserId,
          ownerEmail: result.ownerEmail,
          householdDeleted: false,
          ownerAccountDeleted: true,
          orphanOwner: true,
        },
      });
    } catch (auditErr) {
      logger.error("ops.tenant_delete.owner_audit_failed", {
        ownerUserId,
        message:
          auditErr instanceof Error ? auditErr.message : String(auditErr),
      });
    }

    return Response.json({
      ok: true,
      ...result,
      message: "Owner account deleted.",
    });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const mapped = mapOpsTenantDeleteError(err);
    if (mapped.status >= 500) {
      logger.error("ops.tenant_delete.owner_failed", {
        ownerUserId,
        message: mapped.message,
      });
    }
    return Response.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status },
    );
  }
}
