import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";
import { closeWaitingSupportTickets } from "@/lib/ops/ops-support-waiting";

export const runtime = "nodejs";

const CRON_PATH = "/api/ops/support/waiting-close-cron";

/** Close tickets that stayed waiting for 7 Berlin days. Counts only. */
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
      handler: () => closeWaitingSupportTickets(),
      metadata: (result) => ({
        closed: result.closed,
      }),
    });
    logger.info("cron.support_waiting_close", {
      closed: cleanup.closed,
      requestId,
    });
    return jsonOk({ ok: true, cleanup }, requestId);
  } catch (error) {
    logger.error("cron.support_waiting_close_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: CRON_PATH,
      requestId,
      tags: { event: "cron.support_waiting_close_failed" },
    });
    return jsonError("Support waiting close failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
