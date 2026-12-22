import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { getOpsSessionHealth } from "@/lib/ops/ops-session-security";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

/** Counts only: last session cleanup and new-sign-in mails. */
export async function GET(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    const health = await getOpsSessionHealth();
    return Response.json(health);
  } catch (err) {
    logger.error("ops.session_health.failed", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return Response.json(
      { error: "Could not load session health" },
      { status: 500 },
    );
  }
}
