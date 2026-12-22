import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { getOpsArchivedTenantDetail } from "@/lib/ops/tenant-billing-archive";

/** Archived billing snapshot for a deleted household — metadata only. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ archiveId: string }> },
) {
  const userId = await requireOpsApiAccess("tenant:view");
  if (userId instanceof Response) return userId;

  const { archiveId } = await ctx.params;

  try {
    const household = await getOpsArchivedTenantDetail(archiveId);
    if (!household) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.tenant_archive_view",
      entityType: "household",
      entityId: household.householdId,
      metadata: {
        archiveId,
        archivedAt: household.archivedAt,
        archiveReason: household.archiveReason,
      },
    });

    return Response.json({ household });
  } catch (err) {
    console.error("[api/ops/tenants/archive]", err);
    return Response.json(
      { error: "Could not load archived household" },
      { status: 500 },
    );
  }
}
