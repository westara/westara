import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { probeOpsXbtReference } from "@/lib/ops/market-data-xbt";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

/** XBT* daily-reference probe. Shares the one-minute xbt.live cache. No secrets. */
export const maxDuration = 30;

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    await consumeUserRateLimit(userId, "ops_xbt_reference_probe");
    const probe = await probeOpsXbtReference();
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.xbt_reference_probe",
      metadata: {
        ok: probe.ok,
        fxOk: probe.fxOk,
        referenceDate: probe.referenceDate,
      },
    });
    return Response.json({ probe });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const message = err instanceof Error ? err.message : "XBT probe failed";
    logger.error("ops.xbt_reference_probe.failed", { message });
    return Response.json(
      { error: "Could not probe the XBT reference" },
      { status: 500 },
    );
  }
}
