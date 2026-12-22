import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { searchOpsArchivedTenants } from "@/lib/ops/tenant-billing-archive";
import { searchOpsOrphanOwners } from "@/lib/ops/tenant-delete";
import { searchOpsTenants } from "@/lib/ops/tenant-search";
import { opsTenantSearchSchema } from "@/lib/validations/ops";

/** Tenant search — safe metadata only; support/billing/platform staff. */
export async function GET(req: Request) {
  const userId = await requireOpsApiAccess("tenant:search");
  if (userId instanceof Response) return userId;

  const { searchParams } = new URL(req.url);
  const parsed = opsTenantSearchSchema.safeParse({
    q: searchParams.get("q") ?? "",
  });
  if (!parsed.success) {
    return Response.json({ error: "Invalid query" }, { status: 400 });
  }

  try {
    const q = parsed.data.q.trim();
    const browsing = q.length === 0;

    // Browse mode: recent actives only (no archived/orphan noise until you search).
    const [households, archivedHouseholds, orphanOwners] = browsing
      ? [await searchOpsTenants(""), [], []]
      : await Promise.all([
          searchOpsTenants(q),
          searchOpsArchivedTenants(q),
          searchOpsOrphanOwners(q),
        ]);

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.tenant_search",
      metadata: {
        queryLength: q.length,
        browsing,
        resultCount: households.length,
        archivedResultCount: archivedHouseholds.length,
        orphanOwnerCount: orphanOwners.length,
      },
    });

    return Response.json({
      query: q,
      browsing,
      households,
      archivedHouseholds,
      orphanOwners,
    });
  } catch (err) {
    console.error("[api/ops/tenants]", err);
    return Response.json(
      { error: "Could not search tenants" },
      { status: 500 },
    );
  }
}
