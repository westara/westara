import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { purgeExpiredFeedback } from "@/lib/captain/feedback/feedback-retention";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

const CRON_PATH = "/api/feedback/purge-cron";

/** Delete feedback rows 12 months after they were created. Counts only. */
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
      handler: () => purgeExpiredFeedback(),
      metadata: (result) => ({
        deleted: result.deleted,
      }),
    });
    logger.info("cron.feedback_purge", { deleted: cleanup.deleted, requestId });
    return jsonOk({ ok: true, cleanup }, requestId);
  } catch (error) {
    logger.error("cron.feedback_purge_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: CRON_PATH,
      requestId,
      tags: { event: "cron.feedback_purge_failed" },
    });
    return jsonError("Feedback purge failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
