/** Client-safe Stripe error classification helpers. */

/**
 * True when Stripe reports the resource is already gone (deleted, wrong mode,
 * or never existed). Household delete should treat this as success so orphaned
 * `stripe_subscription_id` rows do not block purge.
 */
export function isStripeResourceMissingError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return /no such (subscription|customer|price|invoice)/i.test(String(error));
  }

  const record = error as {
    code?: string;
    type?: string;
    statusCode?: number;
    message?: string;
    raw?: { code?: string; message?: string };
  };

  if (record.code === "resource_missing") return true;
  if (record.raw?.code === "resource_missing") return true;

  const message = record.message ?? record.raw?.message ?? "";
  if (/no such (subscription|customer|price|invoice)/i.test(message)) {
    return true;
  }

  // Stripe often uses 404 for missing resources.
  if (record.statusCode === 404 && /no such/i.test(message)) {
    return true;
  }

  return false;
}

function stripeErrorMessage(error: unknown): string {
  if (!error || typeof error !== "object") return String(error ?? "");
  const record = error as { message?: string; raw?: { message?: string } };
  return record.message ?? record.raw?.message ?? "";
}

/**
 * True when the Customer Portal has no saved configuration for this mode.
 * Stripe rejects `billingPortal.sessions.create` until the dashboard default
 * exists. That is a setup gap, not a missing customer.
 */
export function isStripePortalNotConfiguredError(error: unknown): boolean {
  const message = stripeErrorMessage(error);
  return /no configuration provided|default configuration has not been created|customer portal is (?:not|disabled)|portal configuration .+ (?:inactive|not active|does not exist)/i.test(
    message,
  );
}

/**
 * True when Stripe refused a charge (declined card, 3DS required, insufficient
 * funds). With `payment_behavior: error_if_incomplete` the update is rejected
 * and the subscription stays as it was.
 */
export function isStripePaymentFailureError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as {
    type?: string;
    statusCode?: number;
    raw?: { type?: string };
  };
  return (
    record.type === "StripeCardError" ||
    record.raw?.type === "card_error" ||
    record.statusCode === 402
  );
}
