import "server-only";

import { eq } from "drizzle-orm";
import type Stripe from "stripe";

import type { DonationKind } from "@/lib/billing/billing-shared";
import {
  parseSupporterTier,
  type SupportPanelSnapshot,
} from "@/lib/billing/billing-shared";
import { withCheckoutSessionDefaults } from "@/lib/billing/checkout-session-shared";
import {
  STRIPE_AUTOMATIC_TAX_OFF,
  STRIPE_TAX_ID_COLLECTION_OFF,
} from "@/lib/billing/checkout-tax-shared";
import {
  getAppBaseUrl,
  getBtcDonationAddress,
  getLightningDonationUri,
  getLiquidDonationAddress,
  isDonationBillingEnabled,
  isSovereignDonationsAvailable,
  isStripeConfigured,
} from "@/lib/billing/config";
import {
  buildCryptoDonationOptions,
  hasCryptoDonationOptions,
} from "@/lib/billing/crypto-donations-shared";
import { assertSovereignDonationsEnabled } from "@/lib/billing/mode";
import {
  type BillingPortalSessionResult,
  openStripeBillingPortalSession,
  PortalSessionError,
} from "@/lib/billing/portal-session";
import { refuseDemoSubscription } from "@/lib/billing/refuse-demo-billing";
import { getStripeClient } from "@/lib/billing/stripe-client";
import {
  rememberStripeCustomerId,
  stampSection19InvoiceFooter,
} from "@/lib/billing/stripe-customer";
import {
  resolveStripeAccountMode,
  type StripeAccountMode,
  StripeModeNotConfiguredError,
  withConsistentStripeAccountMode,
} from "@/lib/billing/stripe-mode";
import {
  isSandboxCheckoutEmailAllowed,
  stripeIdForMode,
} from "@/lib/billing/stripe-mode-ids";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import {
  isSupportAmountCents,
  supportCheckoutProductName,
  supportCheckoutSubmitMessage,
} from "@/lib/billing/support-amount-shared";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import { withServiceDb, withUserDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { billingDonationEvents, householdBilling } from "@/lib/db/schema";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { logger } from "@/lib/logger";

export class DonationError extends Error {
  constructor(code: string) {
    super(code);
    this.name = "DonationError";
  }
}

export async function getSupportPanelSnapshot(
  userId: string,
): Promise<SupportPanelSnapshot | null> {
  try {
    await resolveStripeAccountMode();
  } catch (error) {
    // Self-host without Stripe has no account mode. isStripeConfigured() then
    // reports false. A failed settings read still throws.
    if (!(error instanceof StripeModeNotConfiguredError)) throw error;
  }
  const household = await getPrimaryHouseholdForUser(userId);
  if (!household) return null;

  const billing = await withServiceDb(async (db) => {
    const [row] = await db
      .select({
        supporterTier: householdBilling.supporterTier,
        supporterSince: householdBilling.supporterSince,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, household.id))
      .limit(1);
    return row ?? null;
  });

  const cryptoDonations = buildCryptoDonationOptions({
    lightningUri: getLightningDonationUri(),
    bitcoinAddress: getBtcDonationAddress(),
    liquidAddress: getLiquidDonationAddress(),
  });
  const stripeDonationsEnabled = isDonationBillingEnabled();

  return {
    stripeDonationsEnabled,
    stripeConfigured: isStripeConfigured(),
    cryptoDonations,
    hasCryptoDonations: hasCryptoDonationOptions(cryptoDonations),
    donationsAvailable: isSovereignDonationsAvailable(),
    supporterTier: parseSupporterTier(billing?.supporterTier),
    supporterSince: billing?.supporterSince?.toISOString() ?? null,
    isOwner: household.role === "owner",
    householdName: household.name,
  };
}

export async function createDonationCheckoutSession(
  userId: string,
  kind: DonationKind,
  amountCents: number,
): Promise<{ url: string }> {
  return withConsistentStripeAccountMode((mode) =>
    openDonationCheckout(mode, userId, kind, amountCents),
  );
}

async function openDonationCheckout(
  mode: StripeAccountMode,
  userId: string,
  kind: DonationKind,
  amountCents: number,
): Promise<{ url: string }> {
  try {
    await refuseDemoSubscription(userId);
  } catch (error) {
    if (
      error instanceof SubscriptionError &&
      error.message === "DEMO_BILLING_BLOCKED"
    ) {
      throw new DonationError("DEMO_BILLING_BLOCKED");
    }
    throw error;
  }
  assertSovereignDonationsEnabled();

  const household = await getPrimaryHouseholdForUser(userId);
  if (household?.role !== "owner") {
    throw new DonationError("OWNER_REQUIRED");
  }

  if (!isSupportAmountCents(kind, amountCents)) {
    throw new DonationError("AMOUNT_NOT_ALLOWED");
  }

  const stripe = getStripeClient();
  const baseUrl = getAppBaseUrl();
  const successUrl = `${baseUrl}/settings/support?donation=success`;
  const cancelUrl = `${baseUrl}/settings/support?donation=canceled`;

  const [billingRow] = await withServiceDb(async (db) =>
    db
      .select({
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, household.id))
      .limit(1),
  );

  const locale = await getUserLocale(userId);
  const sharedMetadata = {
    deployment: "sovereign",
    household_id: household.id,
    user_id: userId,
    donation_kind: kind,
    amount_cents: String(amountCents),
    currency: "eur",
  };

  const priceData: Stripe.Checkout.SessionCreateParams.LineItem.PriceData = {
    currency: "eur",
    unit_amount: amountCents,
    product_data: {
      name: supportCheckoutProductName(kind, locale),
      metadata: { westara: "optional_support" },
    },
  };
  if (kind === "recurring") {
    priceData.recurring = { interval: "month" };
  }

  const sessionParams: Stripe.Checkout.SessionCreateParams = {
    mode: kind === "recurring" ? "subscription" : "payment",
    automatic_tax: STRIPE_AUTOMATIC_TAX_OFF,
    tax_id_collection: STRIPE_TAX_ID_COLLECTION_OFF,
    line_items: [{ price_data: priceData, quantity: 1 }],
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: sharedMetadata,
    client_reference_id: household.id,
    custom_text: {
      submit: { message: supportCheckoutSubmitMessage(locale) },
    },
  };

  // Recurring donations need subscription metadata so cancel webhooks can route
  // even when session metadata is not present on the Subscription object.
  if (kind === "recurring") {
    sessionParams.subscription_data = {
      metadata: sharedMetadata,
    };
  }

  if (mode === "sandbox") {
    const [owner] = await withServiceDb(async (db) =>
      db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    );
    if (!isSandboxCheckoutEmailAllowed(owner?.email)) {
      throw new DonationError("SANDBOX_CHECKOUT_NOT_ALLOWED");
    }
  }
  const customerId = billingRow
    ? stripeIdForMode(billingRow, mode, "customer")
    : null;
  if (customerId) {
    sessionParams.customer = customerId;
    await stampSection19InvoiceFooter(customerId, locale);
  } else if (kind === "one_time") {
    sessionParams.customer_creation = "always";
  }

  const session = await stripe.checkout.sessions.create(
    withCheckoutSessionDefaults(sessionParams),
  );

  if (!session.url) {
    throw new DonationError("CHECKOUT_SESSION_FAILED");
  }

  await withUserDb(userId, async (db) => {
    await db.insert(billingDonationEvents).values({
      householdId: household.id,
      userId,
      kind,
      stripeCheckoutSessionId: session.id,
      amountCents,
      currency: "eur",
      status: "pending",
    });
  });

  return { url: session.url };
}

export async function createDonationPortalSession(
  userId: string,
): Promise<{ url: string }> {
  return withConsistentStripeAccountMode((mode) =>
    openDonationPortal(mode, userId),
  );
}

async function openDonationPortal(
  mode: StripeAccountMode,
  userId: string,
): Promise<{ url: string }> {
  try {
    await refuseDemoSubscription(userId);
  } catch (error) {
    if (
      error instanceof SubscriptionError &&
      error.message === "DEMO_BILLING_BLOCKED"
    ) {
      throw new DonationError("DEMO_BILLING_BLOCKED");
    }
    throw error;
  }
  assertSovereignDonationsEnabled();

  const household = await getPrimaryHouseholdForUser(userId);
  if (household?.role !== "owner") {
    throw new DonationError("OWNER_REQUIRED");
  }

  const [billingRow] = await withServiceDb(async (db) =>
    db
      .select({
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        stripeSubscriptionIdSandbox:
          householdBilling.stripeSubscriptionIdSandbox,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, household.id))
      .limit(1),
  );
  const customerId = billingRow
    ? stripeIdForMode(billingRow, mode, "customer")
    : null;
  if (!customerId) {
    throw new DonationError("PORTAL_NO_CUSTOMER");
  }
  const subscriptionId = billingRow
    ? stripeIdForMode(billingRow, mode, "subscription")
    : null;

  if (mode === "sandbox") {
    const [owner] = await withServiceDb(async (db) =>
      db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    );
    if (!isSandboxCheckoutEmailAllowed(owner?.email)) {
      throw new DonationError("SANDBOX_CHECKOUT_NOT_ALLOWED");
    }
  }

  const stripe = getStripeClient();
  let opened: BillingPortalSessionResult;
  try {
    opened = await openStripeBillingPortalSession({
      stripe,
      customerId,
      subscriptionId,
      returnUrl: `${getAppBaseUrl()}/settings/support`,
    });
  } catch (error) {
    if (error instanceof PortalSessionError) {
      logger.warn("billing.donations.portal_failed", {
        householdId: household.id,
        mode,
        code: error.code,
      });
    }
    throw error;
  }

  if (opened.customerId !== customerId) {
    await rememberStripeCustomerId({
      householdId: household.id,
      mode,
      customerId: opened.customerId,
    });
    logger.info("billing.donations.portal_customer_repaired", {
      householdId: household.id,
      mode,
    });
  }

  return { url: opened.url };
}

export async function recordDonationEventFromCheckout(
  session: Stripe.Checkout.Session,
): Promise<void> {
  const householdId =
    session.metadata?.household_id ?? session.client_reference_id ?? null;
  const userId = session.metadata?.user_id ?? null;
  const kind = session.metadata?.donation_kind;

  if (
    !householdId ||
    !userId ||
    (kind !== "one_time" && kind !== "recurring")
  ) {
    return;
  }

  const amountCents = session.amount_total ?? null;
  const currency = session.currency ?? null;
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);
  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : (session.subscription?.id ?? null);
  const customerId =
    typeof session.customer === "string"
      ? session.customer
      : (session.customer?.id ?? null);

  await withServiceDb(async (db) => {
    const [existing] = await db
      .select({ id: billingDonationEvents.id })
      .from(billingDonationEvents)
      .where(eq(billingDonationEvents.stripeCheckoutSessionId, session.id))
      .limit(1);

    if (existing) {
      await db
        .update(billingDonationEvents)
        .set({
          status: "completed",
          amountCents,
          currency,
          stripePaymentIntentId: paymentIntentId,
          stripeSubscriptionId: subscriptionId,
          completedAt: new Date(),
        })
        .where(eq(billingDonationEvents.id, existing.id));
      return;
    }

    await db.insert(billingDonationEvents).values({
      householdId,
      userId,
      kind,
      stripeCheckoutSessionId: session.id,
      stripePaymentIntentId: paymentIntentId,
      stripeSubscriptionId: subscriptionId,
      amountCents,
      currency,
      status: "completed",
      completedAt: new Date(),
    });
  });

  const { applySupporterBillingPatch } = await import(
    "@/lib/billing/supporter-sync"
  );
  await applySupporterBillingPatch({
    householdId,
    kind,
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
    subscriptionStatus: kind === "recurring" ? "active" : null,
  });
}
