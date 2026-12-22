import { buildPlatformAiUsageReport } from "@/lib/captain/ai/ai-usage-report";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Cross-household AI usage — platform staff only. */
export async function GET(req: Request) {
  const userId = await requireOpsApiAccess("platform:ai_usage");
  if (userId instanceof Response) return userId;

  const { searchParams } = new URL(req.url);
  const days = Number(searchParams.get("days") ?? "30");

  try {
    const report = await buildPlatformAiUsageReport(days);

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.ai_usage_view",
      metadata: { windowDays: report.windowDays },
    });

    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/ai-usage]", err);
    return Response.json({ error: "Could not load AI usage" }, { status: 500 });
  }
}
