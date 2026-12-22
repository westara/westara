import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { probeXbtIndexerHops } from "@/lib/ops/ops-xbt-indexer-probe";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

/** Bitcoin XBT indexer check. Public hosts only. No zpub, address, or balance. */
export const maxDuration = 30;

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    await consumeUserRateLimit(userId, "ops_xbt_indexer_probe");
    const probe = await probeXbtIndexerHops();
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.xbt_indexer_probe",
      metadata: {
        ok: probe.ok,
        answeringHost: probe.answeringHost,
        hops: probe.hops.length,
      },
    });
    return Response.json({ probe });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const message = err instanceof Error ? err.message : "probe failed";
    logger.error("ops.xbt_indexer_probe.failed", { message });
    return Response.json(
      { error: "Could not check the Bitcoin XBT indexer" },
      { status: 500 },
    );
  }
}
