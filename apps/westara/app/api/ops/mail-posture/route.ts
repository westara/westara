import { buildOpsMailPostureReport } from "@/lib/ops/mail-posture";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Read-only mail env + static runbook — no secrets, no vendor probes. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const report = buildOpsMailPostureReport();
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/mail-posture]", err);
    return Response.json(
      { error: "Could not load mail posture" },
      { status: 500 },
    );
  }
}
