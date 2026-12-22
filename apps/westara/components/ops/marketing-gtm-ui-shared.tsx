"use client";

import type { ReactNode } from "react";
import { copyOpsText } from "@/components/ops/staff-mfa-copy";
import { StatusPill } from "@/components/ops/status-pill";
import { Label } from "@/components/ui/label";
import {
  type BillingCampaignRow,
  type BillingOfferRow,
  type GtmCampaignAudience,
  type GtmCampaignSurface,
  type GtmOfferBadge,
  type GtmOfferInterval,
  type GtmPaidPlanId,
  normalizeSlug,
  offerBadgeLabel,
} from "@/lib/billing/gtm-shared";
import { PLAN_CATALOG } from "@/lib/entitlements/plans-shared";
import { opsGtmPillKey } from "@/lib/ops/ops-status-tone";
import { cn } from "@/lib/utils";

export const OPS_GTM_QUERY_KEY = ["ops-billing-gtm"] as const;

export function planLabel(planId: string): string {
  return PLAN_CATALOG[planId as keyof typeof PLAN_CATALOG]?.label ?? planId;
}

export function GtmStatusPill({
  status,
  label,
}: {
  status: string;
  label: string;
}) {
  return <StatusPill status={opsGtmPillKey(status)} label={label} />;
}

export function maskPrice(id: string | null | undefined): string {
  if (!id?.trim()) return "—";
  const t = id.trim();
  if (t.length <= 14) return t;
  return `${t.slice(0, 10)}…${t.slice(-4)}`;
}

export async function copyText(
  text: string,
  success = "Copied",
): Promise<void> {
  return copyOpsText(text, success);
}

export function HealthDot({
  status,
  label,
}: {
  status: "enabled" | "disabled" | "unknown";
  label: string;
}) {
  return <StatusPill status={status} label={label} />;
}

export type OfferFormState = {
  slug: string;
  name: string;
  planId: GtmPaidPlanId;
  interval: GtmOfferInterval;
  stripePriceIdMonthly: string;
  stripePriceIdYearly: string;
  displayPriceEn: string;
  displayPriceDe: string;
  benefitLineEn: string;
  benefitLineDe: string;
  ctaLabelEn: string;
  ctaLabelDe: string;
  badge: GtmOfferBadge | "";
  trialDaysOverride: string;
  visibility: "public" | "logged_in" | "ops_only";
  sortOrder: string;
};

export function emptyOfferForm(): OfferFormState {
  return {
    slug: "",
    name: "",
    planId: "saas_family",
    interval: "both",
    stripePriceIdMonthly: "",
    stripePriceIdYearly: "",
    displayPriceEn: "",
    displayPriceDe: "",
    benefitLineEn: "",
    benefitLineDe: "",
    ctaLabelEn: "",
    ctaLabelDe: "",
    badge: "",
    trialDaysOverride: "",
    visibility: "public",
    sortOrder: "0",
  };
}

export function offerToForm(offer: BillingOfferRow): OfferFormState {
  return {
    slug: offer.slug,
    name: offer.name,
    planId: offer.planId,
    interval: offer.interval,
    stripePriceIdMonthly: offer.stripePriceIdMonthly ?? "",
    stripePriceIdYearly: offer.stripePriceIdYearly ?? "",
    displayPriceEn: offer.displayPriceEn ?? "",
    displayPriceDe: offer.displayPriceDe ?? "",
    benefitLineEn: offer.benefitLineEn ?? "",
    benefitLineDe: offer.benefitLineDe ?? "",
    ctaLabelEn: offer.ctaLabelEn ?? "",
    ctaLabelDe: offer.ctaLabelDe ?? "",
    badge: offer.badge ?? "",
    trialDaysOverride:
      offer.trialDaysOverride == null ? "" : String(offer.trialDaysOverride),
    visibility: offer.visibility,
    sortOrder: String(offer.sortOrder),
  };
}

export function formToOfferPayload(form: OfferFormState) {
  const trialRaw = form.trialDaysOverride.trim();
  const trialParsed = trialRaw === "" ? null : Number.parseInt(trialRaw, 10);
  // Invalid / non-finite must not serialize as JSON null by accident (NaN → null).
  const trialDaysOverride =
    trialParsed != null && Number.isFinite(trialParsed) && trialParsed >= 0
      ? trialParsed
      : null;
  const sortParsed = Number.parseInt(form.sortOrder || "0", 10);
  return {
    slug: normalizeSlug(form.slug || form.name),
    name: form.name.trim(),
    planId: form.planId,
    interval: form.interval,
    stripePriceIdMonthly: form.stripePriceIdMonthly.trim() || null,
    stripePriceIdYearly: form.stripePriceIdYearly.trim() || null,
    displayPriceEn: form.displayPriceEn.trim() || null,
    displayPriceDe: form.displayPriceDe.trim() || null,
    benefitLineEn: form.benefitLineEn.trim() || null,
    benefitLineDe: form.benefitLineDe.trim() || null,
    ctaLabelEn: form.ctaLabelEn.trim() || null,
    ctaLabelDe: form.ctaLabelDe.trim() || null,
    badge: form.badge || null,
    trialDaysOverride,
    visibility: form.visibility,
    sortOrder: Number.isFinite(sortParsed) ? Math.max(0, sortParsed) : 0,
  };
}

export type CampaignFormState = {
  slug: string;
  name: string;
  hypothesis: string;
  startsAt: string;
  endsAt: string;
  offerIds: string[];
  surfaces: GtmCampaignSurface[];
  audience: GtmCampaignAudience;
  utmCampaign: string;
  promoCode: string;
  stripeCouponId: string;
  successMetric: string;
};

export function emptyCampaignForm(): CampaignFormState {
  return {
    slug: "",
    name: "",
    hypothesis: "",
    startsAt: "",
    endsAt: "",
    offerIds: [],
    surfaces: ["plans"],
    audience: "all",
    utmCampaign: "",
    promoCode: "",
    stripeCouponId: "",
    successMetric: "trial_to_paid",
  };
}

export function campaignToForm(c: BillingCampaignRow): CampaignFormState {
  return {
    slug: c.slug,
    name: c.name,
    hypothesis: c.hypothesis ?? "",
    startsAt: c.startsAt ? c.startsAt.slice(0, 16) : "",
    endsAt: c.endsAt ? c.endsAt.slice(0, 16) : "",
    offerIds: c.offerIds,
    surfaces: c.surfaces,
    audience: c.audience,
    utmCampaign: c.utmCampaign ?? "",
    promoCode: c.promoCode ?? "",
    stripeCouponId: c.stripeCouponId ?? "",
    successMetric: c.successMetric ?? "trial_to_paid",
  };
}

function toIsoOrNull(localDatetime: string): string | null {
  if (!localDatetime.trim() || localDatetime.startsWith("T")) return null;
  const d = new Date(localDatetime);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** `YYYY-MM-DD` from a datetime-local value (or empty). */
export function datetimeLocalDatePart(value: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : "";
}

/** `HH:mm` from a datetime-local value, including time-only `T09:00`. */
export function datetimeLocalTimePart(value: string): string {
  const match = value.match(/(\d{2}:\d{2})(?:$|:\d{2})/);
  return match?.[1] ?? "";
}

export function joinDatetimeLocal(dateIso: string, timeHm: string): string {
  const time = /^\d{2}:\d{2}$/.test(timeHm) ? timeHm : "00:00";
  if (!dateIso) return timeHm ? `T${time}` : "";
  return `${dateIso}T${time}`;
}

export function formToCampaignPayload(form: CampaignFormState) {
  return {
    slug: normalizeSlug(form.slug || form.name),
    name: form.name.trim(),
    hypothesis: form.hypothesis.trim() || null,
    startsAt: toIsoOrNull(form.startsAt),
    endsAt: toIsoOrNull(form.endsAt),
    offerIds: form.offerIds,
    surfaces: form.surfaces,
    audience: form.audience,
    utmCampaign: form.utmCampaign.trim() || null,
    promoCode: form.promoCode.trim() || null,
    stripeCouponId: form.stripeCouponId.trim() || null,
    successMetric: form.successMetric || null,
  };
}

export function OfferPreviewCard({ form }: { form: OfferFormState }) {
  const price =
    form.displayPriceEn.trim() || form.displayPriceDe.trim() || "Price not set";
  const benefit =
    form.benefitLineEn.trim() ||
    form.benefitLineDe.trim() ||
    "Benefit line appears here";
  const cta = form.ctaLabelEn.trim() || form.ctaLabelDe.trim() || "Start trial";
  const recommended = form.badge === "recommended";

  return (
    <div
      className={cn(
        "rounded-2xl border p-5 transition-colors duration-[var(--duration-captain-whisper)]",
        recommended
          ? "border-[var(--ops-accent)]/40 bg-[color-mix(in_srgb,var(--ops-accent)_8%,var(--ops-panel))]"
          : "border-[var(--ops-border)] bg-[var(--ops-panel)]",
      )}
    >
      <div className="mb-3 flex min-h-6 items-center">
        {form.badge ? (
          <span className="inline-flex rounded-full border border-[var(--ops-accent)]/30 bg-[color-mix(in_srgb,var(--ops-accent)_12%,transparent)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ops-accent)]">
            {offerBadgeLabel(form.badge)}
          </span>
        ) : (
          <span className="text-xs text-[var(--ops-muted)]">No badge</span>
        )}
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-semibold tracking-tight">
          {planLabel(form.planId)}
        </h3>
        <p className="text-sm font-medium text-[var(--ops-subtle)]">{price}</p>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-[var(--ops-muted)]">
        {benefit}
      </p>
      <div className="mt-5">
        <div className="inline-flex h-10 items-center justify-center rounded-lg bg-[var(--ops-accent)] px-4 text-sm font-medium text-[var(--ops-bg)]">
          {cta}
        </div>
      </div>
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-[var(--ops-muted)]">
        {label}
      </Label>
      {children}
      {hint ? (
        <p className="text-[11px] leading-snug text-[var(--ops-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
