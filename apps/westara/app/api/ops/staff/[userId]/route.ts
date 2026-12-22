import { eq } from "drizzle-orm";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { withServiceDb } from "@/lib/db";
import { staffRoles } from "@/lib/db/staff-schema";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireSuperAdminApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  replaceStaffRoles,
  softRevokeStaffRoles,
  updateStaffRoleNote,
} from "@/lib/ops/staff-directory";
import { getStaffRolesForUser } from "@/lib/ops/staff-roles";
import { opsStaffUpdateSchema } from "@/lib/validations/ops";

type RouteContext = { params: Promise<{ userId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  const requestId = resolveRequestId(req);
  const actorId = await requireSuperAdminApiAccess({ requestId });
  if (actorId instanceof Response) return actorId;

  const { userId: targetUserId } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = opsStaffUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const previousRoles = await getStaffRolesForUser(targetUserId);

  if (parsed.data.role) {
    let note = parsed.data.note;
    if (note === undefined) {
      const row = await withServiceDb(async (db) =>
        db
          .select({ note: staffRoles.note })
          .from(staffRoles)
          .where(eq(staffRoles.userId, targetUserId))
          .limit(1),
      );
      note = row[0]?.note ?? null;
    }

    await replaceStaffRoles({
      userId: targetUserId,
      role: parsed.data.role,
      grantedBy: actorId,
      note,
    });
  } else if (parsed.data.note !== undefined) {
    const role = previousRoles[0];
    if (!role) {
      return Response.json(
        { error: "No staff role to update" },
        { status: 404 },
      );
    }
    await updateStaffRoleNote({
      userId: targetUserId,
      role,
      note: parsed.data.note,
    });
  }

  await recordOperatorAudit({
    actorUserId: actorId,
    action: "ops.staff_role_updated",
    entityType: "user",
    entityId: targetUserId,
    metadata: {
      previousRoles,
      role: parsed.data.role ?? null,
      note: parsed.data.note ?? null,
    },
  });

  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, context: RouteContext) {
  const requestId = resolveRequestId(_req);
  const actorId = await requireSuperAdminApiAccess({ requestId });
  if (actorId instanceof Response) return actorId;

  const { userId: targetUserId } = await context.params;
  const previousRoles = await getStaffRolesForUser(targetUserId);

  const revokedAt = await softRevokeStaffRoles(targetUserId);
  if (!revokedAt) {
    return Response.json({ error: "No active staff role" }, { status: 404 });
  }

  await recordOperatorAudit({
    actorUserId: actorId,
    action: "ops.staff_role_revoked",
    entityType: "user",
    entityId: targetUserId,
    metadata: { previousRoles, revokedAt },
  });

  return Response.json({ ok: true, revokedAt });
}
