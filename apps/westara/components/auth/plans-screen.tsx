"use client";

import type { MarketingLegalOperator } from "@captain/marketing-shared";
import Link from "next/link";

import { AuthMarketingPageShell } from "@/components/auth/auth-site-chrome";
import { MarketingTrustLine } from "@/components/auth/landing/marketing-trust-line";
import { PricingClaritySection } from "@/components/auth/pricing-clarity-section";
import { Button } from "@/components/ui/button";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  MARKETING_FLOW_CONTENT_CLASS,
  MARKETING_PRIMARY_CTA_CLASS,
} from "@/lib/captain/auth/marketing-layout-shared";
import { cn } from "@/lib/utils";

type PlansScreenProps = {
  showSignUp?: boolean;
  /** Server-resolved operator for the footer plate. */
  legalOperator?: MarketingLegalOperator;
};

/**
 * Tarife / Plans — conversion-first.
 * Cards + comparison own the page; Help owns full Q&A.
 * At most three purchase blockers on-page, then a quiet bridge to Help.
 */
export function PlansScreen({
  showSignUp = true,
  legalOperator,
}: PlansScreenProps) {
  const auth = useAuthCopy();
  const plans = auth.plansPage;
  const blockers = plans.blockers;
  const plansTrust = auth.pricing.trustLine?.trim() || "";

  return (
    <AuthMarketingPageShell
      activePage="plans"
      showSignUp={showSignUp}
      legalOperator={legalOperator}
    >
      <div
        className={cn(
          MARKETING_FLOW_CONTENT_CLASS,
          "marketing-page-rail marketing-plans-page pb-[max(5rem,env(safe-area-inset-bottom))] pt-6 sm:pb-24 sm:pt-8",
        )}
      >
        <header className="marketing-plans-intro relative mb-12 max-w-2xl sm:mb-14">
          <div className="marketing-plans-intro-keylight" aria-hidden />
          <div className="relative">
            <p className="marketing-plans-enter marketing-plans-enter--1 text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
              {plans.eyebrow}
            </p>
            <h1 className="marketing-display-headline marketing-plans-enter marketing-plans-enter--2 mt-2 text-3xl text-foreground sm:text-4xl">
              {auth.pricing.title}
            </h1>
            <p className="marketing-plans-enter marketing-plans-enter--3 mt-2 max-w-xl text-base leading-relaxed text-muted-foreground">
              {auth.pricing.subtitle}
            </p>
            {auth.pricing.trialLine.trim() ? (
              <p className="marketing-plans-enter marketing-plans-enter--3 mt-2 text-sm font-medium text-[var(--captain-gold-dim)]">
                {auth.pricing.trialLine}
              </p>
            ) : null}
            {plansTrust ? (
              <div className="marketing-plans-enter marketing-plans-enter--4 mt-3">
                <MarketingTrustLine density="hero" href="/welcome#privacy">
                  {plansTrust}
                </MarketingTrustLine>
              </div>
            ) : null}
          </div>
        </header>

        <div className="marketing-plans-enter marketing-plans-enter--5">
          <PricingClaritySection
            showHeader={false}
            showPlanCtas
            showSignUp={showSignUp}
          />
        </div>

        {/* ≤3 purchase blockers — not a second FAQ library */}
        {blockers.length > 0 ? (
          <section
            className="marketing-plans-blockers mt-14 border-t border-border/50 pt-12 sm:mt-16 sm:pt-14"
            aria-labelledby="plans-blockers-heading"
          >
            <h2
              id="plans-blockers-heading"
              className="text-lg font-semibold tracking-tight text-foreground sm:text-xl"
            >
              {plans.faqTitle}
            </h2>
            <ul className="mt-6 space-y-5 sm:mt-7">
              {blockers.map((item) => (
                <li key={item.id} className="max-w-2xl">
                  <h3 className="text-sm font-medium text-foreground sm:text-base">
                    {item.question}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground sm:text-[0.9375rem]">
                    {item.answer}
                  </p>
                </li>
              ))}
            </ul>
            <p className="marketing-plans-help-bridge mt-8">
              <Link
                href={plans.helpHref}
                className="text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-4 transition-colors hover:text-foreground hover:underline"
              >
                {plans.helpLink} →
              </Link>
            </p>
          </section>
        ) : (
          <p className="marketing-plans-help-bridge mt-14 border-t border-border/50 pt-10">
            <Link
              href={plans.helpHref}
              className="text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              {plans.helpLink} →
            </Link>
          </p>
        )}

        {showSignUp ? (
          <div className="marketing-plans-final-cta mt-16 flex flex-col items-center gap-4 rounded-2xl border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/6 px-5 py-12 text-center sm:mt-20 sm:gap-4 sm:px-8 sm:py-14">
            <p className="max-w-md text-base leading-relaxed text-muted-foreground">
              {auth.freePlanLine}
            </p>
            <Button
              className={cn(
                MARKETING_PRIMARY_CTA_CLASS,
                "w-full sm:w-auto sm:min-w-[12rem] sm:px-8",
              )}
              render={<Link href="/sign-up" />}
            >
              {plans.ctaFree}
            </Button>
            <MarketingTrustLine
              density="footer"
              centered
              href="/welcome#privacy"
            >
              {auth.landing.finalCta.trustLine}
            </MarketingTrustLine>
          </div>
        ) : null}
      </div>
    </AuthMarketingPageShell>
  );
}
