"use client";

import { pickPublicDisplayPrice } from "@captain/billing-shared/gtm-shared";
import Link from "next/link";

import { PricingComparisonTable } from "@/components/auth/pricing-comparison-table";
import {
  PLAN_TIER_CARD_GRID_CLASS,
  PlanTierCard,
} from "@/components/captain/plan-tier-card";
import { Button } from "@/components/ui/button";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useDeployment } from "@/hooks/use-deployment";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { cn } from "@/lib/utils";

type PricingClaritySectionProps = {
  className?: string;
  /** Slim teaser for welcome landing — no cards or comparison table. */
  variant?: "full" | "teaser";
  id?: string;
  showFootnote?: boolean;
  showPlanCtas?: boolean;
  showSignUp?: boolean;
  /** Set false when the page header already shows title and subtitle (e.g. /plans). */
  showHeader?: boolean;
};

function resolvePlanPrice(
  slug: "free" | "pro" | "family",
  priceFallback: string,
  saasPriceLabels: { pro: string | null; family: string | null },
): string {
  if (slug === "free") return priceFallback;
  if (slug === "pro") {
    return pickPublicDisplayPrice(saasPriceLabels.pro, priceFallback);
  }
  return pickPublicDisplayPrice(saasPriceLabels.family, priceFallback);
}

export function PricingClaritySection({
  className,
  variant = "full",
  id,
  showFootnote = true,
  showPlanCtas = false,
  showSignUp = true,
  showHeader = true,
}: PricingClaritySectionProps) {
  const auth = useAuthCopy();
  const runtime = useDeployment();
  const pricing = auth.pricing;

  if (variant === "teaser") {
    return (
      <section
        id={id}
        className={cn("space-y-4", className)}
        aria-labelledby="pricing-teaser-heading"
      >
        <p
          id="pricing-teaser-heading"
          className="max-w-2xl text-base leading-relaxed text-muted-foreground"
        >
          {pricing.teaserLine}
        </p>
      </section>
    );
  }

  return (
    <section
      id={id}
      className={cn("space-y-8", className)}
      aria-labelledby="pricing-clarity-heading"
    >
      {showHeader ? (
        <div>
          <h2
            id="pricing-clarity-heading"
            className="marketing-display-title text-2xl text-foreground sm:text-3xl"
          >
            {pricing.title}
          </h2>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {pricing.subtitle}
          </p>
          {pricing.trialLine.trim() ? (
            <p className="mt-2 max-w-2xl text-sm font-medium text-[var(--captain-gold-dim)]">
              {pricing.trialLine}
            </p>
          ) : null}
        </div>
      ) : (
        <h2 id="pricing-clarity-heading" className="sr-only">
          {pricing.title}
        </h2>
      )}

      <ul className={cn(PLAN_TIER_CARD_GRID_CLASS)} aria-label={pricing.title}>
        {pricing.plans.map((plan, index) => {
          const price = resolvePlanPrice(
            plan.slug,
            plan.priceFallback,
            runtime.saasPriceLabels,
          );
          const withCta = showPlanCtas && showSignUp;
          const primaryCta = plan.recommended;
          const stagger = Math.min(index + 1, 3);

          return (
            /* display:contents so PlanTierCard is the subgrid item (equal baselines) */
            <li key={plan.id} className="contents list-none">
              <PlanTierCard
                label={plan.label}
                jobTitle={plan.jobTitle}
                price={price}
                yearlySavingsLabel={plan.yearlySavingsLabel}
                description={plan.description}
                badge={plan.badge}
                includes={plan.includes}
                notIncluded={plan.notIncluded}
                comingSoon={plan.comingSoon}
                comingLabel={pricing.comparisonLabels.coming}
                brokerLine={pricing.brokerLine}
                featured={plan.recommended}
                subgrid
                className={`plan-tier-card-enter plan-tier-card-enter--${stagger}`}
                footer={
                  withCta ? (
                    <Button
                      variant={primaryCta ? "default" : "outline"}
                      className={cn(
                        "captain-touch h-11 min-h-11 w-full text-sm sm:h-10 sm:min-h-10",
                        primaryCta && MARKETING_PRIMARY_CTA_CLASS,
                      )}
                      render={<Link href="/sign-up" />}
                    >
                      {plan.cta}
                    </Button>
                  ) : null
                }
              />
            </li>
          );
        })}
      </ul>

      <PricingComparisonTable />

      {showFootnote ? (
        <div className="space-y-4 text-sm leading-relaxed text-muted-foreground/80">
          <div
            className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-4 py-4 sm:px-5"
            data-testid="sovereign-hosting-block"
          >
            <p className="text-sm font-semibold text-foreground">
              {pricing.sovereignBlockTitle}
            </p>
            <p className="mt-1.5">{pricing.sovereignBlockBody}</p>
          </div>
          <p>{pricing.footnote}</p>
        </div>
      ) : null}
    </section>
  );
}
