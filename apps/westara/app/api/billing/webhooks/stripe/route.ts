import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { runWithStripeAccountMode } from "@/lib/billing/stripe-client";
import {
  constructStripeEvent,
  handleStripeWebhookEvent,
  WebhookVerificationError,
} from "@/lib/billing/webhook-handler";
import { WebhookClaimInFlightError } from "@/lib/billing/webhook-idempotency-shared";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const signature = request.headers.get("stripe-signature");
  const payload = await request.text();

  try {
    const verified = await constructStripeEvent(payload, signature);
    await runWithStripeAccountMode(verified.mode, () =>
      handleStripeWebhookEvent(verified.event),
    );
    return jsonOk({ received: true }, requestId);
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      return jsonError(error.message, 400, { requestId });
    }
    if (error instanceof WebhookClaimInFlightError) {
      // Non-2xx so Stripe redelivers; a stale claim becomes reclaimable.
      return jsonError("Webhook event in progress.", 409, { requestId });
    }
    logger.error("billing.webhook.handler_failed", {
      requestId,
      error: error instanceof Error ? error.message : "unknown",
    });
    reportException(error, {
      route: "billing.webhooks.stripe",
      requestId,
      tags: { event: "billing.webhook.handler_failed" },
    });
    return jsonError("Webhook handler failed.", 500, { requestId });
  }
}
