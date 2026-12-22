import { getOperatorAuditEntry } from "@/lib/ops/operator-audit-viewer";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { getStaffRolesForUser } from "@/lib/ops/staff-roles";

/** Single operator audit entry detail. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const userId = await requireOpsApiAccess("audit:view");
  if (userId instanceof Response) return userId;

  const { id: idRaw } = await ctx.params;
  const id = Number(idRaw);
  if (!Number.isFinite(id) || id <= 0) {
    return Response.json({ error: "Invalid id" }, { status: 400 });
  }

  const roles = await getStaffRolesForUser(userId);

  try {
    const entry = await getOperatorAuditEntry(roles, id);
    if (!entry) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    return Response.json({ entry });
  } catch (err) {
    console.error("[api/ops/audit/detail]", err);
    return Response.json(
      { error: "Could not load audit entry" },
      { status: 500 },
    );
  }
}
