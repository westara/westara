import { retryQueuedPosthogDeletions } from "@/lib/analytics/posthog-person-delete";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

const CRON_PATH = "/api/analytics/posthog-deletion-retry-cron";

/** Retry queued PostHog person/event deletions (L-67 step 5). Counts only. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (!isCronAuthorized(request)) {
    return jsonError("Unauthorized", 401, { requestId, code: "UNAUTHORIZED" });
  }
  try {
    const result = await runCronJob({
      cronPath: CRON_PATH,
      handler: () => retryQueuedPosthogDeletions(),
      metadata: (r) => ({ ...r }),
    });
    logger.info("cron.posthog_deletion_retry", { ...result, requestId });
    return jsonOk({ ok: true, result }, requestId);
  } catch (error) {
    logger.error("cron.posthog_deletion_retry_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: CRON_PATH,
      requestId,
      tags: { event: "cron.posthog_deletion_retry_failed" },
    });
    return jsonError("PostHog deletion retry failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
