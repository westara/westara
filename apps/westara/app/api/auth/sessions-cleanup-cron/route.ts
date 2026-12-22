import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runCaptainSessionCleanup } from "@/lib/auth/captain-session-cleanup";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";
import { purgeBotDigestAudit } from "@/lib/ops/bot-digest";

export const runtime = "nodejs";

const CRON_PATH = "/api/auth/sessions-cleanup-cron";

/**
 * Delete session rows revoked or idle for 30 days, security-mail send
 * records older than 90 days, expired or used step-up tokens, and
 * ops.bot_digest_read audit rows older than 24 h.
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
    const cleanup = await runCronJob({
      cronPath: CRON_PATH,
      handler: async () => {
        const result = await runCaptainSessionCleanup();
        // Bot digest audit rows (keyed client hash) live max 24 h (L-61 M5b).
        await purgeBotDigestAudit();
        return result;
      },
      metadata: (result) => ({
        sessionsDeleted: result.sessionsDeleted,
        mailSendsDeleted: result.mailSendsDeleted,
        stepupDeleted: result.stepupDeleted,
      }),
    });
    logger.info("auth.sessions_cleanup.cron_complete", { cleanup, requestId });
    return jsonOk({ ok: true, cleanup }, requestId);
  } catch (error) {
    logger.error("auth.sessions_cleanup.cron_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: CRON_PATH,
      requestId,
      tags: { event: "auth.sessions_cleanup.cron_failed" },
    });
    return jsonError("Session cleanup failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
