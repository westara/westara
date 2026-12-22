"use client";

import { PLAN_BROKER_MARKS } from "@captain/marketing-shared/plan-broker-marks-shared";
import { splitPlanPriceLine } from "@captain/marketing-shared/plan-price-display-shared";
import { Check } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Shared SaaS plan/tariff card — one skeleton for:
 * - public `/plans` (PricingClaritySection)
 * - in-app Settings → Billing (saas-billing-panel)
 *
 * Stack (always): badge → job → name → price → savings → description → bullets → footer
 * Exclusions are quiet list lines (—), never a separate grey box.
 */
export type PlanTierCardProps = {
  label: string;
  jobTitle?: string | null;
  price: string;
  /**
   * Caption under the price. Undefined keeps the split from `price`.
   * Null reserves an empty caption so card rows stay aligned.
   */
  priceCaption?: string | null;
  yearlySavingsLabel?: string | null;
  /** Savings chip sits on the price row, after the total. */
  savingsAfterTotal?: boolean;
  description?: string | null;
  badge?: string | null;
  includes: readonly string[];
  notIncluded?: string | null;
  /** Feature not live yet — muted line with the `comingLabel` chip. */
  comingSoon?: string | null;
  /** Chip label for `comingSoon` (e.g. "Coming"). */
  comingLabel?: string | null;
  /** Broker import line. Marks stay on public cards. */
  brokerLine?: string | null;
  /** Institution marks beside `brokerLine`. In-app cards turn this off. */
  showBrokerMarks?: boolean;
  /** Recommended / featured (e.g. Solo) — quiet gold hairline, not a promo cloud */
  featured?: boolean;
  /** Current plan in billing */
  current?: boolean;
  currentLabel?: string;
  /** Footer: CTAs, upgrade buttons, etc. */
  footer?: ReactNode;
  /**
   * Desktop subgrid peer — parent must set matching row tracks.
   * When true, card participates in parent subgrid (equal baselines across 3 cards).
   */
  subgrid?: boolean;
  /** Subgrid row span (content rows + footer). Default 8. */
  subgridRows?: number;
  className?: string;
  /** Optional id for deep-link highlight */
  id?: string;
};

export function PlanTierCard({
  label,
  jobTitle,
  price,
  priceCaption,
  yearlySavingsLabel,
  savingsAfterTotal = false,
  description,
  badge,
  includes,
  notIncluded,
  comingSoon,
  comingLabel,
  brokerLine,
  showBrokerMarks = true,
  featured = false,
  current = false,
  currentLabel,
  footer,
  subgrid = false,
  subgridRows = 8,
  className,
  id,
}: PlanTierCardProps) {
  const split = splitPlanPriceLine(price);
  const hero = split.hero || price;
  const caption = priceCaption === undefined ? split.caption : priceCaption;
  const savingsInPrice = savingsAfterTotal && Boolean(yearlySavingsLabel);
  const idleFooter = footer ?? (
    <p
      className="plan-tier-card__idle-cta plan-tier-card__idle-cta--empty"
      aria-hidden
    >
      {"\u00a0"}
    </p>
  );

  return (
    <article
      id={id}
      className={cn(
        "plan-tier-card",
        featured && "plan-tier-card--featured",
        current && "plan-tier-card--current",
        subgrid && "plan-tier-card--subgrid",
        subgrid && `plan-tier-card--rows-${subgridRows}`,
        className,
      )}
    >
      {/* 1 — badge (+ current chip here so title/price baselines stay level) */}
      <div className="plan-tier-card__slot plan-tier-card__badge">
        {badge ? (
          <p className="plan-tier-card__badge-label">{badge}</p>
        ) : (
          <p
            className="plan-tier-card__badge-label plan-tier-card__badge-label--empty"
            aria-hidden
          >
            ·
          </p>
        )}
        {current && currentLabel ? (
          <span className="plan-tier-card__current-chip">{currentLabel}</span>
        ) : null}
      </div>

      {/* 2 — job title */}
      <div className="plan-tier-card__slot plan-tier-card__job">
        {jobTitle ? (
          <p className="plan-tier-card__job-text">{jobTitle}</p>
        ) : (
          <p
            className="plan-tier-card__job-text plan-tier-card__job-text--empty"
            aria-hidden
          >
            ·
          </p>
        )}
      </div>

      {/* 3 — plan name only (current chip lives in badge row) */}
      <div className="plan-tier-card__slot plan-tier-card__title-row">
        <h3 className="plan-tier-card__title">{label}</h3>
      </div>

      {/* 4 — price hero + period caption */}
      <div className="plan-tier-card__slot plan-tier-card__price">
        <div className="plan-tier-card__price-line">
          <p className="plan-tier-card__price-text">{hero}</p>
          {savingsInPrice ? (
            <span className="plan-tier-card__savings-chip">
              {yearlySavingsLabel}
            </span>
          ) : null}
        </div>
        {caption ? (
          <p className="plan-tier-card__price-caption">{caption}</p>
        ) : (
          <p
            className="plan-tier-card__price-caption plan-tier-card__price-caption--empty"
            aria-hidden
          >
            {"\u00a0"}
          </p>
        )}
      </div>

      {/* 5 — yearly savings (reserved height when empty for subgrid) */}
      <div className="plan-tier-card__slot plan-tier-card__savings">
        {yearlySavingsLabel && !savingsAfterTotal ? (
          <span className="plan-tier-card__savings-chip">
            {yearlySavingsLabel}
          </span>
        ) : (
          <span
            className="plan-tier-card__savings-chip plan-tier-card__savings-chip--empty"
            aria-hidden
          >
            {"\u00a0"}
          </span>
        )}
      </div>

      {/* 6 — description */}
      <div className="plan-tier-card__slot plan-tier-card__desc">
        {description ? (
          <p className="plan-tier-card__desc-text">{description}</p>
        ) : null}
      </div>

      {/* 7 — features (+ quiet exclusion line) */}
      <div className="plan-tier-card__slot plan-tier-card__features">
        <ul className="plan-tier-card__list">
          {includes.map((line) => (
            <li key={line} className="plan-tier-card__list-item">
              <Check className="plan-tier-card__check" aria-hidden />
              <span>{line}</span>
            </li>
          ))}
          {brokerLine ? (
            <li className="plan-tier-card__list-item">
              <Check className="plan-tier-card__check" aria-hidden />
              <span className="plan-tier-card__broker">
                {showBrokerMarks
                  ? PLAN_BROKER_MARKS.map((mark) => (
                      <Image
                        key={mark.id}
                        src={mark.href}
                        alt=""
                        width={18}
                        height={18}
                        className="plan-tier-card__broker-mark"
                        unoptimized
                      />
                    ))
                  : null}
                <span>{brokerLine}</span>
              </span>
            </li>
          ) : null}
          {comingSoon ? (
            <li className="plan-tier-card__list-item plan-tier-card__list-item--mute">
              <span className="plan-tier-card__dash" aria-hidden>
                ○
              </span>
              <span>
                {comingSoon}{" "}
                <span className="plan-tier-card__savings-chip">
                  {comingLabel ?? "Coming"}
                </span>
              </span>
            </li>
          ) : null}
          {notIncluded ? (
            <li className="plan-tier-card__list-item plan-tier-card__list-item--mute">
              <span className="plan-tier-card__dash" aria-hidden>
                —
              </span>
              <span>{notIncluded}</span>
            </li>
          ) : null}
        </ul>
      </div>

      {/* 8 — footer / CTA */}
      <div className="plan-tier-card__slot plan-tier-card__footer">
        {idleFooter}
      </div>
    </article>
  );
}

/** Parent grid class for 3-up subgrid (8 content rows). */
export const PLAN_TIER_CARD_GRID_CLASS =
  "plan-tier-card-grid grid gap-4 lg:grid-cols-3 lg:grid-rows-[auto_auto_auto_auto_auto_auto_minmax(0,1fr)_auto] lg:gap-x-4 lg:gap-y-0";
