/** Client-safe Stripe webhook routing helpers. */

import type Stripe from "stripe";

import {
  isSaasBillingPlanId,
  isSovereignBillingPlanId,
} from "@/lib/billing/subscription-sync-shared";

export type WebhookDeployment = "sovereign" | "saas";

export type StripeBillingLookupIds = {
  customerId: string | null;
  subscriptionId: string | null;
};

export type BillingRowHint = {
  householdId: string;
  planId: string;
};

export function deploymentFromMetadata(
  metadata: Stripe.Metadata | null | undefined,
): WebhookDeployment | null {
  const value = metadata?.deployment;
  if (value === "sovereign" || value === "saas") return value;
  return null;
}

export function householdIdFromMetadata(
  metadata: Stripe.Metadata | null | undefined,
): string | null {
  const value = metadata?.household_id?.trim();
  return value || null;
}

const HOUSEHOLD_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Household id safe to store on billing_stripe_events.household_id.
 * A non-uuid would abort the ack after the handler already ran.
 */
export function persistableStripeHouseholdId(
  value: string | null | undefined,
): string | null {
  if (!value || !HOUSEHOLD_UUID_RE.test(value)) return null;
  return value;
}

export function targetPlanIdFromMetadata(
  metadata: Stripe.Metadata | null | undefined,
): string | null {
  const value = metadata?.target_plan_id?.trim();
  return value || null;
}

export function stripeObjectId(
  value: string | { id: string } | null | undefined,
): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export function stripeIdsFromCheckoutSession(
  session: Stripe.Checkout.Session,
): StripeBillingLookupIds {
  return {
    customerId: stripeObjectId(session.customer),
    subscriptionId: stripeObjectId(session.subscription),
  };
}

export function stripeIdsFromSubscription(
  subscription: Stripe.Subscription,
): StripeBillingLookupIds {
  return {
    customerId: stripeObjectId(subscription.customer),
    subscriptionId: subscription.id,
  };
}

export function stripeIdsFromInvoice(
  invoice: Stripe.Invoice,
): StripeBillingLookupIds {
  const subscription = invoice.parent?.subscription_details?.subscription;
  return {
    customerId: stripeObjectId(invoice.customer),
    subscriptionId: stripeObjectId(subscription ?? null),
  };
}

export function extractStripeIdsFromEvent(
  event: Stripe.Event,
): StripeBillingLookupIds {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      return stripeIdsFromCheckoutSession(session);
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      return stripeIdsFromSubscription(subscription);
    }
    case "invoice.payment_failed":
    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      return stripeIdsFromInvoice(invoice);
    }
    default:
      return { customerId: null, subscriptionId: null };
  }
}

/** Household named on the event, including an invoice's subscription metadata. */
export function extractHouseholdIdFromEvent(
  event: Stripe.Event,
): string | null {
  const object = event.data.object as { metadata?: Stripe.Metadata };
  const direct = householdIdFromMetadata(object.metadata);
  if (direct) return direct;

  switch (event.type) {
    case "invoice.payment_failed":
    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      return householdIdFromMetadata(
        invoice.parent?.subscription_details?.metadata ?? null,
      );
    }
    default:
      return null;
  }
}

export function extractDeploymentFromEventMetadata(
  event: Stripe.Event,
): WebhookDeployment | null {
  const object = event.data.object as {
    metadata?: Stripe.Metadata;
  };
  const direct = deploymentFromMetadata(object.metadata);
  if (direct) return direct;

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      return deploymentFromMetadata(session.metadata);
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      return deploymentFromMetadata(subscription.metadata);
    }
    case "invoice.payment_failed":
    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      return (
        deploymentFromMetadata(invoice.metadata) ??
        deploymentFromMetadata(
          invoice.parent?.subscription_details?.metadata ?? null,
        )
      );
    }
    default:
      return null;
  }
}

export function deploymentFromBillingRow(
  row: BillingRowHint | null | undefined,
): WebhookDeployment | null {
  if (!row) return null;
  if (isSovereignBillingPlanId(row.planId)) return "sovereign";
  if (isSaasBillingPlanId(row.planId)) return "saas";
  return null;
}
