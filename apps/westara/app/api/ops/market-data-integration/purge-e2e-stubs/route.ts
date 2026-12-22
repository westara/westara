import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  countE2ePriceCacheStubs,
  deleteE2ePriceCacheStubs,
} from "@/lib/captain/pricing/price-cache-admin";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

/** Delete global price_cache rows with source=e2e_stub (Playwright pollution). */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    await consumeUserRateLimit(userId, "ops_market_data_probe");
    const before = await countE2ePriceCacheStubs();
    if (before.count === 0) {
      return Response.json({
        ok: true,
        deleted: 0,
        message: "No e2e_stub rows in price_cache",
      });
    }

    const { deleted } = await deleteE2ePriceCacheStubs();
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.market_data_purge_e2e_stubs",
      metadata: {
        deleted,
        previousCount: before.count,
        latestFetchedAt: before.latestFetchedAt,
      },
    });
    return Response.json({
      ok: true,
      deleted,
      message: `Deleted ${deleted} e2e_stub price_cache row(s)`,
    });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const message =
      err instanceof Error ? err.message : "Could not purge e2e stubs";
    logger.error("ops.market_data_purge_e2e_stubs.failed", { message });
    return Response.json(
      { error: "Could not purge e2e_stub price_cache rows" },
      { status: 500 },
    );
  }
}
