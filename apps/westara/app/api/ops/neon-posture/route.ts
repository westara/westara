import { buildOpsNeonPostureReport } from "@/lib/ops/neon-ops";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Read-only Database health + Neon cost signals — no secrets in body. */
export async function GET(request: Request) {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  const includeRuntime =
    new URL(request.url).searchParams.get("runtime") !== "0";

  try {
    const report = await buildOpsNeonPostureReport({ includeRuntime });
    if (includeRuntime) {
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.neon_view",
        metadata: {
          status: report.status,
          healthStatus: report.health?.status ?? null,
          runtimeProbed: report.runtimeProbed,
          usageStatus: report.usage.status,
          consumptionReady: report.config.consumptionReady,
          cuHours: report.cost?.totals.cuHours ?? null,
          projects: report.cost?.projects.length ?? 0,
        },
      });
    }
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/neon-posture]", err);
    return Response.json(
      { error: "Could not load Database posture" },
      { status: 500 },
    );
  }
}
