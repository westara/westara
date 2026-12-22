import { buildOpsLegalPostureReport } from "@/lib/ops/legal-posture";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Public legal posture (Impressum / privacy / terms) — no secrets, no tenant data. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const report = await buildOpsLegalPostureReport();
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/legal-posture]", err);
    return Response.json(
      { error: "Could not load legal posture" },
      { status: 500 },
    );
  }
}
