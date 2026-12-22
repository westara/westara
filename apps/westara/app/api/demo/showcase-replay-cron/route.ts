import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { runShowcaseDailyReplay } from "@/lib/demo/showcase-daily-replay";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

export const maxDuration = 60;

const CRON_PATH = "/api/demo/showcase-replay-cron";

/** Write today's Berlin snapshot for the Showcase household only. Counts only. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (!isCronAuthorized(request)) {
    return jsonError("Unauthorized", 401, {
      requestId,
      code: "UNAUTHORIZED",
    });
  }

  try {
    const replay = await runCronJob({
      cronPath: CRON_PATH,
      handler: () => runShowcaseDailyReplay(),
      metadata: (result) =>
        result.skipped
          ? { skipped: true, reason: result.reason, date: result.date }
          : {
              date: result.date,
              snapshotsWritten: result.snapshotsWritten,
              activityMoved: result.activityMoved,
            },
    });
    logger.info("cron.showcase_replay", { ...replay, requestId });
    return jsonOk({ ok: true, replay }, requestId);
  } catch (error) {
    logger.error("cron.showcase_replay_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: CRON_PATH,
      requestId,
      tags: { event: "cron.showcase_replay_failed" },
    });
    return jsonError("Showcase replay failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
