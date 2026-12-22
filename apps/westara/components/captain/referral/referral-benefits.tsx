"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import {
  monthlyPriceFromPlanLine,
  REFERRAL_TERMS_URL,
} from "@/lib/captain/referral/referral-benefits-shared";

type Props = {
  /** Free and Solo trial users only. Off until /api/referral returns the plan. */
  pending?: boolean;
  /** Overrides REFERRAL_TERMS_URL (NEXT_PUBLIC_REFERRAL_TERMS_URL); unset = hidden. */
  termsHref?: string;
  /** Months left under the calendar-year cap. Null = the server has no count. */
  monthsRemaining?: number | null;
  /** Rendered between the two sides and the fine print (Recommend: the steps). */
  children?: ReactNode;
  /** Extra fine-print lines after the footnote (Recommend: attribution, privacy). */
  finePrint?: ReactNode;
};

function Side({
  title,
  reward,
  lines,
  note,
  className,
}: {
  title: string;
  reward: string;
  lines: string[];
  note?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
      <p className="mt-1 text-base font-semibold leading-snug text-foreground">
        {reward}
      </p>
      <ul className="mt-2 space-y-1">
        {lines.map((line) => (
          <li key={line} className="text-sm leading-snug text-foreground">
            {line}
          </li>
        ))}
      </ul>
      {note ? (
        <p className="mt-2 text-sm leading-snug text-muted-foreground">
          {note}
        </p>
      ) : null}
    </div>
  );
}

export function ReferralBenefits({
  pending = false,
  termsHref = REFERRAL_TERMS_URL,
  monthsRemaining = null,
  children,
  finePrint,
}: Props) {
  const t = useTranslations("pages.recommend.benefits");
  const tPlan = useTranslations("kuendigen");
  const tPricing = useTranslations("auth.pricing.plans");
  const prices = t("prices", {
    soloPrice: monthlyPriceFromPlanLine(tPricing("pro.priceFallback")),
    familyPrice: monthlyPriceFromPlanLine(tPricing("family.priceFallback")),
    familyName: tPlan("planFamily"),
  });

  return (
    <section
      aria-labelledby="referral-benefits-title"
      className="@container space-y-4 rounded-lg border border-border/60 p-4"
    >
      <div className="space-y-1">
        <h2
          id="referral-benefits-title"
          className="text-base font-semibold tracking-tight text-foreground"
        >
          {t("title")}
        </h2>
        {/* One price line for both sides: what a month is worth. */}
        <p className="text-sm leading-snug text-muted-foreground">{prices}</p>
      </div>
      <div className="grid @md:grid-cols-2">
        <Side
          className="pb-4 @md:border-e @md:border-border/50 @md:pe-5 @md:pb-0"
          title={t("youTitle")}
          reward={t("youReward")}
          lines={[
            t("youTiming"),
            monthsRemaining == null
              ? t("youCap")
              : t("youCapRemaining", { months: monthsRemaining }),
          ]}
          note={pending ? t("pendingFree") : undefined}
        />
        <Side
          className="border-t border-border/50 pt-4 @md:border-t-0 @md:ps-5 @md:pt-0"
          title={t("friendTitle")}
          reward={t("friendReward")}
          lines={[t("friendTiming"), t("friendWindow")]}
        />
      </div>
      {children}
      <div className="max-w-prose space-y-2 border-t border-border/50 pt-4 text-sm leading-relaxed text-pretty text-muted-foreground">
        <p>
          {t("footnote")}
          {termsHref ? (
            <>
              {" "}
              <a href={termsHref} className="underline underline-offset-4">
                {t("termsLink")}
              </a>
            </>
          ) : null}
        </p>
        {finePrint}
      </div>
    </section>
  );
}

/** Renders the block only when the server-side referralRewards flag is ON. */
export function ReferralBenefitsGate({
  enabled,
  pending,
  monthsRemaining = null,
  children,
  finePrint,
}: {
  enabled: boolean;
  pending?: boolean;
  monthsRemaining?: number | null;
  children?: ReactNode;
  finePrint?: ReactNode;
}) {
  if (!enabled) return null;
  return (
    <ReferralBenefits
      pending={pending}
      monthsRemaining={monthsRemaining}
      finePrint={finePrint}
    >
      {children}
    </ReferralBenefits>
  );
}
