"use client";

import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { SettingsContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { BillingPageNotices } from "@/components/captain/notices/notice-surfaces";
import { SaasBillingBitcoinResume } from "@/components/captain/settings/saas-billing-bitcoin-resume";
import { SaasBillingCancelNotice } from "@/components/captain/settings/saas-billing-cancel-notice";
import { SaasBillingPlansSection } from "@/components/captain/settings/saas-billing-plans-section";
import { SaasBillingReviewDialog } from "@/components/captain/settings/saas-billing-review-dialog";
import { SaasBillingUsageSection } from "@/components/captain/settings/saas-billing-usage-section";
import { useSaasBillingPanel } from "@/components/captain/settings/use-saas-billing-panel";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { BillingUsageLoadState } from "@/lib/billing/billing-usage-load-shared";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import type { HouseholdUsagePanel } from "@/lib/household/household-shared";
import { cn } from "@/lib/utils";

type SaasBillingPanelProps = {
  usage: HouseholdUsagePanel | null;
  /**
   * Usage metrics load phase from the parent.
   * Required so “still loading” is not confused with empty metrics.
   */
  usageLoadState?: BillingUsageLoadState;
  subscriptionResult?: string | null;
  /** Deep link from partner nudge — scroll to and highlight a plan card. */
  highlightPlanId?: SaasSubscriptionPlan | null;
  /** Funnel attribution from `?source=` (partner_nudge, usage_tab, …). */
  checkoutSource?: string | null;
  /** Live GTM offer slug from `?offer=` — selects Stripe price at checkout. */
  offerSlug?: string | null;
  /** Customer-facing promo from `?promo=` or live campaign. */
  promoCode?: string | null;
  onBillingRefresh?: () => void;
  /**
   * Fires when the panel finishes its initial load (success or error UI).
   * Parent uses this to reveal nav/legal chrome without half-ready paint.
   */
  onContentReadyChange?: (ready: boolean) => void;
  /** Shown under the plans only (cancel / withdraw). Not on Usage. */
  plansFooter?: ReactNode;
};

export function SaasBillingPanel({
  usage,
  usageLoadState = "ready",
  subscriptionResult = null,
  highlightPlanId = null,
  checkoutSource = null,
  offerSlug = null,
  promoCode = null,
  onBillingRefresh,
  onContentReadyChange,
  plansFooter = null,
}: SaasBillingPanelProps) {
  const state = useSaasBillingPanel({
    subscriptionResult,
    highlightPlanId,
    checkoutSource,
    offerSlug,
    promoCode,
    onBillingRefresh,
    onContentReadyChange,
  });

  if (state.loading) {
    return <SettingsContentSkeleton variant="billing" className="pb-0" />;
  }

  if (!state.panel) {
    return (
      <div className="space-y-4 py-8 text-center text-sm">
        {state.loadError ? (
          <div role="alert" className="space-y-4 text-destructive">
            <p>{state.loadError}</p>
            <Button
              type="button"
              variant="outline"
              className="captain-touch captain-button-outline h-10"
              disabled={state.retrying}
              aria-busy={state.retrying}
              onClick={() => void state.handleRetry()}
            >
              {state.retrying ? (
                <>
                  <Loader2
                    className={cn(state.spinnerClass, "size-4")}
                    aria-hidden
                  />
                  {state.billingCopy.retrying}
                </>
              ) : (
                state.billingCopy.retry
              )}
            </Button>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {state.billingCopy.unavailable}
          </p>
        )}
      </div>
    );
  }

  const panel = state.panel;

  return (
    <div className="space-y-6">
      <BillingPageNotices
        isOwner={panel.isOwner}
        planId={panel.currentPlanId}
        subscriptionStatus={panel.subscriptionStatus}
        householdId={panel.householdId}
        paymentMethod={panel.paymentMethod}
        pendingBtcpayInvoiceId={state.pendingBtcpayInvoiceId}
        onOpenPortal={() => state.openPortal()}
        onShowPlans={() => state.selectTab("plans")}
      />
      {state.promo ? (
        <div role="status" className="border-b border-border/50 pb-4 text-sm">
          <p className="font-medium text-foreground">
            {state.billingCopy.promoBannerTitle}
          </p>
          <p className="mt-1 captain-type-meta text-muted-foreground">
            {state.billingCopy.promoBannerBody(state.promo)}
          </p>
          <p className="mt-2 font-mono captain-type-meta font-semibold tracking-wide text-[var(--captain-gold-dim)]">
            {state.promo}
          </p>
        </div>
      ) : null}

      <SegmentedControl
        aria-label={state.billingCopy.tablistAria}
        options={state.tabOptions}
        value={state.displayTab}
        onChange={state.selectTab}
        className="billing-plan-toggle max-w-md captain-segmented--calm"
      />

      {panel.inheritedSeat ? (
        <p
          className="captain-type-meta max-w-prose text-muted-foreground text-pretty"
          data-testid="billing-inherited-seat"
        >
          {state.billingCopy.inheritedSeat(
            panel.inheritedSeat.ownerName,
            state.householdCopy.roleLabel(panel.inheritedSeat.role),
          )}
        </p>
      ) : null}

      {state.cancelPendingEnd ? (
        <SaasBillingCancelNotice
          text={state.billingCopy.cancelPendingNotice(state.cancelPendingEnd)}
          canResume={panel.isOwner}
          spinnerClass={state.spinnerClass}
          onResumed={state.load}
        />
      ) : null}

      {state.displayTab === "usage" ? (
        <SaasBillingUsageSection
          panel={panel}
          usage={usage}
          usageLoadState={usageLoadState}
          billingCopy={state.billingCopy}
          trialLine={state.rescueCopy.trialLine}
          cancelPendingEnd={state.cancelPendingEnd}
          spinnerClass={state.spinnerClass}
          portalLoading={state.portalLoading}
          busyPlan={state.checkoutPlan !== null}
          prefersReducedMotion={state.prefersReducedMotion}
          onOpenPortal={() => void state.openPortal()}
          onBillingRefresh={onBillingRefresh}
          onSelectPlans={() => state.selectTab("plans")}
        />
      ) : null}

      {state.displayTab === "plans" ? (
        <SaasBillingPlansSection
          panel={panel}
          billingCopy={state.billingCopy}
          trialLine={state.rescueCopy.trialLine}
          locale={state.locale}
          highlightPlanId={highlightPlanId}
          checkoutPlan={state.checkoutPlan}
          spinnerClass={state.spinnerClass}
          billingInterval={state.billingInterval}
          showIntervalToggle={state.showIntervalToggle}
          onBillingIntervalChange={state.setBillingInterval}
          onStartUpgrade={state.startUpgrade}
        />
      ) : null}

      {state.displayTab === "plans" ? plansFooter : null}

      <SaasBillingBitcoinResume
        waiting={state.waitingForBitcoin}
        invoiceId={state.pendingBtcpayInvoiceId}
        spinnerClass={state.spinnerClass}
        waitingTitle={state.billingCopy.waitingForBitcoin}
        waitingBody={state.billingCopy.waitingForBitcoinBody}
        resumeLabel={state.billingCopy.payBitcoinResume}
      />

      {!panel.subscriptionsEnabled ? (
        <p className="text-xs text-muted-foreground">
          {state.billingCopy.stripeEnvNote("STRIPE_SUBSCRIPTIONS_ENABLED=true")}
        </p>
      ) : null}

      <SaasBillingReviewDialog
        reviewCheckout={state.reviewCheckout}
        reviewSummary={state.reviewSummary}
        checkoutError={state.checkoutError}
        checkoutRecovery={state.checkoutRecovery}
        billingCopy={state.billingCopy}
        legalHrefs={state.legalHrefs}
        cancelPendingEnd={state.cancelPendingEnd}
        isOwner={panel.isOwner}
        checkoutPlan={state.checkoutPlan}
        spinnerClass={state.spinnerClass}
        consented={state.withdrawalConsented}
        onConsentChange={state.setWithdrawalConsent}
        onOpenChange={state.handleReviewOpenChange}
        onRunCheckout={(plan, paymentMethod, inApp) =>
          void state.runCheckout(plan, paymentMethod, inApp)
        }
        onResumed={state.load}
      />

      <CaptainConfirmDialog
        open={state.pendingDowngrade !== null}
        onOpenChange={(open) => {
          if (!open) state.setPendingDowngrade(null);
        }}
        title={state.billingCopy.downgradeConfirmTitle}
        description={
          panel.paymentMethod === "btcpay"
            ? state.billingCopy.downgradeConfirmBodyBitcoin
            : state.billingCopy.downgradeConfirmBody
        }
        confirmLabel={state.billingCopy.switchPro}
        cancelLabel={state.billingCopy.downgradeConfirmCancel}
        loading={state.checkoutPlan !== null}
        onConfirm={() => {
          if (!state.pendingDowngrade) return;
          void state.startUpgrade(state.pendingDowngrade, true, {
            confirmedDowngrade: true,
          });
        }}
      />
    </div>
  );
}
