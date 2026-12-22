import "server-only";

import { and, eq, lt } from "drizzle-orm";
import type Stripe from "stripe";
import StripeSdk from "stripe";
import {
  isDonationBillingEnabled,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { recordDonationEventFromCheckout } from "@/lib/billing/donations";
import {
  getStripeClient,
  isStripeSignatureVerificationError,
} from "@/lib/billing/stripe-client";
import { isStripeResourceMissingError } from "@/lib/billing/stripe-error-shared";
import {
  readStripeAccountMode,
  readStripeModeWebhookSecrets,
  resolveStripeAccountMode,
  type StripeAccountMode,
  StripeModeConfigError,
  StripeModeNotConfiguredError,
  StripeWebhookVerifyError,
  selectStripeWebhookEvent,
} from "@/lib/billing/stripe-mode";
import {
  assertSaasSyncApplied,
  findHouseholdBillingByStripeIds,
  type SubscriptionSyncResult,
  syncFromCheckoutSession,
  syncFromInvoicePaid,
  syncFromInvoicePaymentFailed,
  syncFromSubscription,
} from "@/lib/billing/subscription-sync";
import { clearRecurringSupporterStatus } from "@/lib/billing/supporter-sync";
import {
  runWebhookIdempotencyFlow,
  WEBHOOK_CLAIM_STALE_AFTER_MS,
  type WebhookClaimResult,
} from "@/lib/billing/webhook-idempotency-shared";
import {
  deploymentFromBillingRow,
  extractDeploymentFromEventMetadata,
  extractHouseholdIdFromEvent,
  extractStripeIdsFromEvent,
  persistableStripeHouseholdId,
  stripeIdsFromInvoice,
  stripeObjectId,
} from "@/lib/billing/webhook-routing-shared";
import { withServiceDb } from "@/lib/db";
import { billingStripeEvents } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { reportWarning } from "@/lib/observability/report-exception";
import {
  ensurePlatformRuntimeSettingsLoaded,
  reloadPlatformRuntimeSettingsFromDatabase,
} from "@/lib/ops/platform-runtime-settings";

/** One uncached settings read per window, so bad signatures cannot stampede the DB. */
export const STRIPE_WEBHOOK_SETTINGS_RELOAD_COOLDOWN_MS = 10_000;

/** Sentry warning when invoice.payment_failed acks with no household row. */
export const STRIPE_PAYMENT_FAILED_ORPHAN_ALERT =
  "billing.stripe_payment_failed_orphan";

let stripeWebhookSettingsReloadAt = 0;

/** Vitest isolation. Production keeps the cooldown for the life of the instance. */
export function resetStripeWebhookSettingsReloadForTests(): void {
  stripeWebhookSettingsReloadAt = 0;
}

function stripeWebhookSettingsReloadCoolingDown(now = Date.now()): boolean {
  return (
    stripeWebhookSettingsReloadAt !== 0 &&
    now - stripeWebhookSettingsReloadAt <
      STRIPE_WEBHOOK_SETTINGS_RELOAD_COOLDOWN_MS
  );
}

export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookVerificationError";
  }
}

function webhookVerificationError(
  error: unknown,
): WebhookVerificationError | null {
  if (error instanceof WebhookVerificationError) return error;
  // Signature failures (and missing mode or secret) must be 400 so Dashboard
  // delivery logs show a clear verify failure, not a handler 500.
  if (error instanceof StripeModeNotConfiguredError) {
    return new WebhookVerificationError("STRIPE_MODE_NOT_CONFIGURED");
  }
  if (error instanceof StripeWebhookVerifyError) {
    return new WebhookVerificationError(error.code);
  }
  if (isStripeSignatureVerificationError(error)) {
    return new WebhookVerificationError("STRIPE_SIGNATURE_INVALID");
  }
  if (error instanceof Error && error.message === "STRIPE_NOT_CONFIGURED") {
    return new WebhookVerificationError("STRIPE_NOT_CONFIGURED");
  }
  return null;
}

async function verifyStripeEventWithLoadedMode(
  payload: string | Buffer,
  signature: string,
): Promise<{ event: Stripe.Event; mode: StripeAccountMode }> {
  await resolveStripeAccountMode();
  // Signature checks do not call the Stripe API. When the active mode's
  // secret key is missing, still verify with a local client so the other
  // mode's webhook secret can be tried. That client is never used for charges.
  let stripe: Pick<StripeSdk, "webhooks">;
  try {
    stripe = getStripeClient();
  } catch (error) {
    if (error instanceof StripeModeNotConfiguredError) throw error;
    if (!(error instanceof StripeModeConfigError)) throw error;
    stripe = new StripeSdk("sk_test_webhook_verify_only", {
      apiVersion: "2026-12-16.endive",
      typescript: true,
    });
  }
  return selectStripeWebhookEvent({
    activeMode: readStripeAccountMode(),
    secrets: readStripeModeWebhookSecrets(),
    isSignatureError: isStripeSignatureVerificationError,
    construct: (secret) =>
      stripe.webhooks.constructEvent(payload, signature, secret),
  });
}

export async function constructStripeEvent(
  payload: string | Buffer,
  signature: string | null,
): Promise<{ event: Stripe.Event; mode: StripeAccountMode }> {
  if (!signature) {
    throw new WebhookVerificationError("MISSING_STRIPE_SIGNATURE");
  }

  try {
    return await verifyStripeEventWithLoadedMode(payload, signature);
  } catch (error) {
    const verificationError = webhookVerificationError(error);
    if (!verificationError) throw error;
    // The settings snapshot can still name the previous billing.stripeMode
    // after another instance committed a flip. Verification picks the webhook
    // secret from that snapshot, and a livemode mismatch aborts before the
    // other secret is tried. Reload the row once, with no cache, and verify
    // the same payload again before rejecting the delivery. Floods of bad
    // signatures share one reload per cooldown; a later flip is visible
    // after the cooldown (and the settings TTL) elapses.
    if (stripeWebhookSettingsReloadCoolingDown()) {
      throw verificationError;
    }
    stripeWebhookSettingsReloadAt = Date.now();
    try {
      await reloadPlatformRuntimeSettingsFromDatabase();
    } catch {
      throw verificationError;
    }
    try {
      return await verifyStripeEventWithLoadedMode(payload, signature);
    } catch (retryError) {
      const mapped = webhookVerificationError(retryError);
      if (!mapped) throw retryError;
      throw mapped;
    }
  }
}

async function isStripeEventProcessed(eventId: string): Promise<boolean> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ id: billingStripeEvents.id })
      .from(billingStripeEvents)
      .where(
        and(
          eq(billingStripeEvents.id, eventId),
          eq(billingStripeEvents.status, "done"),
        ),
      )
      .limit(1);
    return Boolean(row);
  });
}

/**
 * Claim an event for processing. A `processing` row older than the stale
 * window (worker killed mid-handle) is reclaimed.
 */
async function claimStripeEvent(
  event: Stripe.Event,
): Promise<WebhookClaimResult> {
  return withServiceDb(async (db) => {
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - WEBHOOK_CLAIM_STALE_AFTER_MS);
    const claimed = await db
      .insert(billingStripeEvents)
      .values({
        id: event.id,
        type: event.type,
        status: "processing",
        claimedAt: now,
      })
      .onConflictDoUpdate({
        target: billingStripeEvents.id,
        set: { status: "processing", claimedAt: now },
        setWhere: and(
          eq(billingStripeEvents.status, "processing"),
          lt(billingStripeEvents.claimedAt, staleCutoff),
        ),
      })
      .returning({ id: billingStripeEvents.id });
    if (claimed.length > 0) return true;

    const [existing] = await db
      .select({ status: billingStripeEvents.status })
      .from(billingStripeEvents)
      .where(eq(billingStripeEvents.id, event.id))
      .limit(1);
    return existing?.status === "processing" ? "in_flight" : false;
  });
}

async function markStripeEventProcessed(
  eventId: string,
  householdId?: string | null,
): Promise<void> {
  const linkedHouseholdId = persistableStripeHouseholdId(householdId);
  await withServiceDb(async (db) => {
    await db
      .update(billingStripeEvents)
      .set({
        status: "done",
        processedAt: new Date(),
        ...(linkedHouseholdId ? { householdId: linkedHouseholdId } : {}),
      })
      .where(eq(billingStripeEvents.id, eventId));
  });
}

/** Release a claim so Stripe retries can reprocess after a handler failure. */
async function releaseStripeEventClaim(eventId: string): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .delete(billingStripeEvents)
      .where(eq(billingStripeEvents.id, eventId));
  });
}

function householdIdFromSubscription(
  subscription: Stripe.Subscription,
): string | null {
  return subscription.metadata?.household_id ?? null;
}

async function resolveWebhookDeployment(
  event: Stripe.Event,
): Promise<"sovereign" | "saas" | null> {
  const fromMetadata = extractDeploymentFromEventMetadata(event);
  // Metadata wins only when that rail is enabled — otherwise leave unclaimed so
  // Stripe retries after a temporary feature-flag / env misconfig is fixed.
  if (fromMetadata === "saas" && isSubscriptionBillingEnabled()) {
    return "saas";
  }
  if (fromMetadata === "sovereign" && isDonationBillingEnabled()) {
    return "sovereign";
  }
  if (fromMetadata) {
    return null;
  }

  const stripeIds = extractStripeIdsFromEvent(event);
  const billingRow = await findHouseholdBillingByStripeIds(stripeIds);
  const fromRow = deploymentFromBillingRow(billingRow);
  if (fromRow === "saas" && isSubscriptionBillingEnabled()) return fromRow;
  if (fromRow === "sovereign" && isDonationBillingEnabled()) return fromRow;
  if (fromRow) return null;

  if (isSubscriptionBillingEnabled() && !isDonationBillingEnabled()) {
    return "saas";
  }
  if (isDonationBillingEnabled() && !isSubscriptionBillingEnabled()) {
    return "sovereign";
  }

  return null;
}

async function handleSovereignWebhookEvent(event: Stripe.Event): Promise<void> {
  if (!isDonationBillingEnabled()) return;

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.deployment !== "sovereign") return;
      await recordDonationEventFromCheckout(session);
      return;
    }
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      // Prefer metadata; fall back to Stripe id lookup for legacy subscriptions
      // created before subscription_data.metadata was set on donation Checkout.
      let householdId: string | null = null;
      if (
        !subscription.metadata?.deployment ||
        subscription.metadata.deployment === "sovereign"
      ) {
        householdId = householdIdFromSubscription(subscription);
      }
      if (!householdId) {
        const customerId = stripeObjectId(subscription.customer);
        let billingRow = await findHouseholdBillingByStripeIds({
          customerId,
          subscriptionId: subscription.id,
        });
        // Subscription id may be unmatched after partial writes — customer fallback.
        if (!billingRow && customerId) {
          billingRow = await findHouseholdBillingByStripeIds({
            customerId,
            subscriptionId: null,
          });
        }
        if (
          billingRow &&
          deploymentFromBillingRow(billingRow) === "sovereign"
        ) {
          householdId = billingRow.householdId;
        }
      }
      if (!householdId) return;
      await clearRecurringSupporterStatus(householdId, {
        subscriptionId: subscription.id,
      });
      return;
    }
    default:
      return;
  }
}

function logSaasSyncSkipped(
  event: Stripe.Event,
  result: SubscriptionSyncResult,
  extra?: Record<string, unknown>,
): void {
  if (result.applied) return;
  logger.warn("stripe.webhook.saas_sync_skipped", {
    eventId: event.id,
    eventType: event.type,
    skipReason: result.skipReason ?? "unknown",
    ...extra,
  });
}

async function retrieveLiveSubscription(
  event: Stripe.Event,
  payload: Stripe.Subscription,
): Promise<Stripe.Subscription> {
  try {
    return await getStripeClient().subscriptions.retrieve(payload.id);
  } catch (error) {
    // A deleted subscription that Stripe no longer serves is terminal anyway.
    if (
      event.type === "customer.subscription.deleted" &&
      isStripeResourceMissingError(error)
    ) {
      return payload;
    }
    logger.warn("stripe.webhook.subscription_retrieve_failed", {
      eventId: event.id,
      subscriptionId: payload.id,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

async function handleSaasWebhookEvent(event: Stripe.Event): Promise<void> {
  if (!isSubscriptionBillingEnabled()) return;

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.deployment === "sovereign") return;
      if (session.mode !== "subscription") return;

      const checkoutResult = await syncFromCheckoutSession(session);

      const subscriptionId = stripeObjectId(session.subscription);
      let subscriptionResult: SubscriptionSyncResult = {
        applied: false,
        skipReason: "missing_subscription",
      };
      if (subscriptionId) {
        const subscription =
          checkoutResult.subscription ??
          (await getStripeClient().subscriptions.retrieve(subscriptionId));
        subscriptionResult = await syncFromSubscription(subscription);
      }

      if (checkoutResult.applied || subscriptionResult.applied) {
        return;
      }

      // Prefer checkout skip reason; fall back to subscription path.
      const combined: SubscriptionSyncResult = {
        applied: false,
        skipReason:
          checkoutResult.skipReason === "household_not_found" ||
          checkoutResult.skipReason === "missing_subscription"
            ? checkoutResult.skipReason
            : (subscriptionResult.skipReason ?? checkoutResult.skipReason),
      };
      logSaasSyncSkipped(event, combined, {
        sessionId: session.id,
        subscriptionId,
      });
      assertSaasSyncApplied(combined, {
        eventType: event.type,
        detail: session.id,
      });
      return;
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const payload = event.data.object as Stripe.Subscription;
      if (payload.metadata?.deployment === "sovereign") return;
      // Stripe does not order deliveries — sync live state, not the snapshot.
      const subscription = await retrieveLiveSubscription(event, payload);
      const result = await syncFromSubscription(subscription);
      logSaasSyncSkipped(event, result, {
        subscriptionId: subscription.id,
        status: subscription.status,
      });
      assertSaasSyncApplied(result, {
        eventType: event.type,
        detail: subscription.id,
      });
      return;
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      if (invoice.metadata?.deployment === "sovereign") return;
      const result = await syncFromInvoicePaymentFailed(invoice);
      logSaasSyncSkipped(event, result, { invoiceId: invoice.id });
      // Orphan: no household to mark past_due. Ack (non-retryable) but alert —
      // silent drop hid pre-link failures.
      if (result.skipReason === "household_not_found") {
        const ids = stripeIdsFromInvoice(invoice);
        reportWarning(STRIPE_PAYMENT_FAILED_ORPHAN_ALERT, {
          route: "billing/webhooks/stripe",
          tags: { alert: STRIPE_PAYMENT_FAILED_ORPHAN_ALERT },
          extras: {
            eventId: event.id,
            invoiceId: invoice.id,
            customerId: ids.customerId,
            subscriptionId: ids.subscriptionId,
            livemode: event.livemode,
          },
        });
      }
      assertSaasSyncApplied(result, {
        eventType: event.type,
        detail: invoice.id,
      });
      return;
    }
    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      if (invoice.metadata?.deployment === "sovereign") return;
      const result = await syncFromInvoicePaid(invoice);
      logSaasSyncSkipped(event, result, { invoiceId: invoice.id });
      // Non-subscription invoices skip with wrong_mode (ack). Missing household retries.
      assertSaasSyncApplied(result, {
        eventType: event.type,
        detail: invoice.id,
      });
      // Live mode is a no-op. Test mode still no-sends unless EMAIL_OWN_INVOICE_TEST=1.
      if (event.livemode === false) {
        try {
          const { sendInvoiceReceiptEmail } = await import(
            "@/lib/billing/invoice-receipt-email"
          );
          await sendInvoiceReceiptEmail(invoice, { livemode: false });
        } catch (error) {
          logger.warn("stripe.invoice_receipt.failed", {
            invoiceId: invoice.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return;
    }
    case "customer.subscription.created":
      // Plan state is driven by checkout.session.completed + updated/deleted.
      // created often races ahead of checkout metadata writes — avoid claiming
      // incomplete state; treat as intentional no-op (already claimed).
      return;
    default:
      return;
  }
}

/**
 * Shared Stripe webhook entry — routes by metadata, billing row lookup, then mode.
 * Idempotency is recorded only after successful handling; failed handlers release
 * their claim so Stripe retries can succeed. Unroutable events are never marked
 * processed.
 */
export async function handleStripeWebhookEvent(
  event: Stripe.Event,
): Promise<void> {
  await ensurePlatformRuntimeSettingsLoaded();

  await runWebhookIdempotencyFlow(event.id, {
    isProcessed: isStripeEventProcessed,
    resolveDeployment: () => resolveWebhookDeployment(event),
    claim: () => claimStripeEvent(event),
    release: releaseStripeEventClaim,
    markProcessed: (eventId) =>
      markStripeEventProcessed(eventId, extractHouseholdIdFromEvent(event)),
    onUnroutable: (eventId) => {
      logger.error("stripe.webhook.unroutable", {
        eventId,
        eventType: event.type,
      });
    },
    handle: async (deployment) => {
      if (deployment === "sovereign") {
        await handleSovereignWebhookEvent(event);
      } else {
        await handleSaasWebhookEvent(event);
      }
    },
  });
}
