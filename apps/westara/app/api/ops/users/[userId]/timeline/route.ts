import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { loadCustomerTimeline } from "@/lib/ops/customer-timeline";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

const ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Read-only lifecycle timeline for one captain. Staff gate matches /ops. */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ userId: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("tenant:view", { requestId });
  if (actorUserId instanceof Response) return actorUserId;

  const { userId } = await ctx.params;
  if (!ID_RE.test(userId)) {
    return Response.json({ error: "Invalid user id" }, { status: 400 });
  }

  const householdId = new URL(req.url).searchParams.get("householdId");
  if (householdId && !ID_RE.test(householdId)) {
    return Response.json({ error: "Invalid household id" }, { status: 400 });
  }

  try {
    const timeline = await loadCustomerTimeline(
      userId,
      new Date(),
      householdId,
    );
    if (!timeline) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId,
      action: "ops.tenant_timeline_view",
      entityType: "user",
      entityId: userId,
    });

    return Response.json(timeline);
  } catch (err) {
    return mapApiError(err, {
      route: "ops.users.userId.timeline",
      requestId,
      fallbackMessage: "Could not load the timeline",
    });
  }
}
