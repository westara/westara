"use client";

import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { SaasBillingNextPaymentCard } from "@/components/captain/settings/saas-billing-next-payment";
import {
  aiQuotaNoteArgs,
  BILLING_PLAN_CHANGES_HELP_HREF,
  billingPaymentRailKind,
  billingPortalDisabled,
  billingPortalNoteKind,
  billingUsagePeriodText,
  planBadgeIsMutedFree,
  resolveUsagePolicyText,
  showFreeTrialNudge,
} from "@/components/captain/settings/saas-billing-panel-shared";
import { QuotaMetricBar } from "@/components/captain/settings/saas-billing-quota-metric-bar";
import { SaasBillingStatusCard } from "@/components/captain/settings/saas-billing-status-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { HouseholdBillingCopy } from "@/hooks/use-household-billing-copy";
import type { BillingUsageLoadState } from "@/lib/billing/billing-usage-load-shared";
import { usageMetricsUiPhase } from "@/lib/billing/billing-usage-load-shared";
import {
  billingCancellationStayOffer,
  resolveBillingUsagePolicyKind,
  type SaasBillingPanelSnapshot,
} from "@/lib/billing/subscriptions-shared";
import { isUnlimitedQuota } from "@/lib/entitlements/catalog-shared";
import { householdQuotaMetricKey } from "@/lib/household/household-billing-copy-shared";
import type { HouseholdUsagePanel } from "@/lib/household/household-shared";
import { cn } from "@/lib/utils";

export function SaasBillingUsageSection({
  panel,
  usage,
  usageLoadState,
  billingCopy,
  trialLine,
  cancelPendingEnd,
  spinnerClass,
  portalLoading,
  busyPlan,
  prefersReducedMotion,
  onOpenPortal,
  onBillingRefresh,
  onSelectPlans,
}: {
  panel: SaasBillingPanelSnapshot;
  usage: HouseholdUsagePanel | null;
  usageLoadState: BillingUsageLoadState;
  billingCopy: HouseholdBillingCopy;
  trialLine: string;
  cancelPendingEnd: string | null;
  spinnerClass: string;
  portalLoading: boolean;
  busyPlan: boolean;
  prefersReducedMotion: boolean;
  onOpenPortal: () => void;
  onBillingRefresh?: () => void;
  onSelectPlans: () => void;
}) {
  const currentCard = panel.plans.find((item) => item.isCurrent);
  const currentPlanLabel = currentCard
    ? billingCopy.planLabel(currentCard.planId)
    : null;
  const usagePolicyKind = resolveBillingUsagePolicyKind({
    currentPlanId: panel.currentPlanId,
    isComped: panel.isComped,
    isSignupTrial: panel.isSignupTrial,
    paymentMethod: panel.paymentMethod,
    subscriptionStatus: panel.subscriptionStatus,
  });
  const stayOffer = billingCancellationStayOffer({
    currentPlanId: panel.currentPlanId,
    isOwner: panel.isOwner,
  });
  const usagePolicyText = resolveUsagePolicyText({
    usagePolicyKind,
    signupTrialConsumed: panel.signupTrialConsumed,
    signupTrialEndsAtLabel: panel.signupTrialEndsAtLabel,
    compedUntilLabel: panel.compedUntilLabel,
    compedNote: panel.compedNote,
    currentPlanLabel,
    copy: {
      signupTrialDescription: billingCopy.signupTrialDescription,
      compedDescription: billingCopy.compedDescription,
      fallbackPlanLabel: billingCopy.planLabel("saas_pro"),
      freeAfterTrial: billingCopy.descriptions.freeAfterTrial,
      free: billingCopy.descriptions.free,
      usagePolicy: billingCopy.usagePolicy,
    },
  });
  const railKind = billingPaymentRailKind(panel);
  const portalNoteKind = billingPortalNoteKind(panel);
  const metricsPhase = usageMetricsUiPhase(
    usageLoadState,
    usage?.metrics.length ?? 0,
  );

  return (
    <section className="profile-section-card space-y-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <h2 className="text-base font-semibold tracking-tight text-foreground text-balance">
            {billingCopy.title}
          </h2>
          {currentPlanLabel ? (
            <span
              className={cn(
                "inline-flex max-w-full items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide",
                planBadgeIsMutedFree(panel)
                  ? "border-border/55 bg-muted/40 text-muted-foreground"
                  : "border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/10 text-[var(--captain-gold-dim)] dark:text-[var(--captain-gold)]",
              )}
            >
              {billingCopy.planBadge(currentPlanLabel)}
            </span>
          ) : null}
          {panel.isSignupTrial ? (
            <span className="inline-flex items-center rounded-full border border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/10 px-2.5 py-0.5 text-xs font-medium text-[var(--captain-gold-dim)] dark:text-[var(--captain-gold)]">
              {billingCopy.trialBadge}
            </span>
          ) : panel.isComped ? (
            <span className="inline-flex items-center rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {billingCopy.complimentary}
            </span>
          ) : null}
        </div>
        {usagePolicyText ? (
          <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
            {usagePolicyText}
          </p>
        ) : null}
        <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
          {billingCopy.aiCreditsNote}
        </p>
        {/* Trial nudge is a plan CTA — owners only (members cannot change the plan). */}
        {showFreeTrialNudge(panel) ? (
          <p className="captain-type-meta text-muted-foreground">{trialLine}</p>
        ) : null}
        {panel.subscriptionsEnabled ? (
          <div className="pt-0.5">
            <CaptainHelpTopicLink
              href={BILLING_PLAN_CHANGES_HELP_HREF}
              label={billingCopy.changePlanHelpLearn}
              ariaLabel={billingCopy.changePlanHelpAria}
            />
          </div>
        ) : null}
      </header>

      {panel.nextPayment && !cancelPendingEnd ? (
        <SaasBillingNextPaymentCard
          payment={panel.nextPayment}
          formatLine={billingCopy.nextPayment}
          methodLabel={billingCopy.paymentRailCard}
          formatDate={billingCopy.formatRenewalDate}
          cancelLabel={billingCopy.cancelContractsHere}
        />
      ) : null}
      <SaasBillingStatusCard
        subscriptionStatus={panel.subscriptionStatus}
        statusPrefix={billingCopy.subscriptionStatus}
        statusLabel={
          panel.subscriptionStatus
            ? billingCopy.subscriptionStatusLabel(panel.subscriptionStatus)
            : null
        }
        periodText={billingUsagePeriodText({
          isSignupTrial: panel.isSignupTrial,
          signupTrialEndsAt: panel.signupTrialEndsAt,
          cancelPendingEnd,
          currentPeriodEnd: panel.currentPeriodEnd,
          usagePolicyKind,
          formatRenewalDate: billingCopy.formatRenewalDate,
          ends: billingCopy.ends,
          endsOn: billingCopy.endsOn,
          renews: billingCopy.renews,
        })}
        paymentRailPrefix={billingCopy.paymentRail}
        paymentRailLabel={
          railKind === "stripe"
            ? billingCopy.paymentRailCard
            : railKind === "btcpay"
              ? billingCopy.paymentRailBitcoin
              : null
        }
        showPortalButton={panel.paymentMethod !== "btcpay"}
        portalDisabled={billingPortalDisabled({
          isOwner: panel.isOwner,
          subscriptionsEnabled: panel.subscriptionsEnabled,
          stripeConfigured: panel.stripeConfigured,
          stripeMode: panel.stripeMode,
          isComped: panel.isComped,
          isSignupTrial: panel.isSignupTrial,
          portalLoading,
          busyPlan,
        })}
        portalBusy={portalLoading}
        manageBillingLabel={billingCopy.manageBilling}
        showCancel={!panel.nextPayment || Boolean(cancelPendingEnd)}
        cancelContractsLabel={billingCopy.cancelContractsHere}
        stayNote={stayOffer.showNote ? billingCopy.stayOnFree : null}
        stayActionLabel={
          stayOffer.offerSolo ? billingCopy.staySwitchSolo : null
        }
        onStayAction={
          stayOffer.offerSolo
            ? () => {
                onSelectPlans();
                window.setTimeout(() => {
                  document
                    .getElementById("plan-card-saas_pro")
                    ?.scrollIntoView({
                      behavior: prefersReducedMotion ? "auto" : "smooth",
                      block: "nearest",
                    });
                }, 0);
              }
            : null
        }
        openingPortalLabel={billingCopy.openingPortal}
        portalNote={
          portalNoteKind === "comped"
            ? billingCopy.portalCompedNote
            : portalNoteKind === "bitcoin"
              ? billingCopy.portalBitcoinNote
              : portalNoteKind === "owner-only"
                ? billingCopy.ownerOnlyNote
                : null
        }
        spinnerClass={spinnerClass}
        onOpenPortal={onOpenPortal}
      />

      <div className="billing-panel px-4">
        {metricsPhase === "loading" ? (
          <div
            className="divide-y divide-border/50"
            role="status"
            aria-busy="true"
            aria-label={billingCopy.metricsLoading}
          >
            {(["m1", "m2", "m3"] as const).map((id) => (
              <div key={id} className="space-y-1.5 py-3.5">
                <div className="flex justify-between gap-3">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-4 w-14" />
                </div>
                <Skeleton className="h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        ) : metricsPhase === "error" ? (
          <div className="flex flex-wrap items-center gap-3 py-4" role="alert">
            <p className="text-sm text-muted-foreground">
              {billingCopy.metricsLoadError}
            </p>
            {onBillingRefresh ? (
              <Button
                type="button"
                variant="outline"
                className="captain-touch captain-button-outline h-11 sm:h-10"
                onClick={() => onBillingRefresh()}
              >
                {billingCopy.metricsRetry}
              </Button>
            ) : null}
          </div>
        ) : metricsPhase === "metrics" && usage ? (
          <div className="divide-y divide-border/50">
            {usage.metrics.map((metric) => {
              const metricKey = householdQuotaMetricKey(metric.key);
              const label = metricKey
                ? billingCopy.metricLabel(metricKey)
                : metric.label;
              const unlimited = isUnlimitedQuota(metric.limit);
              const noteArgs = aiQuotaNoteArgs(metric);
              return (
                <div key={metric.key} className="py-3.5">
                  <QuotaMetricBar
                    label={label}
                    used={metric.used}
                    limit={metric.limit}
                    usageLabel={billingCopy.quotaUsageLabel(
                      label,
                      metric.used,
                      metric.limit,
                      unlimited,
                    )}
                    unlimitedLabel={billingCopy.quota.unlimited}
                    unlimitedSrLabel={billingCopy.quota.unlimitedSr}
                    note={noteArgs ? billingCopy.aiUsageNote(noteArgs) : null}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <p className="py-4 text-sm text-muted-foreground" role="status">
            {billingCopy.metricsEmpty}
          </p>
        )}
      </div>
    </section>
  );
}
