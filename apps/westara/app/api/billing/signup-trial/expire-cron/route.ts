import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runSignupTrialExpirePass } from "@/lib/billing/signup-trial";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

/**
 * Expire product Solo signup trials whose 34-day window has elapsed → Kostenlos.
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
    const expire = await runCronJob({
      cronPath: "/api/billing/signup-trial/expire-cron",
      handler: () => runSignupTrialExpirePass(),
      metadata: (result) => ({
        scanned: result.scanned,
        expiredToFree: result.expiredToFree,
        errors: result.errors,
      }),
    });
    logger.info("billing.signup_trial.cron_complete", { expire, requestId });
    return jsonOk({ ok: true, expire }, requestId);
  } catch (error) {
    logger.error("billing.signup_trial.cron_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: "/api/billing/signup-trial/expire-cron",
      requestId,
      tags: { event: "billing.signup_trial.cron_failed" },
    });
    return jsonError("Signup trial expire pass failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
