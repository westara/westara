import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  deleteOpsTenant,
  mapOpsTenantDeleteError,
} from "@/lib/ops/tenant-delete";
import { getOpsTenantDetail } from "@/lib/ops/tenant-search";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";
import { opsTenantDeleteSchema } from "@/lib/validations/ops";

/** Single household metadata — no financial data. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(_req);
  const userId = await requireOpsApiAccess("tenant:view", { requestId });
  if (userId instanceof Response) return userId;

  const { householdId } = await ctx.params;

  try {
    const household = await getOpsTenantDetail(householdId);
    if (!household) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.tenant_view",
      entityType: "household",
      entityId: householdId,
      metadata: { includesSupportContext: true },
    });

    return Response.json({ household });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.tenants.householdId",
      requestId,
      fallbackMessage: "Could not load household",
    });
  }
}

/**
 * Permanently delete a household (billing archived, Stripe cancelled).
 * Super_admin only. Optionally also deletes the owner user account.
 */
export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("tenant:delete", { requestId });
  if (userId instanceof Response) return userId;

  const { householdId } = await ctx.params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      householdId,
    )
  ) {
    return Response.json({ error: "Invalid household id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = opsTenantDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    await consumeUserRateLimit(userId, "ops_tenant_delete");
    const result = await deleteOpsTenant({
      actorUserId: userId,
      householdId,
      confirmEmail: parsed.data.confirmEmail,
      confirmPhrase: parsed.data.confirmPhrase,
      deleteOwnerAccount: parsed.data.deleteOwnerAccount,
    });

    try {
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.tenant_delete",
        entityType: "household",
        entityId: householdId,
        metadata: {
          ownerUserId: result.ownerUserId,
          ownerEmail: result.ownerEmail,
          householdName: result.householdName,
          householdDeleted: result.householdDeleted,
          ownerAccountDeleted: result.ownerAccountDeleted,
        },
      });
    } catch (auditErr) {
      // Delete already committed — never report failure after successful wipe.
      logger.error("ops.tenant_delete.audit_failed", {
        householdId,
        message:
          auditErr instanceof Error ? auditErr.message : String(auditErr),
      });
    }

    return Response.json({
      ok: true,
      ...result,
      message: result.ownerAccountDeleted
        ? "Household and owner account deleted."
        : "Household deleted. Owner account kept.",
    });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const mapped = mapOpsTenantDeleteError(err);
    if (mapped.status >= 500) {
      logger.error("ops.tenant_delete.failed", {
        householdId,
        message: mapped.message,
      });
    }
    return Response.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status },
    );
  }
}
