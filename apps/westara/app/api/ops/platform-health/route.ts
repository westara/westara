import { buildOpsPlatformHealthReport } from "@/lib/ops/platform-health";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Platform operational health — no tenant PII. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const report = await buildOpsPlatformHealthReport();
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/platform-health]", err);
    return Response.json(
      { error: "Could not load platform health" },
      { status: 500 },
    );
  }
}
