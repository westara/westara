import { searchCompedHouseholds } from "@/lib/billing/comped-plan";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { compedPlanSearchSchema } from "@/lib/validations/comped-plan";

/** Complimentary plan search — billing staff only. */
export async function GET(req: Request) {
  const userId = await requireOpsApiAccess("billing:comped");
  if (userId instanceof Response) return userId;

  const { searchParams } = new URL(req.url);
  const parsed = compedPlanSearchSchema.safeParse({
    q: searchParams.get("q") ?? undefined,
  });
  if (!parsed.success) {
    return Response.json({ error: "Invalid query" }, { status: 400 });
  }

  try {
    const households = await searchCompedHouseholds(parsed.data.q);

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.comped_search",
      metadata: {
        hasQuery: Boolean(parsed.data.q?.trim()),
        resultCount: households.length,
      },
    });

    return Response.json({ households });
  } catch (err) {
    console.error("[api/ops/comped-plans]", err);
    return Response.json(
      { error: "Could not search comped households" },
      { status: 500 },
    );
  }
}
