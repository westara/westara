import "server-only";

import { eq } from "drizzle-orm";
import {
  activateSubscriptionFromBtcpayInvoice,
  markBtcpayInvoiceFailed,
  markBtcpayInvoiceProcessing,
} from "@/lib/billing/btcpay-activate";
import { isBtcpayActivateRetryable } from "@/lib/billing/btcpay-errors";
import {
  BTCPAY_WEBHOOK_TYPES,
  isBtcpayFailedWebhookType,
  isBtcpaySettledWebhookType,
} from "@/lib/billing/btcpay-shared";
import {
  BtcpayWebhookVerificationError,
  verifyBtcpayWebhookSignature,
} from "@/lib/billing/btcpay-signature";
import { btcpayWebhookEventId } from "@/lib/billing/btcpay-webhook-signature-shared";
import {
  getBtcpayStoreId,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { runWebhookIdempotencyFlow } from "@/lib/billing/webhook-idempotency-shared";
import { withServiceDb } from "@/lib/db";
import { billingBtcpayEvents } from "@/lib/db/billing-schema";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export {
  BtcpayWebhookVerificationError,
  verifyBtcpayWebhookSignature,
} from "@/lib/billing/btcpay-signature";

export type BtcpayWebhookPayload = {
  deliveryId?: string;
  webhookId?: string;
  originalDeliveryId?: string;
  isRedelivery?: boolean;
  type?: string;
  timestamp?: number;
  storeId?: string;
  invoiceId?: string;
  metadata?: Record<string, unknown>;
};

export function parseBtcpayWebhookPayload(
  rawBody: string,
): BtcpayWebhookPayload {
  try {
    return JSON.parse(rawBody) as BtcpayWebhookPayload;
  } catch {
    throw new Error("BTCPAY_WEBHOOK_INVALID_JSON");
  }
}

/**
 * Reject webhooks that are not for our configured store.
 * Pure for unit tests — pass `expectedStoreId` from `getBtcpayStoreId()`.
 */
export function assertBtcpayWebhookStoreMatches(
  payloadStoreId: string | null | undefined,
  expectedStoreId: string | null,
): void {
  if (!expectedStoreId) {
    throw new BtcpayWebhookVerificationError("BTCPAY_STORE_ID_NOT_CONFIGURED");
  }
  const actual = (payloadStoreId ?? "").trim();
  if (!actual) {
    throw new BtcpayWebhookVerificationError("BTCPAY_WEBHOOK_STORE_MISSING");
  }
  if (actual !== expectedStoreId) {
    throw new BtcpayWebhookVerificationError("BTCPAY_WEBHOOK_STORE_MISMATCH");
  }
}

async function isBtcpayEventProcessed(eventId: string): Promise<boolean> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ id: billingBtcpayEvents.id })
      .from(billingBtcpayEvents)
      .where(eq(billingBtcpayEvents.id, eventId))
      .limit(1);
    return Boolean(row);
  });
}

async function claimBtcpayEvent(
  eventId: string,
  type: string,
  invoiceId: string | null,
): Promise<boolean> {
  return withServiceDb(async (db) => {
    const inserted = await db
      .insert(billingBtcpayEvents)
      .values({
        id: eventId,
        type,
        invoiceId,
      })
      .onConflictDoNothing()
      .returning({ id: billingBtcpayEvents.id });
    return inserted.length > 0;
  });
}

async function releaseBtcpayEventClaim(eventId: string): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .delete(billingBtcpayEvents)
      .where(eq(billingBtcpayEvents.id, eventId));
  });
}

async function handleBtcpayWebhookEventInner(
  payload: BtcpayWebhookPayload,
): Promise<void> {
  // Throw so the idempotency claim is released and BTCPay can redeliver once
  // SaaS subscriptions are re-enabled. Soft-return would permanently drop paid
  // settles after a temporary STRIPE_SUBSCRIPTIONS_ENABLED=false flip.
  if (!isSubscriptionBillingEnabled()) {
    logger.warn("btcpay.webhook.subscriptions_disabled", {
      type: payload.type,
      invoiceId: payload.invoiceId,
    });
    throw new Error("BTCPAY_SUBSCRIPTIONS_DISABLED");
  }

  const type = payload.type?.trim() ?? "";
  const invoiceId = payload.invoiceId?.trim() ?? "";
  if (!invoiceId) {
    logger.warn("btcpay.webhook.missing_invoice", { type });
    return;
  }

  if (isBtcpaySettledWebhookType(type)) {
    try {
      const result = await activateSubscriptionFromBtcpayInvoice(invoiceId);
      if (!result.applied && !result.alreadySettled) {
        // Permanent soft-fail (amount mismatch, sovereign household, etc.):
        // claim stays so we do not retry forever. Ops log for investigation.
        logger.error("btcpay.webhook.activate_soft_fail", {
          invoiceId,
          applied: result.applied,
          alreadySettled: result.alreadySettled,
        });
      }
    } catch (error) {
      if (isBtcpayActivateRetryable(error)) {
        throw error;
      }
      logger.error("btcpay.webhook.activate_permanent_fail", {
        invoiceId,
        error: error instanceof Error ? error.message : "unknown",
      });
    }
    return;
  }

  if (type === BTCPAY_WEBHOOK_TYPES.invoiceProcessing) {
    await markBtcpayInvoiceProcessing(invoiceId);
    return;
  }

  if (isBtcpayFailedWebhookType(type)) {
    await markBtcpayInvoiceFailed(
      invoiceId,
      type === BTCPAY_WEBHOOK_TYPES.invoiceInvalid ? "invalid" : "expired",
    );
    return;
  }

  logger.info("btcpay.webhook.ignored", { type, invoiceId });
}

/**
 * Verified webhook dispatch with claim-after-route idempotency (mirrors Stripe).
 * Transient activate failures throw so the claim is released for redelivery.
 */
export async function handleBtcpayWebhook(
  rawBody: string,
  signatureHeader: string | null,
): Promise<void> {
  await ensurePlatformRuntimeSettingsLoaded();

  verifyBtcpayWebhookSignature(rawBody, signatureHeader);
  const payload = parseBtcpayWebhookPayload(rawBody);

  // After HMAC: only accept deliveries for our store (reject before claiming).
  const expectedStoreId = getBtcpayStoreId();
  try {
    assertBtcpayWebhookStoreMatches(payload.storeId, expectedStoreId);
  } catch (error) {
    if (error instanceof BtcpayWebhookVerificationError) {
      const payloadStore = (payload.storeId ?? "").trim();
      logger.warn("btcpay.webhook.store_rejected", {
        reason: error.message,
        // Suffix only — store ids are not secrets but avoid full log retention noise.
        expectedSuffix: expectedStoreId ? expectedStoreId.slice(-4) : null,
        payloadSuffix: payloadStore ? payloadStore.slice(-4) : null,
      });
    }
    throw error;
  }

  const eventId = btcpayWebhookEventId({
    deliveryId: payload.deliveryId,
    type: payload.type,
    invoiceId: payload.invoiceId,
    timestamp: payload.timestamp,
  });

  if (!eventId) {
    logger.warn("btcpay.webhook.unidentifiable", {
      type: payload.type,
      invoiceId: payload.invoiceId,
    });
    return;
  }

  const type = payload.type?.trim() || "unknown";
  const invoiceId = payload.invoiceId?.trim() || null;

  await runWebhookIdempotencyFlow<"saas">(eventId, {
    isProcessed: isBtcpayEventProcessed,
    resolveDeployment: async () => "saas",
    claim: (id) => claimBtcpayEvent(id, type, invoiceId),
    release: releaseBtcpayEventClaim,
    onUnroutable: (id) => {
      logger.warn("btcpay.webhook.unroutable", { eventId: id });
    },
    handle: async () => {
      await handleBtcpayWebhookEventInner(payload);
    },
  });
}
