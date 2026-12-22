import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runBtcpayRenewalPass } from "@/lib/billing/btcpay-renewal";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);

  if (!isCronAuthorized(request)) {
    return jsonError("Unauthorized", 401, {
      requestId,
      code: "UNAUTHORIZED",
    });
  }

  try {
    const result = await runBtcpayRenewalPass();
    logger.info("btcpay.renewal.cron_complete", { ...result, requestId });
    return jsonOk({ ok: true, ...result }, requestId);
  } catch (error) {
    logger.error("btcpay.renewal.cron_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: "/api/billing/btcpay/renewal-cron",
      requestId,
      tags: { event: "btcpay.renewal.cron_failed" },
    });
    return jsonError("Renewal pass failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
