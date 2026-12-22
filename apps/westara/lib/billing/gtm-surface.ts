import "server-only";

import { asc, desc } from "drizzle-orm";

import {
  getCachedGtmCatalog,
  setCachedGtmCatalog,
} from "@/lib/billing/gtm-catalog-cache";
import {
  type BillingCampaignRow,
  type BillingOfferRow,
  type GtmCampaignAudience,
  type GtmCampaignStatus,
  type GtmCampaignSurface,
  type GtmOfferBadge,
  type GtmOfferInterval,
  type GtmOfferStatus,
  type GtmOfferVisibility,
  type GtmPaidPlanId,
  isGtmCampaignAudience,
  isGtmCampaignStatus,
  isGtmOfferBadge,
  isGtmOfferInterval,
  isGtmOfferStatus,
  isGtmOfferVisibility,
  isGtmPaidPlanId,
  isGtmSuccessMetric,
  parseCampaignSurfaces,
  parseStringIdArray,
  resolveCampaignEffectiveStatus,
} from "@/lib/billing/gtm-shared";
import {
  type GtmAudienceContext,
  type GtmSurfacePresentation,
  resolveCheckoutPromotionFromCatalog,
  resolveGtmSurfacePresentation,
  resolveLiveOfferForCheckout,
} from "@/lib/billing/gtm-surface-shared";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import { withOwnerDb } from "@/lib/db";
import { billingCampaigns, billingOffers } from "@/lib/db/billing-schema";

function toIso(value: Date | null | undefined): string | null {
  if (!value) return null;
  return value.toISOString();
}

function mapOffer(row: typeof billingOffers.$inferSelect): BillingOfferRow {
  const planId: GtmPaidPlanId = isGtmPaidPlanId(row.planId)
    ? row.planId
    : "saas_pro";
  const interval: GtmOfferInterval = isGtmOfferInterval(row.interval)
    ? row.interval
    : "both";
  const status: GtmOfferStatus = isGtmOfferStatus(row.status)
    ? row.status
    : "draft";
  const visibility: GtmOfferVisibility = isGtmOfferVisibility(row.visibility)
    ? row.visibility
    : "public";
  const badge: GtmOfferBadge | null =
    row.badge && isGtmOfferBadge(row.badge) ? row.badge : null;

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    planId,
    interval,
    stripePriceIdMonthly: row.stripePriceIdMonthly,
    stripePriceIdYearly: row.stripePriceIdYearly,
    displayPriceEn: row.displayPriceEn,
    displayPriceDe: row.displayPriceDe,
    benefitLineEn: row.benefitLineEn,
    benefitLineDe: row.benefitLineDe,
    ctaLabelEn: row.ctaLabelEn,
    ctaLabelDe: row.ctaLabelDe,
    badge,
    trialDaysOverride: row.trialDaysOverride,
    visibility,
    status,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: toIso(row.publishedAt),
    publishedBy: row.publishedBy,
  };
}

function mapCampaign(
  row: typeof billingCampaigns.$inferSelect,
  now = new Date(),
): BillingCampaignRow {
  const status: GtmCampaignStatus = isGtmCampaignStatus(row.status)
    ? row.status
    : "draft";
  const audience: GtmCampaignAudience = isGtmCampaignAudience(row.audience)
    ? row.audience
    : "all";
  const successMetric =
    row.successMetric && isGtmSuccessMetric(row.successMetric)
      ? row.successMetric
      : null;

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    hypothesis: row.hypothesis,
    startsAt: toIso(row.startsAt),
    endsAt: toIso(row.endsAt),
    offerIds: parseStringIdArray(row.offerIds),
    surfaces: parseCampaignSurfaces(row.surfaces),
    audience,
    utmCampaign: row.utmCampaign,
    promoCode: row.promoCode,
    stripeCouponId: row.stripeCouponId,
    successMetric,
    status,
    effectiveStatus: resolveCampaignEffectiveStatus(
      status,
      row.startsAt,
      row.endsAt,
      now,
    ),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: toIso(row.publishedAt),
    publishedBy: row.publishedBy,
  };
}

/**
 * Hot-path catalog load — no seed (Ops workspace seeds drafts).
 * Cached ~45s process-local to keep layout / Bridge / webhooks cheap.
 */
async function loadGtmCatalog(): Promise<{
  offers: BillingOfferRow[];
  campaigns: BillingCampaignRow[];
}> {
  const cached = getCachedGtmCatalog();
  if (cached) return cached;

  try {
    const [offerRows, campaignRows] = await withOwnerDb(async (db) => {
      const offers = await db
        .select()
        .from(billingOffers)
        .orderBy(asc(billingOffers.sortOrder));
      const campaigns = await db
        .select()
        .from(billingCampaigns)
        .orderBy(desc(billingCampaigns.updatedAt));
      return [offers, campaigns] as const;
    });
    const data = {
      offers: offerRows.map(mapOffer),
      campaigns: campaignRows.map((row) => mapCampaign(row)),
    };
    setCachedGtmCatalog(data);
    return data;
  } catch {
    return { offers: [], campaigns: [] };
  }
}

export async function resolveSurfacePresentation(
  surface: GtmCampaignSurface,
  audience: GtmAudienceContext,
  preferredPlan?: GtmPaidPlanId,
): Promise<GtmSurfacePresentation | null> {
  const { offers, campaigns } = await loadGtmCatalog();
  return resolveGtmSurfacePresentation({
    surface,
    campaigns,
    offers,
    audience,
    preferredPlan,
  });
}

export async function resolveSurfacePresentations(
  surfaces: readonly GtmCampaignSurface[],
  audience: GtmAudienceContext,
): Promise<Partial<Record<GtmCampaignSurface, GtmSurfacePresentation | null>>> {
  const { offers, campaigns } = await loadGtmCatalog();
  const out: Partial<
    Record<GtmCampaignSurface, GtmSurfacePresentation | null>
  > = {};
  for (const surface of surfaces) {
    out[surface] = resolveGtmSurfacePresentation({
      surface,
      campaigns,
      offers,
      audience,
    });
  }
  return out;
}

/** Resolve Stripe price for checkout from a live offer slug, if any. */
export async function resolveCheckoutPriceFromOfferSlug(input: {
  offerSlug: string | null | undefined;
  planId: SaasSubscriptionPlan;
  preferInterval?: "month" | "year";
}): Promise<{
  priceId: string;
  offerSlug: string;
  trialDaysOverride: number | null;
} | null> {
  if (!input.offerSlug?.trim()) return null;
  const { offers } = await loadGtmCatalog();
  let resolved: ReturnType<typeof resolveLiveOfferForCheckout>;
  try {
    resolved = resolveLiveOfferForCheckout({
      offerSlug: input.offerSlug,
      planId: input.planId,
      offers,
      preferInterval: input.preferInterval,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "YEARLY_PRICE_NOT_CONFIGURED"
    ) {
      throw new SubscriptionError("YEARLY_PRICE_NOT_CONFIGURED");
    }
    throw error;
  }
  if (!resolved) return null;
  return {
    priceId: resolved.priceId,
    offerSlug: resolved.offer.slug,
    trialDaysOverride: resolved.offer.trialDaysOverride,
  };
}

/** Live public offers for marketing labels (already in gtm-service; re-export convenience). */
export async function getLiveOffersAndCampaigns(): Promise<{
  offers: BillingOfferRow[];
  campaigns: BillingCampaignRow[];
}> {
  return loadGtmCatalog();
}

/**
 * Resolve Stripe coupon / customer promo for Checkout.
 * Coupons must appear on a live GTM campaign — client-supplied ids are allowlisted only.
 */
export async function resolveCheckoutPromotion(input: {
  offerSlug?: string | null;
  /** Explicit coupon from client deep link — must match a live campaign. */
  couponId?: string | null;
  promoCode?: string | null;
}): Promise<{
  stripeCouponId: string | null;
  promoCode: string | null;
  campaignSlug: string | null;
}> {
  const { offers, campaigns } = await loadGtmCatalog();
  return resolveCheckoutPromotionFromCatalog({
    offerSlug: input.offerSlug,
    couponId: input.couponId,
    promoCode: input.promoCode,
    campaigns,
    offers,
  });
}
