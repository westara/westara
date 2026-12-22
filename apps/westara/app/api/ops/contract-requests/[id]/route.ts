import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { updateOpsContractRequest } from "@/lib/ops/contract-requests-ops";
import { opsContractRequestUpdateSchema } from "@/lib/ops/contract-requests-ops-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mark processed / append an operator note. */
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("contracts:manage", {
    requestId,
  });
  if (actorUserId instanceof Response) return actorUserId;

  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) {
    return Response.json({ error: "Invalid id" }, { status: 400 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = opsContractRequestUpdateSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  try {
    const entry = await updateOpsContractRequest(id, actorUserId, parsed.data);
    if (!entry) return Response.json({ error: "Not found" }, { status: 404 });
    await recordOperatorAudit({
      actorUserId,
      action: "ops.contract_request_updated",
      entityType: entry.matchedHouseholdId ? "household" : "platform",
      entityId: entry.matchedHouseholdId ?? undefined,
      metadata: {
        contractRequestId: entry.id,
        action: parsed.data.action,
        status: entry.status,
      },
    });
    return Response.json({ entry });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.contract_requests.id",
      requestId,
      fallbackMessage: "Could not update contract request",
    });
  }
}
