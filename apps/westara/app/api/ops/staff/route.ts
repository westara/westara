import { resolveRequestId } from "@/lib/api/request-id-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireSuperAdminApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  listStaffDirectory,
  replaceStaffRoles,
  resolveStaffUserId,
} from "@/lib/ops/staff-directory";
import { opsStaffGrantSchema } from "@/lib/validations/ops";

export async function GET(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await requireSuperAdminApiAccess({ requestId });
  if (userId instanceof Response) return userId;

  const { searchParams } = new URL(req.url);
  const includeRevoked = searchParams.get("includeRevoked") === "1";

  const staff = await listStaffDirectory({ includeRevoked });
  return Response.json({ staff });
}

export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const actorId = await requireSuperAdminApiAccess({ requestId });
  if (actorId instanceof Response) return actorId;

  const body = await req.json().catch(() => null);
  const parsed = opsStaffGrantSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const targetUserId = await resolveStaffUserId(parsed.data.emailOrUserId);
  if (!targetUserId) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  await replaceStaffRoles({
    userId: targetUserId,
    role: parsed.data.role,
    grantedBy: actorId,
    note: parsed.data.note ?? null,
  });

  await recordOperatorAudit({
    actorUserId: actorId,
    action: "ops.staff_role_granted",
    entityType: "user",
    entityId: targetUserId,
    metadata: {
      role: parsed.data.role,
      note: parsed.data.note?.trim() || null,
    },
  });

  return Response.json({ ok: true, userId: targetUserId });
}
