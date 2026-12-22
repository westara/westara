/** Pure webhook idempotency orchestration — testable without Stripe or DB. */

/** A `processing` claim older than this is treated as abandoned (killed worker). */
export const WEBHOOK_CLAIM_STALE_AFTER_MS = 5 * 60 * 1000;

/** `in_flight`: another worker holds a fresh claim — caller must not ack. */
export type WebhookClaimResult = boolean | "in_flight";

export class WebhookClaimInFlightError extends Error {
  constructor(eventId: string) {
    super(`WEBHOOK_CLAIM_IN_FLIGHT:${eventId}`);
    this.name = "WebhookClaimInFlightError";
  }
}

export type WebhookIdempotencyCallbacks<TDeployment> = {
  isProcessed: (eventId: string) => Promise<boolean>;
  resolveDeployment: () => Promise<TDeployment | null>;
  claim: (eventId: string) => Promise<WebhookClaimResult>;
  release: (eventId: string) => Promise<void>;
  /** Marks a claim done after success; omitted when the claim row itself means done. */
  markProcessed?: (eventId: string) => Promise<void>;
  onUnroutable: (eventId: string) => void;
  handle: (deployment: TDeployment) => Promise<void>;
};

/**
 * Claim only after routing succeeds; release claim on handler failure so Stripe
 * retries can reprocess. Unroutable events are never claimed. A fresh in-flight
 * claim throws so the provider retries instead of receiving an ack.
 */
export async function runWebhookIdempotencyFlow<TDeployment>(
  eventId: string,
  callbacks: WebhookIdempotencyCallbacks<TDeployment>,
): Promise<void> {
  if (await callbacks.isProcessed(eventId)) {
    return;
  }

  const deployment = await callbacks.resolveDeployment();
  if (deployment === null) {
    callbacks.onUnroutable(eventId);
    return;
  }

  const claimed = await callbacks.claim(eventId);
  if (claimed === "in_flight") {
    throw new WebhookClaimInFlightError(eventId);
  }
  if (!claimed) {
    return;
  }

  try {
    await callbacks.handle(deployment);
  } catch (error) {
    await callbacks.release(eventId);
    throw error;
  }

  await callbacks.markProcessed?.(eventId);
}
