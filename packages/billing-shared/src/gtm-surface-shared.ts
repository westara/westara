/** Client-safe: resolve which live campaign/offer drives a product surface. */

import type { PlanId } from "@captain/entitlements-shared/catalog-shared";
import type { BillingCheckoutSource } from "./billing-checkout-source-shared";
import {
  type BillingCampaignRow,
  type BillingOfferRow,
  campaignSurfaceLabel,
  GTM_CAMPAIGN_SURFACES,
  type GtmCampaignAudience,
  type GtmCampaignSurface,
  type GtmPaidPlanId,
  type GtmSurfaceHealthRow,
  isCampaignActiveForSurface,
  pickCheckoutPriceId,
} from "./gtm-shared";
import type { SaasSubscriptionPlan } from "./subscriptions-shared";

export type GtmAudienceContext = {
  planId?: PlanId | null;
  subscriptionStatus?: string | null;
  billingMode?: string | null;
  memberCount?: number | null;
  pendingInviteCount?: number | null;
};

export type GtmSurfacePresentation = {
  surface: GtmCampaignSurface;
  campaignId: string;
  campaignSlug: string;
  utmCampaign: string | null;
  promoCode: string | null;
  /** Stripe coupon id for Checkout `discounts` when set. */
  stripeCouponId: string | null;
  offerId: string | null;
  offerSlug: string | null;
  planId: GtmPaidPlanId;
  displayPriceEn: string | null;
  displayPriceDe: string | null;
  benefitLineEn: string | null;
  benefitLineDe: string | null;
  ctaLabelEn: string | null;
  ctaLabelDe: string | null;
  badge: BillingOfferRow["badge"];
  trialDaysOverride: number | null;
  stripePriceIdMonthly: string | null;
  stripePriceIdYearly: string | null;
  /** Deep link into usage/plans with attribution. */
  upgradeHref: string;
  checkoutSource: BillingCheckoutSource;
};

/** Default plan a surface optimizes for when the campaign links multiple offers. */
export function defaultPlanForSurface(
  surface: GtmCampaignSurface,
): GtmPaidPlanId {
  switch (surface) {
    case "partner_nudge":
      return "saas_family";
    case "bridge_household_teaser":
    case "plan_upgrade_rescue":
    case "usage_tab":
    case "landing_teaser":
    case "plans":
      return "saas_pro";
  }
}

export function surfaceToCheckoutSource(
  surface: GtmCampaignSurface,
): BillingCheckoutSource {
  switch (surface) {
    case "partner_nudge":
      return "partner_nudge";
    case "bridge_household_teaser":
      return "bridge_household_teaser";
    case "plan_upgrade_rescue":
      return "usage_tab";
    case "usage_tab":
      return "usage_tab";
    case "plans":
      return "plans_page";
    case "landing_teaser":
      return "plans_page";
  }
}

export function audienceMatches(
  audience: GtmCampaignAudience,
  ctx: GtmAudienceContext,
): boolean {
  switch (audience) {
    case "all":
      return true;
    case "free":
      return ctx.planId === "saas_free" || ctx.planId == null;
    case "trial":
      return (
        ctx.billingMode === "trial" ||
        ctx.subscriptionStatus === "trialing" ||
        ctx.subscriptionStatus === "trial"
      );
    case "solo_only":
      return ctx.planId === "saas_pro";
    case "household_without_partner":
      return (
        (ctx.planId === "saas_free" || ctx.planId === "saas_pro") &&
        (ctx.memberCount == null || ctx.memberCount <= 1) &&
        (ctx.pendingInviteCount == null || ctx.pendingInviteCount === 0)
      );
  }
}

function planQueryParam(plan: GtmPaidPlanId): "solo" | "family" {
  return plan === "saas_family" ? "family" : "solo";
}

export function buildGtmUpgradeHref(input: {
  planId: GtmPaidPlanId;
  source: BillingCheckoutSource;
  offerSlug?: string | null;
  utmCampaign?: string | null;
  promoCode?: string | null;
  basePath?: "usage" | "plans";
}): string {
  if (input.basePath === "plans") {
    const params = new URLSearchParams();
    if (input.offerSlug) params.set("offer", input.offerSlug);
    if (input.utmCampaign) params.set("utm_campaign", input.utmCampaign);
    if (input.promoCode) params.set("promo", input.promoCode);
    params.set("plan", planQueryParam(input.planId));
    const qs = params.toString();
    return qs ? `/plans?${qs}` : "/plans";
  }

  const params = new URLSearchParams({
    plan: planQueryParam(input.planId),
    source: input.source,
  });
  if (input.offerSlug) params.set("offer", input.offerSlug);
  if (input.utmCampaign) params.set("utm_campaign", input.utmCampaign);
  if (input.promoCode) params.set("promo", input.promoCode);
  return `/settings/billing?${params.toString()}`;
}

function pickOfferForCampaign(
  campaign: BillingCampaignRow,
  offersById: Map<string, BillingOfferRow>,
  preferredPlan: GtmPaidPlanId,
): BillingOfferRow | null {
  const linked = campaign.offerIds
    .map((id) => offersById.get(id))
    .filter((o): o is BillingOfferRow => Boolean(o))
    .filter((o) => o.status === "live" && o.visibility !== "ops_only");

  if (linked.length === 0) {
    // Campaign without offers still can steer plan + UTM via defaults.
    return null;
  }

  const preferred = linked.find((o) => o.planId === preferredPlan);
  if (preferred) return preferred;
  return linked.sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null;
}

/**
 * Pick the best live campaign for a surface given audience context.
 * Prefers campaigns with linked live offers, then most recently updated.
 */
export function resolveGtmSurfacePresentation(input: {
  surface: GtmCampaignSurface;
  campaigns: readonly BillingCampaignRow[];
  offers: readonly BillingOfferRow[];
  audience: GtmAudienceContext;
  preferredPlan?: GtmPaidPlanId;
  now?: Date;
}): GtmSurfacePresentation | null {
  const preferredPlan =
    input.preferredPlan ?? defaultPlanForSurface(input.surface);
  const offersById = new Map(input.offers.map((o) => [o.id, o]));

  const candidates = input.campaigns
    .filter((c) => isCampaignActiveForSurface(c, input.surface))
    .filter((c) => audienceMatches(c.audience, input.audience))
    .map((campaign) => {
      const offer = pickOfferForCampaign(campaign, offersById, preferredPlan);
      return { campaign, offer };
    })
    .sort((a, b) => {
      // Prefer rows with a live offer
      const offerScore = (x: typeof a) => (x.offer ? 1 : 0);
      const dOffer = offerScore(b) - offerScore(a);
      if (dOffer !== 0) return dOffer;
      const aUpdated = Date.parse(a.campaign.updatedAt) || 0;
      const bUpdated = Date.parse(b.campaign.updatedAt) || 0;
      return bUpdated - aUpdated;
    });

  const top = candidates[0];
  if (!top) return null;

  const planId = top.offer?.planId ?? preferredPlan;
  const source = surfaceToCheckoutSource(input.surface);
  const basePath =
    input.surface === "plans" || input.surface === "landing_teaser"
      ? "plans"
      : "usage";

  return {
    surface: input.surface,
    campaignId: top.campaign.id,
    campaignSlug: top.campaign.slug,
    utmCampaign: top.campaign.utmCampaign,
    promoCode: top.campaign.promoCode,
    stripeCouponId: top.campaign.stripeCouponId,
    offerId: top.offer?.id ?? null,
    offerSlug: top.offer?.slug ?? null,
    planId,
    displayPriceEn: top.offer?.displayPriceEn ?? null,
    displayPriceDe: top.offer?.displayPriceDe ?? null,
    benefitLineEn: top.offer?.benefitLineEn ?? null,
    benefitLineDe: top.offer?.benefitLineDe ?? null,
    ctaLabelEn: top.offer?.ctaLabelEn ?? null,
    ctaLabelDe: top.offer?.ctaLabelDe ?? null,
    badge: top.offer?.badge ?? null,
    trialDaysOverride: top.offer?.trialDaysOverride ?? null,
    stripePriceIdMonthly: top.offer?.stripePriceIdMonthly ?? null,
    stripePriceIdYearly: top.offer?.stripePriceIdYearly ?? null,
    upgradeHref: buildGtmUpgradeHref({
      planId,
      source,
      offerSlug: top.offer?.slug,
      utmCampaign: top.campaign.utmCampaign,
      promoCode: top.campaign.promoCode,
      basePath,
    }),
    checkoutSource: source,
  };
}

export type CheckoutPromotionResolution = {
  promoCode: string | null;
  stripeCouponId: string | null;
  campaignSlug: string | null;
};

/**
 * Find the best live campaign promotion for a checkout offer slug.
 * Used to apply Stripe coupons without the client knowing campaign IDs.
 */
export function resolvePromotionForOfferSlug(input: {
  offerSlug: string | null | undefined;
  campaigns: readonly BillingCampaignRow[];
  offers: readonly BillingOfferRow[];
}): CheckoutPromotionResolution | null {
  const slug = input.offerSlug?.trim();
  if (!slug) return null;
  const offer = input.offers.find(
    (o) => o.slug === slug && o.status === "live",
  );
  if (!offer) return null;

  const candidates = input.campaigns
    .filter((c) => c.effectiveStatus === "live")
    .filter((c) => c.offerIds.includes(offer.id))
    .filter((c) => c.promoCode || c.stripeCouponId)
    .sort((a, b) => {
      const aUpdated = Date.parse(a.updatedAt) || 0;
      const bUpdated = Date.parse(b.updatedAt) || 0;
      return bUpdated - aUpdated;
    });

  const top = candidates[0];
  if (!top) return null;
  return {
    promoCode: top.promoCode,
    stripeCouponId: top.stripeCouponId,
    campaignSlug: top.slug,
  };
}

/**
 * Resolve Checkout discounts from the GTM catalog only.
 * Client coupon ids must match a live campaign — never trust arbitrary Stripe coupon ids.
 * Customer-facing promo codes are attribution/metadata only (Stripe `allow_promotion_codes`
 * handles entry when no coupon discount is pre-applied).
 */
export function resolveCheckoutPromotionFromCatalog(input: {
  offerSlug?: string | null;
  couponId?: string | null;
  promoCode?: string | null;
  campaigns: readonly BillingCampaignRow[];
  offers: readonly BillingOfferRow[];
}): CheckoutPromotionResolution {
  const explicitCoupon = input.couponId?.trim() || null;
  const explicitPromo = input.promoCode?.trim() || null;

  const liveCampaigns = input.campaigns.filter(
    (c) => c.effectiveStatus === "live",
  );
  const allowlistedByCoupon = new Map<string, BillingCampaignRow>();
  for (const campaign of liveCampaigns) {
    const id = campaign.stripeCouponId?.trim();
    if (id) allowlistedByCoupon.set(id, campaign);
  }

  if (explicitCoupon) {
    const campaign = allowlistedByCoupon.get(explicitCoupon);
    if (!campaign) {
      throw new Error("INVALID_CHECKOUT_COUPON");
    }
    return {
      stripeCouponId: explicitCoupon,
      promoCode: explicitPromo ?? campaign.promoCode,
      campaignSlug: campaign.slug,
    };
  }

  if (explicitPromo) {
    const promoKey = explicitPromo.toLowerCase();
    const byPromo = liveCampaigns.find(
      (campaign) => campaign.promoCode?.trim().toLowerCase() === promoKey,
    );
    if (byPromo) {
      const coupon = byPromo.stripeCouponId?.trim() || null;
      return {
        stripeCouponId:
          coupon && allowlistedByCoupon.has(coupon) ? coupon : null,
        promoCode: explicitPromo,
        campaignSlug: byPromo.slug,
      };
    }
  }

  const fromOffer = resolvePromotionForOfferSlug({
    offerSlug: input.offerSlug,
    campaigns: input.campaigns,
    offers: input.offers,
  });
  if (fromOffer) {
    // Only apply a coupon when it is still on a live campaign (offer path already filters).
    const coupon = fromOffer.stripeCouponId?.trim() || null;
    if (coupon && !allowlistedByCoupon.has(coupon)) {
      return {
        stripeCouponId: null,
        promoCode: explicitPromo ?? fromOffer.promoCode,
        campaignSlug: fromOffer.campaignSlug,
      };
    }
    return {
      stripeCouponId: coupon,
      promoCode: explicitPromo ?? fromOffer.promoCode,
      campaignSlug: fromOffer.campaignSlug,
    };
  }

  return {
    stripeCouponId: null,
    promoCode: explicitPromo,
    campaignSlug: null,
  };
}

/** Build Ops surface-health rows for all known surfaces. */
export function buildSurfaceHealthRows(input: {
  campaigns: readonly BillingCampaignRow[];
  offers: readonly BillingOfferRow[];
  /** Defaults to everyone (`all` audiences). */
  audience?: GtmAudienceContext;
}): GtmSurfaceHealthRow[] {
  const audience = input.audience ?? {};
  return GTM_CAMPAIGN_SURFACES.map((surface) => {
    const presentation = resolveGtmSurfacePresentation({
      surface,
      campaigns: input.campaigns,
      offers: input.offers,
      audience,
    });
    const matching = input.campaigns.filter(
      (c) =>
        c.effectiveStatus === "live" &&
        c.surfaces.includes(surface) &&
        audienceMatches(c.audience, audience),
    );
    return {
      surface,
      label: campaignSurfaceLabel(surface),
      live: Boolean(presentation),
      campaignCount: matching.length,
      primaryCampaignSlug: presentation?.campaignSlug ?? null,
      primaryCampaignName:
        input.campaigns.find((c) => c.id === presentation?.campaignId)?.name ??
        null,
      offerSlug: presentation?.offerSlug ?? null,
      planId: presentation?.planId ?? null,
      promoCode: presentation?.promoCode ?? null,
      stripeCouponId: presentation?.stripeCouponId ?? null,
      utmCampaign: presentation?.utmCampaign ?? null,
    };
  });
}

/** Resolve a live offer by slug for checkout (must match plan when provided). */
export function resolveLiveOfferForCheckout(input: {
  offerSlug: string | null | undefined;
  planId: SaasSubscriptionPlan;
  offers: readonly BillingOfferRow[];
  preferInterval?: "month" | "year";
}): { offer: BillingOfferRow; priceId: string } | null {
  const slug = input.offerSlug?.trim();
  if (!slug) return null;
  const offer = input.offers.find(
    (o) =>
      o.slug === slug &&
      o.status === "live" &&
      o.planId === input.planId &&
      o.visibility !== "ops_only",
  );
  if (!offer) return null;
  const priceId = pickCheckoutPriceId(offer, input.preferInterval ?? "month");
  if (!priceId) {
    if (input.preferInterval === "year") {
      throw new Error("YEARLY_PRICE_NOT_CONFIGURED");
    }
    return null;
  }
  return { offer, priceId };
}

export function presentationDisplayPrice(
  presentation: GtmSurfacePresentation | null | undefined,
  locale: "en" | "de",
): string | null {
  if (!presentation) return null;
  if (locale === "de") {
    return (
      presentation.displayPriceDe?.trim() ||
      presentation.displayPriceEn?.trim() ||
      null
    );
  }
  return (
    presentation.displayPriceEn?.trim() ||
    presentation.displayPriceDe?.trim() ||
    null
  );
}

export function presentationCtaLabel(
  presentation: GtmSurfacePresentation | null | undefined,
  locale: "en" | "de",
  fallback: string,
): string {
  if (!presentation) return fallback;
  if (locale === "de") {
    return (
      presentation.ctaLabelDe?.trim() ||
      presentation.ctaLabelEn?.trim() ||
      fallback
    );
  }
  return (
    presentation.ctaLabelEn?.trim() ||
    presentation.ctaLabelDe?.trim() ||
    fallback
  );
}
