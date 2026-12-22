import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { productionContractRequestDeps } from "@/lib/billing/contract-request-adapters";
import { executeContractRequest } from "@/lib/billing/contract-request-execution";
import { searchOpsContractRequests } from "@/lib/ops/contract-requests-ops";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireSuperAdminApiAccess } from "@/lib/ops/saas-ops-guard";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ERROR_STATUS = {
  NOT_FOUND: 404,
  OBJECTED: 409,
  NOT_EXECUTABLE: 409,
  IN_PROGRESS: 409,
} as const;

/**
 * Execute the irreversible step of a § 312k extraordinary cancellation /
 * § 356a withdrawal after the ops identity check (Legal NOTES §9).
 * super_admin only (+ staff MFA); idempotent; blocked after an objection.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireSuperAdminApiAccess({ requestId });
  if (actorUserId instanceof Response) return actorUserId;

  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) {
    return Response.json({ error: "Invalid id" }, { status: 400 });
  }

  try {
    const result = await executeContractRequest(
      id,
      actorUserId,
      await productionContractRequestDeps(),
    );
    if (!result.ok) {
      return Response.json(
        { error: result.code, code: result.code },
        { status: ERROR_STATUS[result.code] },
      );
    }
    const [entry] = await searchOpsContractRequests({ id, limit: 1 });
    if (!result.alreadyExecuted) {
      await recordOperatorAudit({
        actorUserId,
        action: "ops.contract_request_executed",
        entityType: entry?.matchedHouseholdId ? "household" : "platform",
        entityId: entry?.matchedHouseholdId ?? undefined,
        metadata: {
          contractRequestId: id,
          status: result.status,
          stripeAction: result.stripeAction,
        },
      });
    }
    return Response.json({
      entry: entry ?? null,
      alreadyExecuted: result.alreadyExecuted,
    });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.contract_requests.execute",
      requestId,
      fallbackMessage: "Could not execute contract request",
    });
  }
}
