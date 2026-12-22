import { buildOpsInfraHealthReport } from "@/lib/ops/infra-health";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Payment / Start9 infrastructure health snapshot — no secrets. */
export const maxDuration = 30;

export async function GET(request: Request) {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  const refresh =
    new URL(request.url).searchParams.get("refresh") === "1" ||
    new URL(request.url).searchParams.get("refresh") === "true";

  try {
    const report = await buildOpsInfraHealthReport({ forceRefresh: refresh });
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/infra-health]", err);
    return Response.json(
      { error: "Could not load payment infrastructure health" },
      { status: 500 },
    );
  }
}
