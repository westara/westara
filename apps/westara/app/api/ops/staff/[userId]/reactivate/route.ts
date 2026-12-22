import { resolveRequestId } from "@/lib/api/request-id-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireSuperAdminApiAccess } from "@/lib/ops/saas-ops-guard";
import { reactivateStaffRoles } from "@/lib/ops/staff-directory";
import { getStaffRolesForUser } from "@/lib/ops/staff-roles";

type RouteContext = { params: Promise<{ userId: string }> };

export async function POST(_req: Request, context: RouteContext) {
  const requestId = resolveRequestId(_req);
  const actorId = await requireSuperAdminApiAccess({ requestId });
  if (actorId instanceof Response) return actorId;

  const { userId: targetUserId } = await context.params;
  const reactivated = await reactivateStaffRoles(targetUserId);
  if (!reactivated) {
    return Response.json({ error: "No revoked staff role" }, { status: 404 });
  }

  const roles = await getStaffRolesForUser(targetUserId);

  await recordOperatorAudit({
    actorUserId: actorId,
    action: "ops.staff_role_granted",
    entityType: "user",
    entityId: targetUserId,
    metadata: {
      reactivated: true,
      role: roles[0] ?? null,
    },
  });

  return Response.json({ ok: true });
}
