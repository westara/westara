import { buildOpsMarketDataIntegrationReport } from "@/lib/ops/market-data-integration";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Read-only platform quote-provider wiring — not captain BYOK. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const report = await buildOpsMarketDataIntegrationReport();
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.market_data_integration_view",
      metadata: {
        readiness: report.readiness,
        deploymentMode: report.deploymentMode,
      },
    });
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/market-data-integration]", err);
    return Response.json(
      { error: "Could not load market data integration status" },
      { status: 500 },
    );
  }
}
