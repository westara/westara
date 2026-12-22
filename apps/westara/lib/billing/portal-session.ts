import "server-only";

import {
  isStripePortalNotConfiguredError,
  isStripeResourceMissingError,
} from "@/lib/billing/stripe-error-shared";

export const PORTAL_SESSION_ERROR_CODES = [
  "PORTAL_CUSTOMER_MISSING",
  "PORTAL_NOT_CONFIGURED",
  "PORTAL_UNAVAILABLE",
] as const;

export type PortalSessionErrorCode =
  (typeof PORTAL_SESSION_ERROR_CODES)[number];

/**
 * Billing portal failed before a URL existed.
 * `PORTAL_UNAVAILABLE` keeps the Stripe error on `cause` for Sentry.
 * The message is the code so clients never render a vendor sentence.
 */
export class PortalSessionError extends Error {
  readonly code: PortalSessionErrorCode;

  constructor(code: PortalSessionErrorCode, cause?: unknown) {
    super(code, cause === undefined ? undefined : { cause });
    this.name = "PortalSessionError";
    this.code = code;
  }
}

type PortalStripe = {
  billingPortal: {
    sessions: {
      create: (params: {
        customer: string;
        return_url: string;
      }) => Promise<{ url: string | null }>;
    };
  };
  subscriptions: {
    retrieve: (id: string) => Promise<{ customer: unknown }>;
  };
};

export type BillingPortalSessionResult = {
  url: string;
  /** Customer the session was opened for. Differs when the subscription repaired a stale id. */
  customerId: string;
};

function customerIdFromSubscription(customer: unknown): string | null {
  if (typeof customer === "string") return customer.trim() || null;
  if (!customer || typeof customer !== "object") return null;
  if ("deleted" in customer && customer.deleted === true) return null;
  if ("id" in customer && typeof customer.id === "string") {
    return customer.id.trim() || null;
  }
  return null;
}

function classifyPortalFailure(error: unknown): never {
  if (error instanceof PortalSessionError) throw error;
  if (isStripePortalNotConfiguredError(error)) {
    throw new PortalSessionError("PORTAL_NOT_CONFIGURED", error);
  }
  if (isStripeResourceMissingError(error)) {
    throw new PortalSessionError("PORTAL_CUSTOMER_MISSING", error);
  }
  throw new PortalSessionError("PORTAL_UNAVAILABLE", error);
}

/**
 * Open a Customer Portal session.
 * A missing customer is retried once with the customer on the stored
 * subscription. A second miss, or a missing subscription, stays
 * `PORTAL_CUSTOMER_MISSING` and does not create a new customer.
 */
export async function openStripeBillingPortalSession(input: {
  stripe: PortalStripe;
  customerId: string;
  subscriptionId?: string | null;
  returnUrl: string;
}): Promise<BillingPortalSessionResult> {
  const customerId = input.customerId.trim();
  if (!customerId) {
    throw new PortalSessionError("PORTAL_CUSTOMER_MISSING");
  }

  try {
    const session = await input.stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: input.returnUrl,
    });
    if (!session.url) {
      throw new PortalSessionError("PORTAL_UNAVAILABLE");
    }
    return { url: session.url, customerId };
  } catch (error) {
    if (error instanceof PortalSessionError) throw error;
    if (isStripePortalNotConfiguredError(error)) {
      throw new PortalSessionError("PORTAL_NOT_CONFIGURED", error);
    }
    if (!isStripeResourceMissingError(error)) {
      throw new PortalSessionError("PORTAL_UNAVAILABLE", error);
    }
  }

  const subscriptionId = input.subscriptionId?.trim();
  if (!subscriptionId) {
    throw new PortalSessionError("PORTAL_CUSTOMER_MISSING");
  }

  let repairedCustomerId: string | null;
  try {
    const subscription =
      await input.stripe.subscriptions.retrieve(subscriptionId);
    repairedCustomerId = customerIdFromSubscription(subscription.customer);
  } catch (error) {
    if (isStripeResourceMissingError(error)) {
      throw new PortalSessionError("PORTAL_CUSTOMER_MISSING", error);
    }
    throw new PortalSessionError("PORTAL_UNAVAILABLE", error);
  }

  if (!repairedCustomerId || repairedCustomerId === customerId) {
    throw new PortalSessionError("PORTAL_CUSTOMER_MISSING");
  }

  try {
    const session = await input.stripe.billingPortal.sessions.create({
      customer: repairedCustomerId,
      return_url: input.returnUrl,
    });
    if (!session.url) {
      throw new PortalSessionError("PORTAL_UNAVAILABLE");
    }
    return { url: session.url, customerId: repairedCustomerId };
  } catch (error) {
    classifyPortalFailure(error);
  }
}
