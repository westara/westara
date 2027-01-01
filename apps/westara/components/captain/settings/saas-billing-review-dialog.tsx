"use client";

import type { MarketingLegalHrefs } from "@captain/marketing-shared";
import { Bitcoin, CreditCard, Loader2 } from "lucide-react";

import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { SaasBillingCancelNotice } from "@/components/captain/settings/saas-billing-cancel-notice";
import {
  BILLING_PLAN_CHANGES_HELP_HREF,
  type CheckoutPaymentMethod,
  type SaasReviewCheckout,
  type SaasReviewCheckoutSummary,
} from "@/components/captain/settings/saas-billing-panel-shared";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import type { HouseholdBillingCopy } from "@/hooks/use-household-billing-copy";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import { formatMessageParts } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

function SaasBillingWithdrawalConsent({
  consented,
  onConsentChange,
  billingCopy,
  legalHrefs,
}: {
  consented: boolean;
  onConsentChange: (next: boolean) => void;
  billingCopy: HouseholdBillingCopy;
  legalHrefs: MarketingLegalHrefs;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1 text-[0.8125rem] leading-snug text-muted-foreground">
      {/*
        One control in UI; API still stores both § 356 Abs. 5 acts
        (early performance + loss acknowledgement) when checked.
      */}
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
        checked={consented}
        onChange={(event) => onConsentChange(event.target.checked)}
      />
      <span className="text-pretty">
        {formatMessageParts(billingCopy.withdrawalConsentCombined).map(
          (part) => {
            if (part.type === "text") return part.value;
            if (part.key === "terms") {
              return (
                <AuthLegalLink
                  key="terms"
                  href={legalHrefs.termsHref}
                  className="underline"
                  newTabHint={billingCopy.legalLinksNewTabHint}
                >
                  {billingCopy.legalTermsLink}
                </AuthLegalLink>
              );
            }
            if (part.key === "privacy") {
              return (
                <AuthLegalLink
                  key="privacy"
                  href={legalHrefs.privacyHref}
                  className="underline"
                  newTabHint={billingCopy.legalLinksNewTabHint}
                >
                  {billingCopy.legalPrivacyLink}
                </AuthLegalLink>
              );
            }
            return <span key={part.key}>{`{${part.key}}`}</span>;
          },
        )}
      </span>
    </label>
  );
}

export function SaasBillingReviewDialog({
  reviewCheckout,
  reviewSummary,
  checkoutError = null,
  checkoutRecovery = null,
  billingCopy,
  legalHrefs,
  cancelPendingEnd,
  isOwner,
  checkoutPlan,
  spinnerClass,
  consented,
  onConsentChange,
  onOpenChange,
  onRunCheckout,
  onResumed,
}: {
  reviewCheckout: SaasReviewCheckout | null;
  reviewSummary: SaasReviewCheckoutSummary | null;
  checkoutError?: string | null;
  checkoutRecovery?: { url: string | null } | null;
  billingCopy: HouseholdBillingCopy;
  legalHrefs: MarketingLegalHrefs;
  cancelPendingEnd: string | null;
  isOwner: boolean;
  checkoutPlan: SaasSubscriptionPlan | null;
  spinnerClass: string;
  consented: boolean;
  onConsentChange: (next: boolean) => void;
  onOpenChange: (open: boolean) => void;
  onRunCheckout: (
    plan: SaasSubscriptionPlan,
    paymentMethod: CheckoutPaymentMethod,
    inApp: boolean,
  ) => void;
  onResumed: () => Promise<void> | void;
}) {
  return (
    <AlertDialog open={reviewCheckout !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent
        size="lg"
        className="flex max-h-[min(92dvh,52rem)] flex-col overflow-hidden text-foreground antialiased"
      >
        <AlertDialogHeader className="grid-rows-none shrink-0 place-items-start text-left">
          <AlertDialogTitle className="font-sans text-base font-semibold tracking-tight">
            {billingCopy.reviewTitle}
          </AlertDialogTitle>
          {reviewSummary ? (
            <div className="w-full pt-1">
              <p className="flex items-baseline justify-between gap-3 text-lg font-semibold tabular-nums text-foreground">
                <span className="min-w-0">{reviewSummary.planLabel}</span>
                <span className="shrink-0">{reviewSummary.price}</span>
              </p>
              <p
                className="captain-type-meta"
                data-testid="review-checkout-start"
              >
                {reviewSummary.headerStart}
              </p>
            </div>
          ) : null}
          <AlertDialogDescription className="text-sm leading-snug text-muted-foreground">
            {reviewSummary?.body ?? ""}
          </AlertDialogDescription>
          {reviewCheckout?.inApp && reviewSummary && cancelPendingEnd ? (
            <SaasBillingCancelNotice
              testId="review-cancel-pending"
              text={billingCopy.reviewCancelPending(
                reviewSummary.planLabel,
                cancelPendingEnd,
              )}
              canResume={isOwner}
              disabled={checkoutPlan !== null}
              spinnerClass={spinnerClass}
              onResumed={onResumed}
            />
          ) : null}
          {reviewCheckout?.inApp ? (
            <div className="pt-0.5">
              <CaptainHelpTopicLink
                href={BILLING_PLAN_CHANGES_HELP_HREF}
                label={billingCopy.changePlanHelpLearn}
                ariaLabel={billingCopy.changePlanHelpAria}
              />
            </div>
          ) : null}
        </AlertDialogHeader>

        <div className="min-h-0 space-y-2.5 overflow-y-auto overscroll-contain">
          {checkoutError ? (
            <p role="alert" className="text-sm text-destructive text-pretty">
              {checkoutError}
            </p>
          ) : null}
          {checkoutRecovery ? (
            <div className="space-y-3 text-sm text-pretty">
              <p role="status">
                {checkoutRecovery.url
                  ? billingCopy.checkoutRedirectHelp
                  : billingCopy.checkoutStatusUnknown}
              </p>
              <a
                href={checkoutRecovery.url ?? "/settings/billing?tab=usage"}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "captain-touch min-h-11 h-auto whitespace-normal px-4 py-2",
                )}
              >
                {checkoutRecovery.url
                  ? billingCopy.continueToPayment
                  : billingCopy.checkoutCheckStatus}
              </a>
            </div>
          ) : null}
          {!checkoutRecovery ? (
            <SaasBillingWithdrawalConsent
              consented={consented}
              onConsentChange={onConsentChange}
              billingCopy={billingCopy}
              legalHrefs={legalHrefs}
            />
          ) : null}
        </div>

        {reviewCheckout?.rail === "choose" && !checkoutRecovery ? (
          <div className="grid shrink-0 gap-2">
            <Button
              variant="gold"
              type="button"
              className="captain-touch h-auto min-h-11 w-full justify-start gap-3 px-4 py-3 text-left captain-bg-gold captain-bg-gold-hover captain-text-on-gold font-semibold"
              disabled={checkoutPlan !== null || !consented}
              title={
                !consented ? billingCopy.withdrawalConsentRequired : undefined
              }
              onClick={() => {
                if (!reviewCheckout) return;
                void onRunCheckout(reviewCheckout.plan, "stripe", false);
              }}
            >
              <CreditCard className="size-4 shrink-0 opacity-90" aria-hidden />
              <span className="min-w-0">
                <span className="block font-medium">
                  {billingCopy.payWithCard}
                </span>
                {reviewSummary &&
                reviewSummary.stripeStart !== reviewSummary.headerStart ? (
                  <span
                    className="block text-[0.8125rem] font-normal"
                    data-testid="review-checkout-start-stripe"
                  >
                    {reviewSummary.stripeStart}
                  </span>
                ) : null}
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="captain-touch h-auto min-h-11 w-full justify-start gap-3 px-4 py-3 text-left"
              disabled={checkoutPlan !== null || !consented}
              title={
                !consented ? billingCopy.withdrawalConsentRequired : undefined
              }
              onClick={() => {
                if (!reviewCheckout) return;
                void onRunCheckout(reviewCheckout.plan, "btcpay", false);
              }}
            >
              <Bitcoin
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
              <span className="min-w-0">
                <span className="block font-medium">
                  {billingCopy.payWithBitcoin}
                </span>
                {reviewSummary ? (
                  <span
                    className="block captain-type-meta font-normal"
                    data-testid="review-checkout-start-btcpay"
                  >
                    {reviewSummary.btcpayStart}
                  </span>
                ) : null}
              </span>
            </Button>
          </div>
        ) : null}

        <AlertDialogFooter className="shrink-0">
          <AlertDialogCancel disabled={checkoutPlan !== null}>
            {billingCopy.paymentMethodCancel}
          </AlertDialogCancel>
          {reviewCheckout &&
          reviewCheckout.rail !== "choose" &&
          !checkoutRecovery ? (
            <Button
              variant="gold"
              type="button"
              className="captain-touch captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
              disabled={checkoutPlan !== null || !consented}
              title={
                !consented ? billingCopy.withdrawalConsentRequired : undefined
              }
              onClick={() => {
                if (!reviewCheckout || reviewCheckout.rail === "choose") return;
                void onRunCheckout(
                  reviewCheckout.plan,
                  reviewCheckout.rail,
                  reviewCheckout.inApp,
                );
              }}
            >
              {checkoutPlan !== null ? (
                <>
                  <Loader2 className={cn(spinnerClass, "size-4")} aria-hidden />
                  {reviewCheckout.inApp
                    ? billingCopy.switching
                    : billingCopy.openingCheckout}
                </>
              ) : reviewCheckout.inApp ? (
                billingCopy.continueInApp
              ) : (
                billingCopy.continueToPayment
              )}
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
