import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";
import { purgeExpiredSupportData } from "@/lib/ops/ops-support-purge";

export const runtime = "nodejs";

const CRON_PATH = "/api/ops/support/purge-cron";

/** Delete closed tickets and old public help votes past their horizon. Counts only. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (!isCronAuthorized(request)) {
    return jsonError("Unauthorized", 401, {
      requestId,
      code: "UNAUTHORIZED",
    });
  }

  try {
    const cleanup = await runCronJob({
      cronPath: CRON_PATH,
      handler: () => purgeExpiredSupportData(),
      metadata: (result) => ({
        tickets: result.tickets,
        votes: result.votes,
      }),
    });
    logger.info("cron.support_purge", {
      tickets: cleanup.tickets,
      votes: cleanup.votes,
      requestId,
    });
    return jsonOk({ ok: true, cleanup }, requestId);
  } catch (error) {
    logger.error("cron.support_purge_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: CRON_PATH,
      requestId,
      tags: { event: "cron.support_purge_failed" },
    });
    return jsonError("Support purge failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
