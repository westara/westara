import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { settleDueReferralRewards } from "@/lib/captain/referral/referral-reward-settle";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";
import { REFERRAL_SETTLE_CRON_MONITOR } from "@/lib/observability/sentry-cron-monitors-shared";
import { withSentryCronMonitor } from "@/lib/observability/with-sentry-cron-monitor";

export const runtime = "nodejs";

/**
 * Settle referral months whose 14-day hold has ended.
 * Vercel cron schedules are UTC. This runs at 08:20 UTC, five minutes after
 * signup-trial expire (08:15 UTC), so it rides that Neon wake.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);

  if (!isCronAuthorized(request)) {
    return jsonError("Unauthorized", 401, {
      requestId,
      code: "UNAUTHORIZED",
    });
  }

  try {
    // Sentry cron monitor: a missing run, a throw, or any per-household
    // failure (`errors > 0`, handled inside the pass) shows up as a failed check-in.
    const settle = await withSentryCronMonitor(
      REFERRAL_SETTLE_CRON_MONITOR,
      () =>
        runCronJob({
          cronPath: REFERRAL_SETTLE_CRON_MONITOR.cronPath,
          handler: () => settleDueReferralRewards(),
          metadata: (result) => ({
            scanned: result.scanned,
            settled: result.settled,
            errors: result.errors,
          }),
        }),
      { isFailure: (result) => result.errors > 0 },
    );
    logger.info("referral.reward_settle.cron_complete", { settle, requestId });
    return jsonOk({ ok: true, settle }, requestId);
  } catch (error) {
    logger.error("referral.reward_settle.cron_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: "/api/referral/settle-cron",
      requestId,
      tags: { event: "referral.reward_settle.cron_failed" },
    });
    return jsonError("Referral reward settle pass failed.", 500, {
      requestId,
    });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
