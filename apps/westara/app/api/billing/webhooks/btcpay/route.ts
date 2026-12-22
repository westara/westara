import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  BtcpayWebhookVerificationError,
  handleBtcpayWebhook,
} from "@/lib/billing/btcpay-webhook-handler";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const signature =
    request.headers.get("btcpay-sig") ?? request.headers.get("BTCPay-Sig");
  const payload = await request.text();

  try {
    await handleBtcpayWebhook(payload, signature);
    return jsonOk({ received: true }, requestId);
  } catch (error) {
    if (error instanceof BtcpayWebhookVerificationError) {
      return jsonError(error.message, 400, { requestId });
    }
    if (
      error instanceof Error &&
      error.message === "BTCPAY_WEBHOOK_INVALID_JSON"
    ) {
      return jsonError(error.message, 400, { requestId });
    }
    logger.error("billing.btcpay.webhook.handler_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: "billing.webhooks.btcpay",
      requestId,
      tags: { event: "billing.btcpay.webhook.handler_failed" },
    });
    return jsonError("Webhook handler failed.", 500, { requestId });
  }
}
