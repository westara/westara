import { getOpsHelpUsefulStats } from "@/lib/ops/help-useful-stats";
import { clampHelpUsefulTopLimit } from "@/lib/ops/help-useful-stats-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/**
 * Help & Learn guide thumbs aggregates — item ids + yes/no counts only.
 * Adjacent to the free-text feedback inbox; does not list vote rows.
 */
export async function GET(request: Request) {
  const access = await requireOpsApiAccess("feedback:view");
  if (access instanceof Response) return access;

  try {
    const url = new URL(request.url);
    const topRaw = Number(url.searchParams.get("top") ?? 15);
    const topLimit = clampHelpUsefulTopLimit(topRaw);
    const report = await getOpsHelpUsefulStats({ topLimit });
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/help-useful]", err);
    return Response.json(
      { error: "Could not load help guide votes" },
      { status: 500 },
    );
  }
}
