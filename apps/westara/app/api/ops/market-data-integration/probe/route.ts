import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { runOpsMarketDataProviderProbe } from "@/lib/ops/market-data-provider-probe";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

/** Live platform quote-provider probe — no secrets in the response. */
export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    await consumeUserRateLimit(userId, "ops_market_data_probe");
    const report = await runOpsMarketDataProviderProbe();
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.market_data_provider_probe",
      metadata: {
        ok: report.summary.ok,
        failed: report.summary.failed,
        skipped: report.summary.skipped,
        rateLimited: report.summary.rateLimited,
        stocksPathHealthy: report.summary.stocksPathHealthy,
        bitcoinPathHealthy: report.summary.bitcoinPathHealthy,
      },
    });
    return Response.json({ report });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const message =
      err instanceof Error ? err.message : "Provider probe failed";
    logger.error("ops.market_data_provider_probe.failed", { message });
    return Response.json(
      { error: "Could not probe market data providers" },
      { status: 500 },
    );
  }
}
