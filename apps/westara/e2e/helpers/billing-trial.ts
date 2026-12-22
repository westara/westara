import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";

import type { APIRequestContext } from "@playwright/test";
import { eq } from "drizzle-orm";
import Stripe from "stripe";

import { withOwnerDb } from "@/lib/db";
import { billingCampaigns, billingOffers } from "@/lib/db/billing-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";

/**
 * Prefer Playwright webServer env (repo-root path). When unset, resolve relative
 * to monorepo root because Playwright cwd is `apps/westara`.
 */
export function resolveBillingAnalyticsPath(): string {
  const fromEnv = process.env.E2E_BILLING_ANALYTICS_FILE?.trim();
  if (fromEnv) return fromEnv;
  const fromApp = resolve(
    process.cwd(),
    ".e2e-artifacts/billing-analytics.ndjson",
  );
  const fromRepo = resolve(
    process.cwd(),
    "../../.e2e-artifacts/billing-analytics.ndjson",
  );
  // Prefer monorepo-root artifact when both exist (server writes there via env).
  if (existsSync(fromRepo)) return fromRepo;
  if (existsSync(dirname(fromRepo))) return fromRepo;
  return fromApp;
}

/** @deprecated Prefer resolveBillingAnalyticsPath() — path depends on cwd/env. */
export const E2E_BILLING_ANALYTICS_FILE = resolveBillingAnalyticsPath();

export type E2eBillingAnalyticsRow = {
  event: string;
  householdId?: string;
  planId?: string;
  source?: string;
  subscriptionStatus?: string | null;
  at?: string;
};

export type BillingE2eConfig = {
  secretKey: string;
  webhookSecret: string;
  familyPriceId: string;
  trialDays: number;
};

export function isBillingE2eConfigured(): boolean {
  return getBillingE2eConfig() !== null;
}

export function getBillingE2eConfig(): BillingE2eConfig | null {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const familyPriceId = process.env.STRIPE_PRICE_SAAS_FAMILY?.trim();
  const subscriptionsEnabled =
    process.env.STRIPE_SUBSCRIPTIONS_ENABLED?.trim().toLowerCase() === "true";

  if (!secretKey || !webhookSecret || !familyPriceId || !subscriptionsEnabled) {
    return null;
  }

  const trialRaw = process.env.STRIPE_SAAS_TRIAL_DAYS?.trim();
  const trialDays = trialRaw ? Number.parseInt(trialRaw, 10) : 34;

  return {
    secretKey,
    webhookSecret,
    familyPriceId,
    trialDays: Number.isFinite(trialDays) && trialDays > 0 ? trialDays : 34,
  };
}

export function getStripeClientForE2e(): Stripe {
  const config = getBillingE2eConfig();
  if (!config) {
    throw new Error("Stripe billing E2E is not configured");
  }
  return new Stripe(config.secretKey, {
    apiVersion: "2026-12-16.endive",
    typescript: true,
  });
}

const E2E_STRIPE_SAAS_TAX_CODE = "txcd_10103000";

/**
 * Checkout needs an active tax head office. Price tax behavior stays
 * `unspecified` (§19 UStG) so a price is not locked to inclusive or exclusive.
 * Tax Settings defaults cannot be `unspecified`. Stripe accepts only
 * inclusive, exclusive, or inferred_by_currency, and a set default cannot be
 * cleared. Leave an existing default alone.
 */
export async function ensureE2eStripeTaxHeadOffice(): Promise<void> {
  const stripe = getStripeClientForE2e();
  const current = await stripe.tax.settings.retrieve();
  const country = current.head_office?.address?.country?.trim();
  if (current.status === "active" && country) return;

  const behavior = current.defaults?.tax_behavior;
  const behaviorIsSet =
    behavior === "inclusive" ||
    behavior === "exclusive" ||
    behavior === "inferred_by_currency";
  const defaults = behaviorIsSet
    ? undefined
    : {
        // Fallback only when a price is unspecified and Stripe Tax is on.
        // Inclusive keeps the listed EUR amount as the amount due.
        tax_behavior: "inclusive" as const,
        tax_code: current.defaults?.tax_code ?? E2E_STRIPE_SAAS_TAX_CODE,
      };
  const headOffice = country
    ? undefined
    : {
        address: {
          line1: "Marienplatz 1",
          city: "Munich",
          postal_code: "80331",
          country: "DE",
        },
      };

  if (!defaults && !headOffice) return;

  await stripe.tax.settings.update({
    ...(defaults ? { defaults } : {}),
    ...(headOffice ? { head_office: headOffice } : {}),
  });
}

export function clearE2eBillingAnalyticsCapture(
  path = resolveBillingAnalyticsPath(),
): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "");
}

export function readE2eBillingAnalyticsCapture(
  path = resolveBillingAnalyticsPath(),
): E2eBillingAnalyticsRow[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as E2eBillingAnalyticsRow);
}

export function countBillingAnalyticsEvent(
  rows: E2eBillingAnalyticsRow[],
  event: string,
): number {
  return rows.filter((row) => row.event === event).length;
}

export async function getHouseholdBillingState(householdId: string): Promise<{
  planId: string;
  billingMode: string;
  subscriptionStatus: string | null;
  stripeSubscriptionId: string | null;
} | null> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        planId: householdBilling.planId,
        billingMode: householdBilling.billingMode,
        subscriptionStatus: householdBilling.subscriptionStatus,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1);
    return row ?? null;
  });
}

/** Restore plan fields after a temporary E2E grant (Family/comped). */
export async function restoreE2eHouseholdBillingPlan(
  householdId: string,
  snapshot: {
    planId: string;
    billingMode: string;
    subscriptionStatus: string | null;
  },
): Promise<void> {
  await withOwnerDb(async (db) => {
    await db
      .update(householdBilling)
      .set({
        planId: snapshot.planId,
        billingMode: snapshot.billingMode,
        subscriptionStatus: snapshot.subscriptionStatus,
        updatedAt: new Date(),
      })
      .where(eq(householdBilling.householdId, householdId));
  });
}

/** Extract `cs_…` session id from a Stripe Checkout redirect URL. */
export function extractCheckoutSessionIdFromUrl(url: string): string | null {
  const match = url.match(/(cs_(?:test|live)_[A-Za-z0-9]+)/);
  return match?.[1] ?? null;
}

export async function retrieveStripeCheckoutSession(sessionId: string) {
  const stripe = getStripeClientForE2e();
  return stripe.checkout.sessions.retrieve(sessionId);
}

export type E2eTrialSubscription = {
  customerId: string;
  subscriptionId: string;
};

/** Creates a real Stripe test subscription in `trialing` status for webhook simulation. */
export async function createE2eTrialSubscription(input: {
  householdId: string;
  ownerEmail: string;
  ownerUserId: string;
}): Promise<E2eTrialSubscription> {
  const config = getBillingE2eConfig();
  if (!config) {
    throw new Error("Stripe billing E2E is not configured");
  }

  const stripe = getStripeClientForE2e();
  const customer = await stripe.customers.create({
    email: input.ownerEmail.trim().toLowerCase(),
    metadata: { e2e: "billing-trial", household_id: input.householdId },
  });

  const subscription = await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ price: config.familyPriceId }],
    automatic_tax: { enabled: false },
    trial_period_days: config.trialDays,
    metadata: {
      deployment: "saas",
      household_id: input.householdId,
      user_id: input.ownerUserId,
      target_plan_id: "saas_family",
      upgrade_source: "partner_nudge",
    },
  });

  return {
    customerId: customer.id,
    subscriptionId: subscription.id,
  };
}

export function buildCheckoutCompletedEvent(input: {
  eventId: string;
  sessionId: string;
  customerId: string;
  subscriptionId: string;
  householdId: string;
  userId: string;
}): Stripe.Event {
  return {
    id: input.eventId,
    object: "event",
    api_version: "2026-12-16.endive",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    pending_webhooks: 0,
    request: null,
    type: "checkout.session.completed",
    data: {
      object: {
        id: input.sessionId,
        object: "checkout.session",
        mode: "subscription",
        metadata: {
          deployment: "saas",
          household_id: input.householdId,
          user_id: input.userId,
          target_plan_id: "saas_family",
          upgrade_source: "partner_nudge",
        },
        customer: input.customerId,
        subscription: input.subscriptionId,
      },
    },
  } as unknown as Stripe.Event;
}

export async function postStripeWebhookEvent(
  request: APIRequestContext,
  event: Stripe.Event,
): Promise<{ ok: boolean; status: number }> {
  const config = getBillingE2eConfig();
  if (!config) {
    throw new Error("Stripe billing E2E is not configured");
  }

  const payload = JSON.stringify(event);
  const signature = getStripeClientForE2e().webhooks.generateTestHeaderString({
    payload,
    secret: config.webhookSecret,
  });

  const res = await request.post("/api/billing/webhooks/stripe", {
    data: payload,
    headers: {
      "content-type": "application/json",
      "stripe-signature": signature,
    },
  });

  return { ok: res.ok(), status: res.status() };
}

export async function cancelE2eStripeSubscription(
  subscriptionId: string,
): Promise<void> {
  try {
    const stripe = getStripeClientForE2e();
    await stripe.subscriptions.cancel(subscriptionId);
  } catch {
    /* best-effort cleanup */
  }
}

export async function resetE2eHouseholdBillingToFree(
  householdId: string,
): Promise<void> {
  await withOwnerDb(async (db) => {
    const patch = {
      planId: "saas_free" as const,
      billingMode: "none",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      subscriptionStatus: null,
      currentPeriodEnd: null,
      paymentMethod: null,
      compedUntil: null,
      compedNote: null,
      signupTrialUsedAt: null,
      updatedAt: new Date(),
    };
    const updated = await db
      .update(householdBilling)
      .set(patch)
      .where(eq(householdBilling.householdId, householdId))
      .returning({ householdId: householdBilling.householdId });
    if (updated.length === 0) {
      await db.insert(householdBilling).values({
        householdId,
        planId: "saas_free",
        billingMode: "none",
        paymentMethod: null,
        signupTrialUsedAt: null,
      });
    }
  });
}

/** Remove processed webhook rows so a retry simulation can be tested in isolation. */
export async function deleteE2eStripeEventClaim(
  eventId: string,
): Promise<void> {
  const { billingStripeEvents } = await import("@/lib/db/schema");
  await withOwnerDb(async (db) => {
    await db
      .delete(billingStripeEvents)
      .where(eq(billingStripeEvents.id, eventId));
  });
}

export function cleanupE2eBillingArtifacts(
  path = resolveBillingAnalyticsPath(),
): void {
  if (existsSync(path)) {
    rmSync(path, { force: true });
  }
}

export const E2E_GTM_FAMILY_OFFER_SLUG = "e2e_family_offer";
export const E2E_GTM_PARTNER_CAMPAIGN_SLUG = "e2e_partner_nudge";

/**
 * Upsert a live Family offer + partner_nudge campaign for GTM E2E.
 * Uses the env Family price so Checkout + webhooks stay on the test product.
 */
export async function ensureE2eGtmFamilyOfferAndCampaign(input?: {
  promoCode?: string | null;
}): Promise<{ offerId: string; campaignId: string; priceId: string }> {
  const config = getBillingE2eConfig();
  if (!config) {
    throw new Error("Stripe billing E2E is not configured");
  }

  const priceId = config.familyPriceId;
  const promoCode = input?.promoCode?.trim() || "E2EFAMILY";
  const now = new Date();

  return withOwnerDb(async (db) => {
    const [existingOffer] = await db
      .select({ id: billingOffers.id })
      .from(billingOffers)
      .where(eq(billingOffers.slug, E2E_GTM_FAMILY_OFFER_SLUG))
      .limit(1);

    let offerId = existingOffer?.id;
    if (offerId) {
      await db
        .update(billingOffers)
        .set({
          name: "E2E Family offer",
          planId: "saas_family",
          interval: "both",
          stripePriceIdMonthly: priceId,
          displayPriceEn: "€17.99/mo · E2E",
          displayPriceDe: "€17,99/Mo. · E2E",
          benefitLineEn: "E2E Family benefits",
          ctaLabelEn: "Start Family trial",
          badge: "recommended",
          visibility: "public",
          status: "live",
          sortOrder: 1,
          updatedAt: now,
          publishedAt: now,
        })
        .where(eq(billingOffers.id, offerId));
    } else {
      const [inserted] = await db
        .insert(billingOffers)
        .values({
          slug: E2E_GTM_FAMILY_OFFER_SLUG,
          name: "E2E Family offer",
          planId: "saas_family",
          interval: "both",
          stripePriceIdMonthly: priceId,
          displayPriceEn: "€17.99/mo · E2E",
          displayPriceDe: "€17,99/Mo. · E2E",
          benefitLineEn: "E2E Family benefits",
          ctaLabelEn: "Start Family trial",
          badge: "recommended",
          visibility: "public",
          status: "live",
          sortOrder: 1,
          createdAt: now,
          updatedAt: now,
          publishedAt: now,
        })
        .returning({ id: billingOffers.id });
      offerId = inserted?.id;
    }
    if (!offerId) throw new Error("Failed to upsert E2E GTM offer");

    const [existingCampaign] = await db
      .select({ id: billingCampaigns.id })
      .from(billingCampaigns)
      .where(eq(billingCampaigns.slug, E2E_GTM_PARTNER_CAMPAIGN_SLUG))
      .limit(1);

    let campaignId = existingCampaign?.id;
    if (campaignId) {
      await db
        .update(billingCampaigns)
        .set({
          name: "E2E partner nudge",
          offerIds: [offerId],
          surfaces: ["partner_nudge", "usage_tab"],
          audience: "all",
          utmCampaign: "e2e_partner",
          promoCode,
          status: "live",
          updatedAt: now,
          publishedAt: now,
        })
        .where(eq(billingCampaigns.id, campaignId));
    } else {
      const [inserted] = await db
        .insert(billingCampaigns)
        .values({
          slug: E2E_GTM_PARTNER_CAMPAIGN_SLUG,
          name: "E2E partner nudge",
          offerIds: [offerId],
          surfaces: ["partner_nudge", "usage_tab"],
          audience: "all",
          utmCampaign: "e2e_partner",
          promoCode,
          status: "live",
          createdAt: now,
          updatedAt: now,
          publishedAt: now,
        })
        .returning({ id: billingCampaigns.id });
      campaignId = inserted?.id;
    }
    if (!campaignId) throw new Error("Failed to upsert E2E GTM campaign");

    return { offerId, campaignId, priceId };
  });
}
