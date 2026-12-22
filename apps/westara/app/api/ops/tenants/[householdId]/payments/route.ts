import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { getOpsTenantPayments } from "@/lib/ops/tenant-payments";

const HOUSEHOLD_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Read-only payment timeline for tenant support — Stripe + BTCPay + consent. */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("tenant:view", { requestId });
  if (userId instanceof Response) return userId;

  const { householdId } = await ctx.params;
  if (!HOUSEHOLD_ID_RE.test(householdId)) {
    return Response.json({ error: "Invalid household id" }, { status: 400 });
  }

  try {
    const payments = await getOpsTenantPayments(householdId);
    if (!payments) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.tenant_payments_view",
      entityType: "household",
      entityId: householdId,
    });

    return Response.json(payments);
  } catch (err) {
    return mapApiError(err, {
      route: "ops.tenants.householdId.payments",
      requestId,
      fallbackMessage: "Could not load payments",
    });
  }
}
