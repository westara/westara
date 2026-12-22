import { getOpsImportStats } from "@/lib/ops/import-stats";
import { clampImportStatsWindowDays } from "@/lib/ops/import-stats-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Portfolio + bank file import health — aggregates only, no PII. */
export async function GET(request: Request) {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const url = new URL(request.url);
    const daysRaw = Number(url.searchParams.get("days") ?? 7);
    const windowDays = clampImportStatsWindowDays(daysRaw);
    const report = await getOpsImportStats({ windowDays });
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/import-stats]", err);
    return Response.json(
      { error: "Could not load import stats" },
      { status: 500 },
    );
  }
}
