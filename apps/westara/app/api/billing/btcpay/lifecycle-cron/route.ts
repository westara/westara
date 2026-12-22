import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runBtcpayExpirePass } from "@/lib/billing/btcpay-expire";
import { runBtcpayRenewalPass } from "@/lib/billing/btcpay-renewal";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

/**
 * Combined BTCPay lifecycle: renewals (invoice + email) then expire/past_due.
 * Prefer this single cron over separate endpoints in production.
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
    const lifecycle = await runCronJob({
      cronPath: "/api/billing/btcpay/lifecycle-cron",
      handler: async () => {
        const renewal = await runBtcpayRenewalPass();
        const expire = await runBtcpayExpirePass();
        return { renewal, expire };
      },
      metadata: (result) => ({
        scanned: result.renewal.scanned + result.expire.scanned,
        invoicesCreated: result.renewal.invoicesCreated,
        emailsSent: result.renewal.emailsSent,
        markedPastDue: result.expire.markedPastDue,
        expiredToFree: result.expire.expiredToFree,
        errors: result.renewal.errors + result.expire.errors,
      }),
    });
    logger.info("btcpay.lifecycle.cron_complete", {
      ...lifecycle,
      requestId,
    });
    return jsonOk({ ok: true, ...lifecycle }, requestId);
  } catch (error) {
    logger.error("btcpay.lifecycle.cron_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: "/api/billing/btcpay/lifecycle-cron",
      requestId,
      tags: { event: "btcpay.lifecycle.cron_failed" },
    });
    return jsonError("Lifecycle pass failed.", 500, { requestId });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
