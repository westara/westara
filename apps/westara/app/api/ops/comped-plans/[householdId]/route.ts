import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  CompedPlanError,
  grantCompedPlan,
  revokeCompedPlan,
} from "@/lib/billing/comped-plan";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { compedPlanGrantSchema } from "@/lib/validations/comped-plan";

function mapCompedPlanError(
  error: CompedPlanError,
  requestId: string,
): Response {
  const status =
    error.code === "HOUSEHOLD_NOT_FOUND"
      ? 404
      : error.code === "SOVEREIGN_HOUSEHOLD" || error.code === "NOT_COMPED"
        ? 400
        : 500;
  return jsonApiError(
    { error: error.code, code: error.code, requestId },
    status,
  );
}

/** Grant complimentary plan — billing staff only. */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("billing:comped", { requestId });
  if (userId instanceof Response) return userId;

  const { householdId } = await ctx.params;
  const body = (await req.json().catch(() => null)) as unknown;
  const parsed = compedPlanGrantSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const until = parsed.data.until
    ? new Date(`${parsed.data.until}T23:59:59.999Z`)
    : null;
  if (until && Number.isNaN(until.getTime())) {
    return Response.json({ error: "Invalid until date" }, { status: 400 });
  }

  try {
    await grantCompedPlan({
      householdId,
      planId: parsed.data.plan,
      until,
      note: parsed.data.note ?? null,
    });

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.comped_grant",
      entityType: "household",
      entityId: householdId,
      metadata: {
        plan: parsed.data.plan,
        until: parsed.data.until ?? null,
        note: parsed.data.note ?? null,
      },
    });

    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof CompedPlanError) {
      return mapCompedPlanError(err, requestId);
    }
    console.error("[api/ops/comped-plans grant]", err);
    return Response.json(
      { error: "Could not grant comped plan" },
      { status: 500 },
    );
  }
}

/** Revoke complimentary plan — billing staff only. */
export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(_req);
  const userId = await requireOpsApiAccess("billing:comped", { requestId });
  if (userId instanceof Response) return userId;

  const { householdId } = await ctx.params;

  try {
    await revokeCompedPlan(householdId);

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.comped_revoke",
      entityType: "household",
      entityId: householdId,
    });

    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof CompedPlanError) {
      return mapCompedPlanError(err, requestId);
    }
    console.error("[api/ops/comped-plans revoke]", err);
    return Response.json(
      { error: "Could not revoke comped plan" },
      { status: 500 },
    );
  }
}
