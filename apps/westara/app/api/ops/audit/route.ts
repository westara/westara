import { searchOperatorAuditLog } from "@/lib/ops/operator-audit-viewer";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { getStaffRolesForUser } from "@/lib/ops/staff-roles";
import { opsAuditSearchSchema } from "@/lib/validations/ops";

/** Operator audit log — ops.* actions only, role-scoped. */
export async function GET(req: Request) {
  const userId = await requireOpsApiAccess("audit:view");
  if (userId instanceof Response) return userId;

  const { searchParams } = new URL(req.url);
  const parsed = opsAuditSearchSchema.safeParse({
    action: searchParams.get("action") ?? undefined,
    actionCategory: searchParams.get("actionCategory") ?? undefined,
    actorEmail: searchParams.get("actorEmail") ?? undefined,
    actorUserId: searchParams.get("actorUserId") ?? undefined,
    entityId: searchParams.get("entityId") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return Response.json({ error: "Invalid query" }, { status: 400 });
  }

  const roles = await getStaffRolesForUser(userId);
  const from = parsed.data.from
    ? new Date(`${parsed.data.from}T00:00:00.000Z`)
    : undefined;
  const to = parsed.data.to
    ? new Date(`${parsed.data.to}T23:59:59.999Z`)
    : undefined;

  try {
    const entries = await searchOperatorAuditLog({
      roles,
      action: parsed.data.action,
      actionCategory: parsed.data.actionCategory,
      actorEmail: parsed.data.actorEmail,
      actorUserId: parsed.data.actorUserId,
      entityId: parsed.data.entityId,
      from,
      to,
      limit: parsed.data.limit,
    });

    return Response.json({ entries });
  } catch (err) {
    console.error("[api/ops/audit]", err);
    return Response.json(
      { error: "Could not load audit log" },
      { status: 500 },
    );
  }
}
