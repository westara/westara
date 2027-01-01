"use client";

import { splitPlanPriceLine } from "@captain/marketing-shared/plan-price-display-shared";
import { Loader2 } from "lucide-react";
import { type KeyboardEvent, useRef } from "react";

import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import {
  PLAN_TIER_CARD_GRID_CLASS,
  PlanTierCard,
} from "@/components/captain/plan-tier-card";
import {
  BILLING_COMPARE_PLANS_HELP_HREF,
  buildSaasPlanTierCardModel,
} from "@/components/captain/settings/saas-billing-panel-shared";
import { Button } from "@/components/ui/button";
import type { HouseholdBillingCopy } from "@/hooks/use-household-billing-copy";
import {
  inAppPlanBadge,
  inAppPlanFace,
} from "@/lib/billing/in-app-plan-card-shared";
import {
  type InAppBillingInterval,
  inAppMaxYearlySavingsPercent,
  inAppPlanDisplayedPrice,
  inAppPlanYearlyLines,
} from "@/lib/billing/in-app-plans-interval-shared";
import { SIGNUP_TRIAL_PLAN_ID } from "@/lib/billing/signup-trial-shared";
import type {
  SaasBillingPanelSnapshot,
  SaasSubscriptionPlan,
} from "@/lib/billing/subscriptions-shared";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

const INTERVALS = ["month", "year"] as const;

export function BillingIntervalToggle({
  value,
  monthlyLabel,
  yearlyLabel,
  yearlySaveLabel,
  groupLabel,
  onChange,
}: {
  value: InAppBillingInterval;
  monthlyLabel: string;
  yearlyLabel: string;
  /** Matte chip on Yearly, visible before the interval is selected. */
  yearlySaveLabel?: string | null;
  groupLabel: string;
  onChange: (next: InAppBillingInterval) => void;
}) {
  const monthRef = useRef<HTMLButtonElement>(null);
  const yearRef = useRef<HTMLButtonElement>(null);
  const options = [
    { value: "month" as const, label: monthlyLabel, ref: monthRef },
    { value: "year" as const, label: yearlyLabel, ref: yearRef },
  ];

  function move(next: InAppBillingInterval) {
    onChange(next);
    (next === "year" ? yearRef : monthRef).current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = INTERVALS.indexOf(value);
    const count = INTERVALS.length;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      move(INTERVALS[(index + 1) % count] ?? "month");
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      move(INTERVALS[(index - 1 + count) % count] ?? "year");
    } else if (event.key === "Home") {
      event.preventDefault();
      move("month");
    } else if (event.key === "End") {
      event.preventDefault();
      move("year");
    }
  }

  return (
    <div className="mb-4 flex justify-center">
      <div
        role="radiogroup"
        aria-label={groupLabel}
        className="billing-interval-toggle captain-segmented"
        data-testid="billing-interval-toggle"
        onKeyDown={onKeyDown}
      >
        {options.map((option) => {
          const selected = value === option.value;
          return (
            // biome-ignore lint/a11y/useSemanticElements: segmented radios keep arrow keys and roving tabindex
            <button
              key={option.value}
              ref={option.ref}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              data-active={selected ? "true" : "false"}
              className="captain-segmented-item captain-focus-ring"
              onClick={() => onChange(option.value)}
            >
              {option.label}
              {option.value === "year" && yearlySaveLabel ? (
                <span className="billing-interval-toggle__save">
                  {yearlySaveLabel}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SaasBillingPlansSection({
  panel,
  billingCopy,
  trialLine,
  locale,
  highlightPlanId,
  checkoutPlan,
  spinnerClass,
  billingInterval,
  showIntervalToggle,
  onBillingIntervalChange,
  onStartUpgrade,
}: {
  panel: SaasBillingPanelSnapshot;
  billingCopy: HouseholdBillingCopy;
  trialLine: string;
  locale: string;
  highlightPlanId: SaasSubscriptionPlan | null;
  checkoutPlan: SaasSubscriptionPlan | null;
  spinnerClass: string;
  billingInterval: InAppBillingInterval;
  showIntervalToggle: boolean;
  onBillingIntervalChange: (next: InAppBillingInterval) => void;
  onStartUpgrade: (plan: SaasSubscriptionPlan, inApp: boolean) => void;
}) {
  const busyPlan = checkoutPlan !== null;
  const showYearlyCardNote =
    showIntervalToggle && billingInterval === "year" && panel.btcpayConfigured;
  const savePercent = inAppMaxYearlySavingsPercent(panel.plans);
  const yearlySaveLabel =
    savePercent == null
      ? null
      : formatMessage(billingCopy.planValue.yearlySave, {
          percent: savePercent,
        });
  return (
    <section aria-labelledby="saas-plans-heading">
      <h2 id="saas-plans-heading" className="sr-only">
        {billingCopy.plansHeading}
      </h2>
      {showIntervalToggle ? (
        <BillingIntervalToggle
          value={billingInterval}
          monthlyLabel={billingCopy.intervalMonthly}
          yearlyLabel={billingCopy.intervalYearly}
          yearlySaveLabel={yearlySaveLabel}
          groupLabel={billingCopy.intervalGroupAria}
          onChange={onBillingIntervalChange}
        />
      ) : null}
      {showYearlyCardNote ? (
        <p className="captain-type-meta -mt-2 mb-4 text-center text-muted-foreground">
          {billingCopy.yearlyCardOnly}
        </p>
      ) : null}
      {panel.plans.length === 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          {billingCopy.unavailable}
        </p>
      ) : (
        <div className={PLAN_TIER_CARD_GRID_CLASS}>
          {panel.plans.map((planCard) => {
            const model = buildSaasPlanTierCardModel({
              planCard,
              panel,
              locale,
              highlightPlanId,
              checkoutPlan,
              planLabel: billingCopy.planLabel,
              planHighlights: billingCopy.planHighlights,
            });
            const yearly = inAppPlanYearlyLines({
              monthlyAmountMinor: planCard.monthlyAmountMinor,
              yearlyAmountMinor: planCard.yearlyAmountMinor,
              uiLocale: locale,
              totalTemplate: billingCopy.yearlyTotal,
              equivalentTemplate: billingCopy.yearlyEquivalent,
              savingsTemplate: billingCopy.yearlySavings,
            });
            const monthly =
              splitPlanPriceLine(model.priceLabel).hero || model.priceLabel;
            const face = inAppPlanFace(planCard.planId, billingCopy.planValue);
            const shown = inAppPlanDisplayedPrice({
              planId: planCard.planId,
              yearlyConfigured: planCard.yearlyPriceConfigured === true,
              selected: billingInterval,
              toggleVisible: showIntervalToggle,
              monthlyPrice: monthly,
              yearlyTotal: yearly.total,
              yearlyEquivalent: yearly.equivalent,
              yearlySavings: yearly.savings,
              monthlyCaption:
                planCard.planId === "saas_free"
                  ? null
                  : billingCopy.planValue.monthlyPeriod,
              monthlyAmountMinor: planCard.monthlyAmountMinor,
              yearlyAmountMinor: planCard.yearlyAmountMinor,
            });
            const yearlyBlocked = shown.yearlyBlocked && model.showUpgradeCta;
            const trialNoteId = `plan-trial-conversion-${planCard.planId}`;
            const unavailableId = `plan-year-unavailable-${planCard.planId}`;
            const showTrialLine =
              model.showUpgradeCta &&
              model.timingNote === "trial" &&
              !shown.yearlyBlocked &&
              trialLine.trim().length > 0;
            return (
              <PlanTierCard
                key={planCard.planId}
                id={`plan-card-${planCard.planId}`}
                label={model.localizedLabel}
                jobTitle={face.jobTitle ?? model.marketing?.jobTitle}
                price={shown.price}
                priceCaption={shown.caption}
                yearlySavingsLabel={shown.savings}
                savingsAfterTotal={shown.showYearly}
                description={face.description}
                badge={inAppPlanBadge({
                  planId: planCard.planId,
                  marketingBadge: model.marketing?.badge,
                  soloEyebrow: billingCopy.soloEyebrow,
                })}
                includes={face.includes}
                comingSoon={face.limited}
                comingLabel={billingCopy.planValue.limited}
                notIncluded={null}
                brokerLine={null}
                showBrokerMarks={false}
                featured={model.featured}
                current={planCard.isCurrent}
                currentLabel={
                  panel.isSignupTrial &&
                  planCard.planId === SIGNUP_TRIAL_PLAN_ID &&
                  panel.signupTrialDaysRemaining !== null
                    ? billingCopy.trialDaysLeft(panel.signupTrialDaysRemaining)
                    : billingCopy.current
                }
                subgrid
                className={cn(
                  "min-w-0",
                  planCard.isCurrent && "max-lg:order-first",
                )}
                footer={
                  model.showUpgradeCta &&
                  (!planCard.isCurrent ||
                    (panel.isSignupTrial && planCard.canCheckoutUpgrade)) ? (
                    <div className="space-y-2">
                      {shown.yearlyBlocked ? (
                        <p
                          id={unavailableId}
                          className="text-center captain-type-meta text-muted-foreground text-pretty"
                        >
                          {billingCopy.yearlyUnavailable}
                        </p>
                      ) : model.timingNote === "signup-trial-conversion" ? (
                        <p
                          id={trialNoteId}
                          className="text-center text-sm text-muted-foreground text-pretty"
                        >
                          {billingCopy.signupTrialPayNow}
                        </p>
                      ) : showTrialLine ? (
                        <p className="text-center captain-type-meta font-medium text-[var(--captain-gold-dim)]">
                          {trialLine}
                        </p>
                      ) : null}
                      <Button
                        type="button"
                        className={cn(
                          "captain-touch h-11 w-full sm:h-10",
                          model.primaryCta && !yearlyBlocked
                            ? "captain-bg-gold captain-bg-gold-hover font-semibold captain-text-on-gold"
                            : "",
                        )}
                        variant={
                          model.primaryCta && !yearlyBlocked
                            ? "default"
                            : "outline"
                        }
                        disabled={busyPlan || yearlyBlocked}
                        aria-busy={model.busy}
                        aria-describedby={
                          shown.yearlyBlocked
                            ? unavailableId
                            : model.timingNote === "signup-trial-conversion"
                              ? trialNoteId
                              : undefined
                        }
                        onClick={() => {
                          if (shown.yearlyBlocked) return;
                          void onStartUpgrade(
                            planCard.planId as SaasSubscriptionPlan,
                            planCard.canInAppUpgrade,
                          );
                        }}
                      >
                        {model.busy ? (
                          <>
                            <Loader2
                              className={cn(spinnerClass, "size-4")}
                              aria-hidden
                            />
                            {model.busyLabel === "switching"
                              ? billingCopy.switching
                              : billingCopy.openingCheckout}
                          </>
                        ) : model.idleLabel === "switch-pro" ? (
                          billingCopy.switchPro
                        ) : model.idleLabel === "switch-family" ? (
                          billingCopy.switchFamily
                        ) : model.idleLabel === "keep-pro" ? (
                          billingCopy.keepPro
                        ) : model.idleLabel === "upgrade-pro" ? (
                          billingCopy.upgradePro
                        ) : (
                          billingCopy.upgradeFamily
                        )}
                      </Button>
                    </div>
                  ) : undefined
                }
              />
            );
          })}
        </div>
      )}
      <div className="mt-4 space-y-2">
        <CaptainHelpTopicLink
          href={BILLING_COMPARE_PLANS_HELP_HREF}
          label={billingCopy.comparePlans}
          ariaLabel={billingCopy.comparePlansAria}
        />
        <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
          {billingCopy.aiCreditsNote}
        </p>
      </div>
    </section>
  );
}
