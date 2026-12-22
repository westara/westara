import { z } from "zod";

import {
  GTM_CAMPAIGN_AUDIENCES,
  GTM_CAMPAIGN_STATUSES,
  GTM_CAMPAIGN_SURFACES,
  GTM_OFFER_BADGES,
  GTM_OFFER_INTERVALS,
  GTM_OFFER_STATUSES,
  GTM_OFFER_VISIBILITIES,
  GTM_PAID_PLAN_IDS,
  GTM_SUCCESS_METRICS,
} from "@/lib/billing/gtm-shared";

const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/, "slug must be snake_case");

/** Empty / null → null; otherwise require a Stripe price_… id. */
const optionalPriceId = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine(
    (value) => value == null || /^price_[A-Za-z0-9]+$/.test(value),
    "must be a Stripe price_… id",
  );

const optionalText = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed.slice(0, 280);
  });

const optionalDatetime = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine(
    (value) => value == null || !Number.isNaN(Date.parse(value)),
    "must be an ISO datetime",
  );

export const billingOfferUpsertSchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(2).max(120),
  planId: z.enum(GTM_PAID_PLAN_IDS),
  interval: z.enum(GTM_OFFER_INTERVALS),
  stripePriceIdMonthly: optionalPriceId,
  stripePriceIdYearly: optionalPriceId,
  displayPriceEn: optionalText,
  displayPriceDe: optionalText,
  benefitLineEn: optionalText,
  benefitLineDe: optionalText,
  ctaLabelEn: optionalText,
  ctaLabelDe: optionalText,
  badge: z
    .union([z.enum(GTM_OFFER_BADGES), z.null(), z.literal("")])
    .optional()
    .transform((value) => (value === "" || value == null ? null : value)),
  trialDaysOverride: z
    .union([z.number().int().min(0).max(90), z.null(), z.undefined()])
    .optional()
    .transform((value) => (value == null ? null : value)),
  visibility: z.enum(GTM_OFFER_VISIBILITIES).default("public"),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});

export const billingOfferStatusSchema = z.object({
  status: z.enum(GTM_OFFER_STATUSES),
});

export const billingCampaignUpsertSchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(2).max(120),
  hypothesis: optionalText,
  startsAt: optionalDatetime,
  endsAt: optionalDatetime,
  offerIds: z.array(z.string().uuid()).max(20).default([]),
  surfaces: z.array(z.enum(GTM_CAMPAIGN_SURFACES)).min(1).max(12),
  audience: z.enum(GTM_CAMPAIGN_AUDIENCES).default("all"),
  utmCampaign: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => {
      if (value == null) return null;
      const trimmed = value.trim();
      return trimmed.length === 0 ? null : trimmed.slice(0, 80);
    })
    .refine(
      (value) => value == null || /^[a-zA-Z0-9_-]+$/.test(value),
      "utm must be alphanumeric",
    ),
  promoCode: optionalText,
  stripeCouponId: optionalText,
  successMetric: z
    .union([z.enum(GTM_SUCCESS_METRICS), z.null(), z.literal("")])
    .optional()
    .transform((value) => (value === "" || value == null ? null : value)),
});

export const billingCampaignStatusSchema = z.object({
  status: z.enum(GTM_CAMPAIGN_STATUSES),
});

export type BillingOfferUpsertInput = z.infer<typeof billingOfferUpsertSchema>;
export type BillingCampaignUpsertInput = z.infer<
  typeof billingCampaignUpsertSchema
>;
