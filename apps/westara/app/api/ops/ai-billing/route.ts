import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { buildOpsXaiBillingReport } from "@/lib/ops/xai-billing";

/** Live platform xAI team billing (Management API) — platform staff only. */
export async function GET(req: Request) {
  const userId = await requireOpsApiAccess("platform:ai_usage");
  if (userId instanceof Response) return userId;

  const { searchParams } = new URL(req.url);
  const forceRefresh = searchParams.get("refresh") === "1";

  try {
    const report = await buildOpsXaiBillingReport({ forceRefresh });

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.ai_billing_view",
      metadata: {
        status: report.status,
        managementKeyConfigured: report.config.managementKeyConfigured,
        teamIdConfigured: report.config.teamIdConfigured,
      },
    });

    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/ai-billing]", err);
    return Response.json(
      { error: "Could not load xAI billing" },
      { status: 500 },
    );
  }
}
