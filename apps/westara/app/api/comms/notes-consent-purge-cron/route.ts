import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { purgeExpiredNotesConsent } from "@/lib/captain/comms/notes-consent-retention";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

const CRON_PATH = "/api/comms/notes-consent-purge-cron";

/**
 * Delete notes consent proof after withdrawal or account deletion, from
 * 1 January of the fourth year after the year it ended. Counts only.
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
      handler: () => purgeExpiredNotesConsent(),
      metadata: (result) => ({
        deleted: result.deleted,
        auditDeleted: result.auditDeleted,
      }),
    });
    logger.info("cron.notes_consent_purge", {
      deleted: cleanup.deleted,
      auditDeleted: cleanup.auditDeleted,
      requestId,
    });
    return jsonOk({ ok: true, cleanup }, requestId);
  } catch (error) {
    logger.error("cron.notes_consent_purge_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: CRON_PATH,
      requestId,
      tags: { event: "cron.notes_consent_purge_failed" },
    });
    return jsonError("Notes consent purge failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
