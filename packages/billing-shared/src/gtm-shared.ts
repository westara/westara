/** Client-safe SaaS go-to-market catalog: offers, campaigns, catalog helpers. */

import type { PlanId } from "@captain/entitlements-shared/catalog-shared";
import { planMarketingHighlightLines } from "./plan-highlights-shared";

export type {
  GtmPublishClaimHit,
  GtmPublishCopyField,
  GtmPublishCopyFields,
} from "./gtm-claim-lint-shared";
export { findGtmPublishClaimViolation } from "./gtm-claim-lint-shared";

export const GTM_PAID_PLAN_IDS = ["saas_pro", "saas_family"] as const;
export type GtmPaidPlanId = (typeof GTM_PAID_PLAN_IDS)[number];

export const GTM_OFFER_INTERVALS = ["month", "year", "both"] as const;
export type GtmOfferInterval = (typeof GTM_OFFER_INTERVALS)[number];

export const GTM_OFFER_STATUSES = ["draft", "live", "archived"] as const;
export type GtmOfferStatus = (typeof GTM_OFFER_STATUSES)[number];

export const GTM_OFFER_VISIBILITIES = [
  "public",
  "logged_in",
  "ops_only",
] as const;
export type GtmOfferVisibility = (typeof GTM_OFFER_VISIBILITIES)[number];

export const GTM_OFFER_BADGES = [
  "recommended",
  "early_access",
  "save",
] as const;
export type GtmOfferBadge = (typeof GTM_OFFER_BADGES)[number];

export const GTM_CAMPAIGN_STATUSES = [
  "draft",
  "scheduled",
  "live",
  "ended",
  "archived",
] as const;
export type GtmCampaignStatus = (typeof GTM_CAMPAIGN_STATUSES)[number];

export const GTM_CAMPAIGN_AUDIENCES = [
  "all",
  "free",
  "trial",
  "solo_only",
  "household_without_partner",
] as const;
export type GtmCampaignAudience = (typeof GTM_CAMPAIGN_AUDIENCES)[number];

export const GTM_CAMPAIGN_SURFACES = [
  "plans",
  "landing_teaser",
  "usage_tab",
  "partner_nudge",
  "plan_upgrade_rescue",
  "bridge_household_teaser",
] as const;
export type GtmCampaignSurface = (typeof GTM_CAMPAIGN_SURFACES)[number];

export const GTM_SUCCESS_METRICS = [
  "trial_to_paid",
  "family_upgrade",
  "checkout_started",
  "annual_mix",
] as const;
export type GtmSuccessMetric = (typeof GTM_SUCCESS_METRICS)[number];

export type BillingOfferRow = {
  id: string;
  slug: string;
  name: string;
  planId: GtmPaidPlanId;
  interval: GtmOfferInterval;
  stripePriceIdMonthly: string | null;
  stripePriceIdYearly: string | null;
  displayPriceEn: string | null;
  displayPriceDe: string | null;
  benefitLineEn: string | null;
  benefitLineDe: string | null;
  ctaLabelEn: string | null;
  ctaLabelDe: string | null;
  badge: GtmOfferBadge | null;
  trialDaysOverride: number | null;
  visibility: GtmOfferVisibility;
  status: GtmOfferStatus;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  publishedBy: string | null;
};

export type BillingCampaignRow = {
  id: string;
  slug: string;
  name: string;
  hypothesis: string | null;
  startsAt: string | null;
  endsAt: string | null;
  offerIds: string[];
  surfaces: GtmCampaignSurface[];
  audience: GtmCampaignAudience;
  utmCampaign: string | null;
  promoCode: string | null;
  stripeCouponId: string | null;
  successMetric: GtmSuccessMetric | null;
  status: GtmCampaignStatus;
  /** Status after applying the campaign window clock. */
  effectiveStatus: GtmCampaignStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  publishedBy: string | null;
};

export type GtmCatalogPlanCard = {
  planId: PlanId;
  label: string;
  role: string;
  members: number | "unlimited";
  symbols: number | "unlimited";
  highlights: string[];
  recommended: boolean;
  checkoutPriceIds: {
    monthly: string | null;
    yearly: string | null;
  };
  liveOffer: BillingOfferRow | null;
  envDisplayLabel: string | null;
  /**
   * EUR list amounts from the marketing /plans canon (minor units).
   * yearlyAmountMinor is null when this plan has no yearly Stripe price id.
   */
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
};

/** Operator view of which campaigns currently resolve per product surface. */
export type GtmSurfaceHealthRow = {
  surface: GtmCampaignSurface;
  label: string;
  live: boolean;
  campaignCount: number;
  primaryCampaignSlug: string | null;
  primaryCampaignName: string | null;
  offerSlug: string | null;
  planId: GtmPaidPlanId | null;
  promoCode: string | null;
  stripeCouponId: string | null;
  utmCampaign: string | null;
};

export type GtmWorkspaceSnapshot = {
  generatedAt: string;
  catalog: GtmCatalogPlanCard[];
  offers: BillingOfferRow[];
  campaigns: BillingCampaignRow[];
  /** Global “what is live where” — audience = all. */
  surfaceHealth: GtmSurfaceHealthRow[];
  env: {
    subscriptionsEnabled: boolean;
    stripeConfigured: boolean;
    trialDays: number;
    proPriceId: string | null;
    familyPriceId: string | null;
    proDisplay: string | null;
    familyDisplay: string | null;
  };
  capabilities: {
    canManage: boolean;
    canPublish: boolean;
    canComped: boolean;
  };
};

export function isGtmPaidPlanId(value: string): value is GtmPaidPlanId {
  return (GTM_PAID_PLAN_IDS as readonly string[]).includes(value);
}

export function isGtmOfferInterval(value: string): value is GtmOfferInterval {
  return (GTM_OFFER_INTERVALS as readonly string[]).includes(value);
}

export function isGtmOfferStatus(value: string): value is GtmOfferStatus {
  return (GTM_OFFER_STATUSES as readonly string[]).includes(value);
}

export function isGtmOfferVisibility(
  value: string,
): value is GtmOfferVisibility {
  return (GTM_OFFER_VISIBILITIES as readonly string[]).includes(value);
}

export function isGtmOfferBadge(value: string): value is GtmOfferBadge {
  return (GTM_OFFER_BADGES as readonly string[]).includes(value);
}

export function isGtmCampaignStatus(value: string): value is GtmCampaignStatus {
  return (GTM_CAMPAIGN_STATUSES as readonly string[]).includes(value);
}

export function isGtmCampaignAudience(
  value: string,
): value is GtmCampaignAudience {
  return (GTM_CAMPAIGN_AUDIENCES as readonly string[]).includes(value);
}

export function isGtmCampaignSurface(
  value: string,
): value is GtmCampaignSurface {
  return (GTM_CAMPAIGN_SURFACES as readonly string[]).includes(value);
}

export function isGtmSuccessMetric(value: string): value is GtmSuccessMetric {
  return (GTM_SUCCESS_METRICS as readonly string[]).includes(value);
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

export function parseStringIdArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed) out.push(trimmed);
  }
  return out;
}

export function parseCampaignSurfaces(value: unknown): GtmCampaignSurface[] {
  return parseStringIdArray(value).filter(isGtmCampaignSurface);
}

/**
 * Apply campaign window clock to stored status.
 * - live outside window → ended (after) or scheduled (before)
 * - scheduled inside window → live
 * - draft / archived / ended unchanged except scheduled→live when in window
 */
export function resolveCampaignEffectiveStatus(
  status: GtmCampaignStatus,
  startsAt: Date | string | null | undefined,
  endsAt: Date | string | null | undefined,
  now: Date = new Date(),
): GtmCampaignStatus {
  if (status === "draft" || status === "archived" || status === "ended") {
    return status;
  }

  const start = startsAt ? new Date(startsAt) : null;
  const end = endsAt ? new Date(endsAt) : null;
  const startMs =
    start && !Number.isNaN(start.getTime()) ? start.getTime() : null;
  const endMs = end && !Number.isNaN(end.getTime()) ? end.getTime() : null;
  const nowMs = now.getTime();

  if (status === "scheduled" || status === "live") {
    if (endMs != null && nowMs > endMs) return "ended";
    if (startMs != null && nowMs < startMs) return "scheduled";
    return "live";
  }

  return status;
}

export function isCampaignActiveForSurface(
  campaign: Pick<BillingCampaignRow, "effectiveStatus" | "surfaces" | "status">,
  surface: GtmCampaignSurface,
): boolean {
  if (campaign.effectiveStatus !== "live") return false;
  return campaign.surfaces.includes(surface);
}

export function pickCheckoutPriceId(
  offer: Pick<
    BillingOfferRow,
    "interval" | "stripePriceIdMonthly" | "stripePriceIdYearly"
  >,
  prefer: "month" | "year" = "month",
): string | null {
  if (prefer === "year") {
    // A yearly choice must not charge the monthly price when the yearly id is empty.
    return offer.stripePriceIdYearly?.trim() || null;
  }
  return (
    offer.stripePriceIdMonthly?.trim() ||
    offer.stripePriceIdYearly?.trim() ||
    null
  );
}

export function offerHasCheckoutPrice(
  offer: Pick<
    BillingOfferRow,
    "interval" | "stripePriceIdMonthly" | "stripePriceIdYearly"
  >,
): boolean {
  return Boolean(pickCheckoutPriceId(offer, "month"));
}

export function offerStatusLabel(status: GtmOfferStatus): string {
  switch (status) {
    case "draft":
      return "Draft";
    case "live":
      return "Live";
    case "archived":
      return "Archived";
  }
}

export function campaignStatusLabel(status: GtmCampaignStatus): string {
  switch (status) {
    case "draft":
      return "Draft";
    case "scheduled":
      return "Scheduled";
    case "live":
      return "Live";
    case "ended":
      return "Ended";
    case "archived":
      return "Archived";
  }
}

export function offerBadgeLabel(badge: GtmOfferBadge | null): string | null {
  if (!badge) return null;
  switch (badge) {
    case "recommended":
      return "Recommended";
    case "early_access":
      return "Early access";
    case "save":
      return "Save";
  }
}

export function campaignSurfaceLabel(surface: GtmCampaignSurface): string {
  switch (surface) {
    case "plans":
      return "/plans";
    case "landing_teaser":
      return "Landing teaser";
    case "usage_tab":
      return "Usage & billing";
    case "partner_nudge":
      return "Partner nudge";
    case "plan_upgrade_rescue":
      return "Upgrade rescue";
    case "bridge_household_teaser":
      return "Household teaser";
  }
}

export function campaignAudienceLabel(audience: GtmCampaignAudience): string {
  switch (audience) {
    case "all":
      return "Everyone";
    case "free":
      return "Free plan";
    case "trial":
      return "In trial";
    case "solo_only":
      return "Solo only";
    case "household_without_partner":
      return "Solo household (no partner)";
  }
}

export function planRoleLabel(planId: PlanId): string {
  switch (planId) {
    case "saas_free":
      return "Explorer";
    case "saas_pro":
      return "Power solo";
    case "saas_family":
      return "Household hero";
    case "sovereign_full":
      return "Self-hosted full";
    case "sovereign_supporter":
      return "Self-hosted supporter";
  }
}

/** Same customer-facing bullets as billing cards, help, and public pricing. */
export function buildCatalogHighlights(planId: PlanId): string[] {
  return planMarketingHighlightLines(planId);
}

export function buildCampaignDeepLink(input: {
  baseUrl: string;
  surface: GtmCampaignSurface;
  planId?: GtmPaidPlanId;
  utmCampaign?: string | null;
  offerSlug?: string | null;
  promoCode?: string | null;
}): string {
  const base = input.baseUrl.replace(/\/$/, "");
  const params = new URLSearchParams();
  if (input.offerSlug) params.set("offer", input.offerSlug);
  if (input.utmCampaign) params.set("utm_campaign", input.utmCampaign);
  if (input.promoCode) params.set("promo", input.promoCode);
  if (input.planId === "saas_pro") params.set("plan", "solo");
  if (input.planId === "saas_family") params.set("plan", "family");

  let path = "/plans";
  switch (input.surface) {
    case "plans":
      path = "/plans";
      break;
    case "landing_teaser":
      path = "/welcome";
      break;
    case "usage_tab":
      path = "/settings/billing";
      if (input.planId === "saas_pro") params.set("plan", "solo");
      if (input.planId === "saas_family") params.set("plan", "family");
      params.set("source", "ops_campaign");
      break;
    case "partner_nudge":
      path = "/settings/billing";
      params.set("plan", "family");
      params.set("source", "partner_nudge");
      break;
    case "plan_upgrade_rescue":
      path = "/settings/billing";
      params.set("source", "plan_upgrade_rescue");
      break;
    case "bridge_household_teaser":
      path = "/settings/billing";
      params.set("source", "bridge_household_teaser");
      break;
  }

  const qs = params.toString();
  return qs ? `${base}${path}?${qs}` : `${base}${path}`;
}

/**
 * Legacy combined tab set (billing + marketing workspace before route split).
 * Prefer OPS_BILLING_PAGE_TABS / OPS_MARKETING_PAGE_TABS for new UI.
 */
export const GTM_BILLING_TABS = [
  "overview",
  "live",
  "catalog",
  "offers",
  "campaigns",
  "activation",
  "exceptions",
] as const;
export type GtmBillingTab = (typeof GTM_BILLING_TABS)[number];

export function parseGtmBillingTab(
  value: string | null | undefined,
): GtmBillingTab {
  if (value && (GTM_BILLING_TABS as readonly string[]).includes(value)) {
    return value as GtmBillingTab;
  }
  return "live";
}

/**
 * Grants page (`/ops/billing`) — household exceptions only.
 * No in-page tabs; `exceptions` kept for legacy `?tab=` deep links.
 */
export const OPS_BILLING_PAGE_TABS = ["exceptions"] as const;
export type OpsBillingPageTab = (typeof OPS_BILLING_PAGE_TABS)[number];

export function parseOpsBillingPageTab(
  _value?: string | null,
): OpsBillingPageTab {
  return "exceptions";
}

/**
 * Marketing GTM workspace tabs (`/ops/marketing`).
 * Catalog is folded into Offers (legacy `?tab=catalog` → offers).
 */
export const OPS_MARKETING_PAGE_TABS = [
  "live",
  "offers",
  "campaigns",
  "activation",
  "notes",
] as const;
export type OpsMarketingPageTab = (typeof OPS_MARKETING_PAGE_TABS)[number];

/** Legacy query values that should land on marketing (not grants). */
const OPS_MARKETING_LEGACY_TABS = ["catalog", "overview"] as const;

export function parseOpsMarketingPageTab(
  value: string | null | undefined,
): OpsMarketingPageTab {
  if (value === "catalog") return "offers";
  if (value === "overview") return "live";
  if (value && (OPS_MARKETING_PAGE_TABS as readonly string[]).includes(value)) {
    return value as OpsMarketingPageTab;
  }
  return "live";
}

/** True when `?tab=` should be handled on `/ops/marketing` (incl. legacy aliases). */
export function isOpsMarketingTab(value: string | null | undefined): boolean {
  if (value == null) return false;
  if ((OPS_MARKETING_PAGE_TABS as readonly string[]).includes(value)) {
    return true;
  }
  return (OPS_MARKETING_LEGACY_TABS as readonly string[]).includes(value);
}

/** Canonical marketing `?tab=` for a raw (possibly legacy) value. */
export function resolveOpsMarketingTabQuery(
  value: string | null | undefined,
): string | null {
  const tab = parseOpsMarketingPageTab(value);
  return tab === "live" ? null : tab;
}

export const DEFAULT_OFFER_SEED: ReadonlyArray<{
  slug: string;
  name: string;
  planId: GtmPaidPlanId;
  interval: GtmOfferInterval;
  displayPriceEn: string;
  displayPriceDe: string;
  benefitLineEn: string;
  benefitLineDe: string;
  ctaLabelEn: string;
  ctaLabelDe: string;
  badge: GtmOfferBadge | null;
  sortOrder: number;
}> = [
  {
    slug: "solo_default",
    name: "Solo — default ladder",
    planId: "saas_pro",
    interval: "both",
    displayPriceEn: "€12.99/mo · €99/yr",
    displayPriceDe: "12,99 €/Mo. · 99 €/Jahr",
    benefitLineEn: "AI, file import (CSV/CAMT), 150 investments, full reports",
    benefitLineDe: "KI, Datei-Import (CSV/CAMT), 150 Anlagen, volle Berichte",
    ctaLabelEn: "Start Solo trial",
    ctaLabelDe: "Solo-Test starten",
    badge: null,
    sortOrder: 10,
  },
  {
    slug: "family_default",
    name: "Family — default ladder",
    planId: "saas_family",
    interval: "both",
    displayPriceEn: "€17.99/mo · €139/yr",
    displayPriceDe: "17,99 €/Mo. · 139 €/Jahr",
    benefitLineEn: "Up to 6 own logins, unlimited investments, Family filter",
    benefitLineDe:
      "Bis zu 6 eigene Logins, unbegrenzte Anlagen, Familien-Filter",
    ctaLabelEn: "Choose Family",
    ctaLabelDe: "Familie wählen",
    badge: "recommended",
    sortOrder: 20,
  },
];

/** Default ladder display from seed (no env). Live GTM offers override. */
export function defaultCatalogDisplayPrice(
  planId: GtmPaidPlanId,
  locale: "en" | "de" = "en",
): string | null {
  const seed = DEFAULT_OFFER_SEED.find((o) => o.planId === planId);
  if (!seed) return null;
  const label = locale === "de" ? seed.displayPriceDe : seed.displayPriceEn;
  return label?.trim() || null;
}

/**
 * Whether a GTM/runtime price string is safe to show on marketing/billing cards.
 * Rejects E2E/fixture pollution (e.g. "€17,99/Mo. · E2E") and empty junk.
 */
export function isUsablePublicDisplayPrice(
  label: string | null | undefined,
): boolean {
  const t = label?.trim() ?? "";
  if (t.length < 2) return false;
  // Playwright / fixture offers often leave "· E2E" as the yearly stub
  if (/\bE2E\b/i.test(t)) return false;
  // Must include a digit (amount)
  if (!/\d/.test(t)) return false;
  // Currency or interval signal (€ / mo / Jahr, etc.)
  if (
    !/[€$£]|\beur\b|\/(mo|mon|yr|jahr)/i.test(t) &&
    !/\d[\d.,]*\s*€/.test(t)
  ) {
    return false;
  }
  // Incomplete "€17,99/Mo. ·" with nothing usable after the mid-dot
  if (/[·•]\s*$/.test(t)) return false;
  return true;
}

/**
 * Prefer `live` when usable; otherwise marketing/i18n fallback.
 * Client + server — keeps plan cards free of fixture price strings.
 */
export function pickPublicDisplayPrice(
  live: string | null | undefined,
  fallback: string,
): string {
  if (isUsablePublicDisplayPrice(live) && live != null) return live.trim();
  // Never paint E2E/fixture strings just because they were baked into a fallback.
  if (isUsablePublicDisplayPrice(fallback)) return fallback.trim();
  return "";
}

/** Prefer live public offer for plan; fall back to catalog seed display. */
export function resolvePublicPriceLabel(input: {
  planId: GtmPaidPlanId;
  locale: "en" | "de";
  liveOffers: readonly BillingOfferRow[];
}): string | null {
  const live = input.liveOffers
    .filter(
      (o) =>
        o.status === "live" &&
        o.visibility === "public" &&
        o.planId === input.planId,
    )
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  for (const offer of live) {
    const label =
      input.locale === "de"
        ? (offer.displayPriceDe ?? offer.displayPriceEn)
        : (offer.displayPriceEn ?? offer.displayPriceDe);
    if (isUsablePublicDisplayPrice(label) && label != null) return label.trim();
  }

  return defaultCatalogDisplayPrice(input.planId, input.locale);
}
