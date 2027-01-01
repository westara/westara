import "server-only";

import {
  findGtmPublishClaimViolation,
  formatGtmClaimBlockedError,
  type GtmPublishCopyFields,
  gtmClaimBlockedPublicMessage,
} from "@captain/billing-shared/gtm-claim-lint-shared";
import {
  type BillingCampaignRow,
  type BillingOfferRow,
  buildCatalogHighlights,
  DEFAULT_OFFER_SEED,
  defaultCatalogDisplayPrice,
  type GtmCampaignAudience,
  type GtmCampaignStatus,
  type GtmCampaignSurface,
  type GtmCatalogPlanCard,
  type GtmOfferBadge,
  type GtmOfferInterval,
  type GtmOfferStatus,
  type GtmOfferVisibility,
  type GtmPaidPlanId,
  type GtmSuccessMetric,
  type GtmWorkspaceSnapshot,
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
  planRoleLabel,
  resolveCampaignEffectiveStatus,
  resolvePublicPriceLabel,
} from "@captain/billing-shared/gtm-shared";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  getSaasPriceIds,
  getSaasTrialDays,
  getStripeSecretKey,
  isStripeConfigured,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { invalidateGtmCatalogCache } from "@/lib/billing/gtm-catalog-cache";
import { buildSurfaceHealthRows } from "@/lib/billing/gtm-surface-shared";
import { saasPlanCanonAmountsFromOffers } from "@/lib/billing/in-app-plan-amounts-shared";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import { withOwnerDb } from "@/lib/db";
import { billingCampaigns, billingOffers } from "@/lib/db/billing-schema";
import { PLAN_CATALOG } from "@/lib/entitlements/plans-shared";
import type {
  BillingCampaignUpsertInput,
  BillingOfferUpsertInput,
} from "@/lib/validations/billing-gtm";

export class GtmServiceError extends Error {
  constructor(code: string) {
    super(code);
    this.name = "GtmServiceError";
  }
}

function toIso(value: Date | null | undefined): string | null {
  if (!value) return null;
  return value.toISOString();
}

function mapOfferRow(row: typeof billingOffers.$inferSelect): BillingOfferRow {
  const planId = isGtmPaidPlanId(row.planId) ? row.planId : "saas_pro";
  const interval: GtmOfferInterval = isGtmOfferInterval(row.interval)
    ? row.interval
    : "both";
  const status: GtmOfferStatus = isGtmOfferStatus(row.status)
    ? row.status
    : "draft";
  const visibility: GtmOfferVisibility = isGtmOfferVisibility(row.visibility)
    ? row.visibility
    : "public";
  const badge =
    row.badge && isGtmOfferBadge(row.badge)
      ? (row.badge as GtmOfferBadge)
      : null;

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

function mapCampaignRow(
  row: typeof billingCampaigns.$inferSelect,
  now = new Date(),
): BillingCampaignRow {
  const status: GtmCampaignStatus = isGtmCampaignStatus(row.status)
    ? row.status
    : "draft";
  const audience: GtmCampaignAudience = isGtmCampaignAudience(row.audience)
    ? row.audience
    : "all";
  const surfaces = parseCampaignSurfaces(row.surfaces);
  const offerIds = parseStringIdArray(row.offerIds);
  const successMetric =
    row.successMetric && isGtmSuccessMetric(row.successMetric)
      ? (row.successMetric as GtmSuccessMetric)
      : null;

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    hypothesis: row.hypothesis,
    startsAt: toIso(row.startsAt),
    endsAt: toIso(row.endsAt),
    offerIds,
    surfaces,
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

async function listOfferRows(): Promise<BillingOfferRow[]> {
  const rows = await withOwnerDb(async (db) =>
    db
      .select()
      .from(billingOffers)
      .orderBy(asc(billingOffers.sortOrder), asc(billingOffers.name)),
  );
  return rows.map(mapOfferRow);
}

async function listCampaignRows(): Promise<BillingCampaignRow[]> {
  const rows = await withOwnerDb(async (db) =>
    db
      .select()
      .from(billingCampaigns)
      .orderBy(desc(billingCampaigns.updatedAt)),
  );
  return rows.map((row) => mapCampaignRow(row));
}

/** Seed default Solo/Family offers once when the table is empty. */
export async function ensureDefaultOffersSeeded(): Promise<void> {
  await resolveStripeAccountMode();
  await withOwnerDb(async (db) => {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(billingOffers);
    if (count > 0) return;

    const prices = getSaasPriceIds();
    const now = new Date();

    await db.insert(billingOffers).values(
      DEFAULT_OFFER_SEED.map((seed) => ({
        slug: seed.slug,
        name: seed.name,
        planId: seed.planId,
        interval: seed.interval,
        stripePriceIdMonthly:
          seed.planId === "saas_pro" ? prices.pro : prices.family,
        stripePriceIdYearly: null,
        displayPriceEn: seed.displayPriceEn,
        displayPriceDe: seed.displayPriceDe,
        benefitLineEn: seed.benefitLineEn,
        benefitLineDe: seed.benefitLineDe,
        ctaLabelEn: seed.ctaLabelEn,
        ctaLabelDe: seed.ctaLabelDe,
        badge: seed.badge,
        trialDaysOverride: null,
        visibility: "public",
        status: "draft",
        sortOrder: seed.sortOrder,
        createdAt: now,
        updatedAt: now,
      })),
    );
  });
}

function buildCatalog(
  offers: BillingOfferRow[],
  env: GtmWorkspaceSnapshot["env"],
): GtmCatalogPlanCard[] {
  const planIds = ["saas_free", "saas_pro", "saas_family"] as const;

  return planIds.map((planId) => {
    const def = PLAN_CATALOG[planId];
    const liveOffer =
      offers
        .filter((o) => o.planId === planId && o.status === "live")
        .sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null;

    const members = def.quotas.max_household_members;
    const symbols = def.quotas.max_symbols;

    let checkoutMonthly: string | null = null;
    let checkoutYearly: string | null = null;
    if (planId === "saas_pro") {
      checkoutMonthly =
        liveOffer?.stripePriceIdMonthly ?? env.proPriceId ?? null;
      checkoutYearly = liveOffer?.stripePriceIdYearly ?? null;
    } else if (planId === "saas_family") {
      checkoutMonthly =
        liveOffer?.stripePriceIdMonthly ?? env.familyPriceId ?? null;
      checkoutYearly = liveOffer?.stripePriceIdYearly ?? null;
    }

    const amounts = saasPlanCanonAmountsFromOffers({
      planId,
      offers,
      monthlyPriceId:
        planId === "saas_pro"
          ? env.proPriceId
          : planId === "saas_family"
            ? env.familyPriceId
            : null,
    });

    return {
      planId,
      label: def.label,
      role: planRoleLabel(planId),
      members: members < 0 ? "unlimited" : members,
      symbols: symbols < 0 ? "unlimited" : symbols,
      highlights: buildCatalogHighlights(planId),
      recommended: planId === "saas_pro",
      checkoutPriceIds: {
        monthly: checkoutMonthly,
        yearly: checkoutYearly,
      },
      liveOffer,
      envDisplayLabel:
        planId === "saas_pro"
          ? env.proDisplay
          : planId === "saas_family"
            ? env.familyDisplay
            : "Free",
      monthlyAmountMinor: amounts.monthlyAmountMinor,
      yearlyAmountMinor: amounts.yearlyAmountMinor,
    };
  });
}

/** Hot path — no seed; empty until Ops publishes live offers. */
export async function listLivePublicOffers(): Promise<BillingOfferRow[]> {
  try {
    const offers = await listOfferRows();
    return offers.filter(
      (o) => o.status === "live" && o.visibility === "public",
    );
  } catch {
    // Table may not exist yet before migrate — fall back silently.
    return [];
  }
}

export type GtmPublicTruth = {
  liveOffers: BillingOfferRow[];
  activeCampaignSlugs: string[];
};

/**
 * Live public offers and running campaigns. Reads only: unlike the Ops
 * workspace it never seeds offers. Throws when the tables cannot be read.
 */
export async function loadGtmPublicTruth(): Promise<GtmPublicTruth> {
  const [offers, campaigns] = await Promise.all([
    listOfferRows(),
    listCampaignRows(),
  ]);
  return {
    liveOffers: offers.filter(
      (o) => o.status === "live" && o.visibility === "public",
    ),
    activeCampaignSlugs: campaigns
      .filter((c) => c.effectiveStatus === "live")
      .map((c) => c.slug),
  };
}

export async function getGtmWorkspaceSnapshot(input: {
  canManage: boolean;
  canPublish: boolean;
  canComped: boolean;
}): Promise<GtmWorkspaceSnapshot> {
  await ensureDefaultOffersSeeded();
  const [offers, campaigns] = await Promise.all([
    listOfferRows(),
    listCampaignRows(),
  ]);

  const prices = getSaasPriceIds();
  const env: GtmWorkspaceSnapshot["env"] = {
    subscriptionsEnabled: isSubscriptionBillingEnabled(),
    stripeConfigured: isStripeConfigured(),
    trialDays: getSaasTrialDays(),
    proPriceId: prices.pro,
    familyPriceId: prices.family,
    /** Catalog seed ladder — not env. */
    proDisplay: defaultCatalogDisplayPrice("saas_pro", "en"),
    familyDisplay: defaultCatalogDisplayPrice("saas_family", "en"),
  };

  return {
    generatedAt: new Date().toISOString(),
    catalog: buildCatalog(offers, env),
    offers,
    campaigns,
    surfaceHealth: buildSurfaceHealthRows({ campaigns, offers }),
    env,
    capabilities: {
      canManage: input.canManage,
      canPublish: input.canPublish,
      canComped: input.canComped,
    },
  };
}

export async function createOffer(
  input: BillingOfferUpsertInput,
): Promise<BillingOfferRow> {
  const now = new Date();
  try {
    const [row] = await withOwnerDb(async (db) =>
      db
        .insert(billingOffers)
        .values({
          slug: input.slug,
          name: input.name,
          planId: input.planId,
          interval: input.interval,
          stripePriceIdMonthly: input.stripePriceIdMonthly ?? null,
          stripePriceIdYearly: input.stripePriceIdYearly ?? null,
          displayPriceEn: input.displayPriceEn ?? null,
          displayPriceDe: input.displayPriceDe ?? null,
          benefitLineEn: input.benefitLineEn ?? null,
          benefitLineDe: input.benefitLineDe ?? null,
          ctaLabelEn: input.ctaLabelEn ?? null,
          ctaLabelDe: input.ctaLabelDe ?? null,
          badge: input.badge ?? null,
          trialDaysOverride: input.trialDaysOverride ?? null,
          visibility: input.visibility,
          status: "draft",
          sortOrder: input.sortOrder,
          createdAt: now,
          updatedAt: now,
        })
        .returning(),
    );
    if (!row) throw new GtmServiceError("OFFER_CREATE_FAILED");
    invalidateGtmCatalogCache();
    return mapOfferRow(row);
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "23505"
    ) {
      throw new GtmServiceError("OFFER_SLUG_EXISTS");
    }
    throw err;
  }
}

function offerCopyFields(row: {
  displayPriceEn: string | null;
  displayPriceDe: string | null;
  benefitLineEn: string | null;
  benefitLineDe: string | null;
  ctaLabelEn: string | null;
  ctaLabelDe: string | null;
}): GtmPublishCopyFields {
  return {
    displayPriceEn: row.displayPriceEn,
    displayPriceDe: row.displayPriceDe,
    benefitLineEn: row.benefitLineEn,
    benefitLineDe: row.benefitLineDe,
    ctaLabelEn: row.ctaLabelEn,
    ctaLabelDe: row.ctaLabelDe,
  };
}

function throwIfGtmClaimBlocked(
  fields: GtmPublishCopyFields,
  slug: string,
): void {
  const hit = findGtmPublishClaimViolation(fields);
  if (!hit) return;
  throw new GtmServiceError(formatGtmClaimBlockedError(hit, slug));
}

async function assertLinkedOffersPublishable(
  offerIds: readonly string[],
): Promise<void> {
  if (offerIds.length === 0) return;
  const rows = await withOwnerDb(async (db) =>
    db
      .select({
        slug: billingOffers.slug,
        displayPriceEn: billingOffers.displayPriceEn,
        displayPriceDe: billingOffers.displayPriceDe,
        benefitLineEn: billingOffers.benefitLineEn,
        benefitLineDe: billingOffers.benefitLineDe,
        ctaLabelEn: billingOffers.ctaLabelEn,
        ctaLabelDe: billingOffers.ctaLabelDe,
      })
      .from(billingOffers)
      .where(inArray(billingOffers.id, [...offerIds])),
  );
  for (const row of rows) {
    throwIfGtmClaimBlocked(offerCopyFields(row), row.slug);
  }
}

export async function updateOffer(
  offerId: string,
  input: BillingOfferUpsertInput,
): Promise<BillingOfferRow> {
  const now = new Date();
  const [existing] = await withOwnerDb(async (db) =>
    db
      .select({
        status: billingOffers.status,
        slug: billingOffers.slug,
      })
      .from(billingOffers)
      .where(eq(billingOffers.id, offerId))
      .limit(1),
  );
  if (!existing) throw new GtmServiceError("OFFER_NOT_FOUND");
  if (existing.status === "live") {
    throwIfGtmClaimBlocked(input, existing.slug);
  }
  try {
    const [row] = await withOwnerDb(async (db) =>
      db
        .update(billingOffers)
        .set({
          slug: input.slug,
          name: input.name,
          planId: input.planId,
          interval: input.interval,
          stripePriceIdMonthly: input.stripePriceIdMonthly ?? null,
          stripePriceIdYearly: input.stripePriceIdYearly ?? null,
          displayPriceEn: input.displayPriceEn ?? null,
          displayPriceDe: input.displayPriceDe ?? null,
          benefitLineEn: input.benefitLineEn ?? null,
          benefitLineDe: input.benefitLineDe ?? null,
          ctaLabelEn: input.ctaLabelEn ?? null,
          ctaLabelDe: input.ctaLabelDe ?? null,
          badge: input.badge ?? null,
          trialDaysOverride: input.trialDaysOverride ?? null,
          visibility: input.visibility,
          sortOrder: input.sortOrder,
          updatedAt: now,
        })
        .where(eq(billingOffers.id, offerId))
        .returning(),
    );
    if (!row) throw new GtmServiceError("OFFER_NOT_FOUND");
    invalidateGtmCatalogCache();
    return mapOfferRow(row);
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "23505"
    ) {
      throw new GtmServiceError("OFFER_SLUG_EXISTS");
    }
    throw err;
  }
}

export async function setOfferStatus(
  offerId: string,
  status: GtmOfferStatus,
  actorUserId: string,
): Promise<BillingOfferRow> {
  const now = new Date();
  const [existing] = await withOwnerDb(async (db) =>
    db
      .select()
      .from(billingOffers)
      .where(eq(billingOffers.id, offerId))
      .limit(1),
  );
  if (!existing) throw new GtmServiceError("OFFER_NOT_FOUND");

  if (status === "live") {
    await resolveStripeAccountMode();
    const monthly = existing.stripePriceIdMonthly?.trim();
    const yearly = existing.stripePriceIdYearly?.trim();
    if (!monthly && !yearly) {
      // Allow live without Stripe price when subscriptions are disabled (display-only).
      if (isSubscriptionBillingEnabled() && getStripeSecretKey()) {
        throw new GtmServiceError("OFFER_PRICE_REQUIRED");
      }
    }
    if (!existing.displayPriceEn?.trim() && !existing.displayPriceDe?.trim()) {
      throw new GtmServiceError("OFFER_DISPLAY_REQUIRED");
    }
    throwIfGtmClaimBlocked(offerCopyFields(existing), existing.slug);
  }

  const [row] = await withOwnerDb(async (db) =>
    db
      .update(billingOffers)
      .set({
        status,
        updatedAt: now,
        publishedAt:
          status === "live"
            ? (existing.publishedAt ?? now)
            : existing.publishedAt,
        publishedBy:
          status === "live"
            ? (existing.publishedBy ?? actorUserId)
            : existing.publishedBy,
      })
      .where(eq(billingOffers.id, offerId))
      .returning(),
  );
  if (!row) throw new GtmServiceError("OFFER_NOT_FOUND");
  invalidateGtmCatalogCache();
  return mapOfferRow(row);
}

export async function createCampaign(
  input: BillingCampaignUpsertInput,
): Promise<BillingCampaignRow> {
  const now = new Date();
  try {
    const [row] = await withOwnerDb(async (db) =>
      db
        .insert(billingCampaigns)
        .values({
          slug: input.slug,
          name: input.name,
          hypothesis: input.hypothesis ?? null,
          startsAt: input.startsAt ? new Date(input.startsAt) : null,
          endsAt: input.endsAt ? new Date(input.endsAt) : null,
          offerIds: input.offerIds,
          surfaces: input.surfaces as GtmCampaignSurface[],
          audience: input.audience,
          utmCampaign: input.utmCampaign ?? null,
          promoCode: input.promoCode ?? null,
          stripeCouponId: input.stripeCouponId ?? null,
          successMetric: input.successMetric ?? null,
          status: "draft",
          createdAt: now,
          updatedAt: now,
        })
        .returning(),
    );
    if (!row) throw new GtmServiceError("CAMPAIGN_CREATE_FAILED");
    invalidateGtmCatalogCache();
    return mapCampaignRow(row);
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "23505"
    ) {
      throw new GtmServiceError("CAMPAIGN_SLUG_EXISTS");
    }
    throw err;
  }
}

export async function updateCampaign(
  campaignId: string,
  input: BillingCampaignUpsertInput,
): Promise<BillingCampaignRow> {
  const now = new Date();
  if (input.startsAt && input.endsAt) {
    if (new Date(input.endsAt).getTime() < new Date(input.startsAt).getTime()) {
      throw new GtmServiceError("CAMPAIGN_WINDOW_INVALID");
    }
  }

  try {
    const [row] = await withOwnerDb(async (db) =>
      db
        .update(billingCampaigns)
        .set({
          slug: input.slug,
          name: input.name,
          hypothesis: input.hypothesis ?? null,
          startsAt: input.startsAt ? new Date(input.startsAt) : null,
          endsAt: input.endsAt ? new Date(input.endsAt) : null,
          offerIds: input.offerIds,
          surfaces: input.surfaces as GtmCampaignSurface[],
          audience: input.audience,
          utmCampaign: input.utmCampaign ?? null,
          promoCode: input.promoCode ?? null,
          stripeCouponId: input.stripeCouponId ?? null,
          successMetric: input.successMetric ?? null,
          updatedAt: now,
        })
        .where(eq(billingCampaigns.id, campaignId))
        .returning(),
    );
    if (!row) throw new GtmServiceError("CAMPAIGN_NOT_FOUND");
    invalidateGtmCatalogCache();
    return mapCampaignRow(row);
  } catch (err) {
    if (err instanceof GtmServiceError) throw err;
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "23505"
    ) {
      throw new GtmServiceError("CAMPAIGN_SLUG_EXISTS");
    }
    throw err;
  }
}

export async function setCampaignStatus(
  campaignId: string,
  status: GtmCampaignStatus,
  actorUserId: string,
): Promise<BillingCampaignRow> {
  const now = new Date();
  const [existing] = await withOwnerDb(async (db) =>
    db
      .select()
      .from(billingCampaigns)
      .where(eq(billingCampaigns.id, campaignId))
      .limit(1),
  );
  if (!existing) throw new GtmServiceError("CAMPAIGN_NOT_FOUND");

  if (status === "live" || status === "scheduled") {
    const surfaces = parseCampaignSurfaces(existing.surfaces);
    if (surfaces.length === 0) {
      throw new GtmServiceError("CAMPAIGN_SURFACES_REQUIRED");
    }
    // Campaign rows have no display/benefit/CTA columns. The public strings
    // live on the linked offers.
    await assertLinkedOffersPublishable(parseStringIdArray(existing.offerIds));
  }

  const [row] = await withOwnerDb(async (db) =>
    db
      .update(billingCampaigns)
      .set({
        status,
        updatedAt: now,
        publishedAt:
          status === "live" || status === "scheduled"
            ? (existing.publishedAt ?? now)
            : existing.publishedAt,
        publishedBy:
          status === "live" || status === "scheduled"
            ? (existing.publishedBy ?? actorUserId)
            : existing.publishedBy,
      })
      .where(eq(billingCampaigns.id, campaignId))
      .returning(),
  );
  if (!row) throw new GtmServiceError("CAMPAIGN_NOT_FOUND");
  invalidateGtmCatalogCache();
  return mapCampaignRow(row);
}

export function gtmErrorHttpStatus(code: string): number {
  const key = code.split("|")[0] ?? code;
  switch (key) {
    case "OFFER_NOT_FOUND":
    case "CAMPAIGN_NOT_FOUND":
      return 404;
    case "OFFER_SLUG_EXISTS":
    case "CAMPAIGN_SLUG_EXISTS":
    case "OFFER_PRICE_REQUIRED":
    case "OFFER_DISPLAY_REQUIRED":
    case "CAMPAIGN_SURFACES_REQUIRED":
    case "CAMPAIGN_WINDOW_INVALID":
    case "GTM_CLAIM_BLOCKED":
      return 400;
    default:
      return 500;
  }
}

export function gtmErrorMessage(code: string): string {
  const blocked = gtmClaimBlockedPublicMessage(code);
  if (blocked) return blocked;
  switch (code) {
    case "OFFER_NOT_FOUND":
      return "Offer not found";
    case "CAMPAIGN_NOT_FOUND":
      return "Campaign not found";
    case "OFFER_SLUG_EXISTS":
      return "An offer with this slug already exists";
    case "CAMPAIGN_SLUG_EXISTS":
      return "A campaign with this slug already exists";
    case "OFFER_PRICE_REQUIRED":
      return "Attach at least one Stripe price ID before going live while subscriptions are enabled";
    case "OFFER_DISPLAY_REQUIRED":
      return "Add an EN or DE display price before going live";
    case "CAMPAIGN_SURFACES_REQUIRED":
      return "Select at least one surface before scheduling or publishing";
    case "CAMPAIGN_WINDOW_INVALID":
      return "End date must be on or after start date";
    default:
      return "Could not complete go-to-market action";
  }
}

/** Resolve display labels for public marketing — live GTM offers, then catalog seed. */
export async function resolveSaasPublicPriceLabels(
  locale: "en" | "de",
): Promise<{
  pro: string | null;
  family: string | null;
}> {
  const { getCachedPublicPriceLabels, setCachedPublicPriceLabels } =
    await import("@/lib/billing/gtm-catalog-cache");
  const cached = getCachedPublicPriceLabels(locale);
  if (cached) return cached;

  try {
    const live = await listLivePublicOffers();
    // resolvePublicPriceLabel skips unusable live (e.g. "· E2E") → catalog seed
    const labels = {
      pro: resolvePublicPriceLabel({
        planId: "saas_pro",
        locale,
        liveOffers: live,
      }),
      family: resolvePublicPriceLabel({
        planId: "saas_family",
        locale,
        liveOffers: live,
      }),
    };
    setCachedPublicPriceLabels(locale, labels);
    return labels;
  } catch {
    return {
      pro: defaultCatalogDisplayPrice("saas_pro", locale),
      family: defaultCatalogDisplayPrice("saas_family", locale),
    };
  }
}

export type { GtmPaidPlanId };
