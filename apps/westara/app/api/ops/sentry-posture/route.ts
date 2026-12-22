import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { buildOpsSentryPostureReport } from "@/lib/ops/sentry-ops";

/** Read-only Sentry posture + optional Issues list — no DSN secrets in body. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const report = await buildOpsSentryPostureReport();
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.sentry_view",
      metadata: {
        status: report.status,
        dsnConfigured: report.dsnConfigured,
        orgConfigured: report.orgConfigured,
        issuesCount: report.recentIssues?.length ?? null,
      },
    });
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/sentry-posture]", err);
    return Response.json(
      { error: "Could not load Sentry posture" },
      { status: 500 },
    );
  }
}
