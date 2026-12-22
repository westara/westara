import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { purgeMcpRetention } from "@/lib/captain/mcp/mcp-retention";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

export const maxDuration = 60;

const CRON_PATH = "/api/mcp/retention-cron";

/** Delete MCP audit rows (12 months), dead tokens, and discovery limiter rows (7 days). Counts only. */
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
      handler: () => purgeMcpRetention(),
      metadata: (result) => ({
        auditDeleted: result.auditDeleted,
        tokensDeleted: result.tokensDeleted,
        limiterDeleted: result.limiterDeleted,
        limiterCapped: result.limiterCapped,
        ...(result.limiterError ? { limiterError: result.limiterError } : {}),
      }),
    });
    logger.info("cron.mcp_retention", { ...cleanup, requestId });
    return jsonOk({ ok: true, cleanup }, requestId);
  } catch (error) {
    logger.error("cron.mcp_retention_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: CRON_PATH,
      requestId,
      tags: { event: "cron.mcp_retention_failed" },
    });
    return jsonError("MCP retention failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
