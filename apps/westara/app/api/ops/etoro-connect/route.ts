import { logger } from "@/lib/logger";
import { loadEtoroConnectPlatformSummary } from "@/lib/ops/etoro-connect-ops";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** eToro Read-key connect posture — never keys, CID, or usernames. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const report = await loadEtoroConnectPlatformSummary();
    return Response.json({ report });
  } catch (err) {
    logger.warn("ops.etoro_connect_load_failed", {
      message: err instanceof Error ? err.message.slice(0, 200) : "error",
    });
    return Response.json(
      { error: "Could not load eToro connect status" },
      { status: 500 },
    );
  }
}
