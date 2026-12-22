"use client";

import {
  BTCPAY_PENDING_INVOICE_STORAGE_KEY,
  buildSettingsBillingBitcoinHref,
} from "@captain/billing-shared";
import { splitPlanPriceLine } from "@captain/marketing-shared/plan-price-display-shared";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type BillingPanelTab,
  billingPanelLoadError,
  billingPanelTabPath,
  buildReviewCheckoutSummary,
  buildSaasCheckoutRequestBody,
  type CheckoutPaymentMethod,
  checkoutSuccessToastKind,
  decideStartUpgrade,
  mapCheckoutErrorMessage,
  parseBillingPanelTab,
  portalOpenErrorMessage,
  resolveBillingDisplayTab,
  resolveCheckoutRails,
  reviewCheckoutAccessStartsOn,
} from "@/components/captain/settings/saas-billing-panel-shared";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useHouseholdBillingCopy } from "@/hooks/use-household-billing-copy";
import { useHouseholdCopy } from "@/hooks/use-household-copy";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import { usePlanUpgradeRescueCopy } from "@/hooks/use-plan-upgrade-rescue-copy";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import { checkoutFailureAllowsRetry } from "@/lib/billing/checkout-outcome-shared";
import { validateCheckoutRedirectUrl } from "@/lib/billing/checkout-redirect-shared";
import { stripCheckoutResultQuery } from "@/lib/billing/checkout-return-shared";
import {
  type InAppBillingInterval,
  inAppCheckoutIntervalDecision,
  inAppPlanDisplayedPrice,
  inAppPlansIntervalToggleVisible,
  inAppPlanYearlyLines,
} from "@/lib/billing/in-app-plans-interval-shared";
import type {
  SaasBillingPanelSnapshot,
  SaasSubscriptionPlan,
} from "@/lib/billing/subscriptions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

export function useSaasBillingPanel({
  subscriptionResult,
  highlightPlanId,
  checkoutSource,
  offerSlug,
  promoCode,
  onBillingRefresh,
  onContentReadyChange,
}: {
  subscriptionResult: string | null;
  highlightPlanId: SaasSubscriptionPlan | null;
  checkoutSource: string | null;
  offerSlug: string | null;
  promoCode: string | null;
  onBillingRefresh?: () => void;
  onContentReadyChange?: (ready: boolean) => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = useLocale();
  const prefersReducedMotion = usePrefersReducedMotion();
  const billingCopy = useHouseholdBillingCopy();
  const { localizeError } = useCaptainErrorToast();
  const householdCopy = useHouseholdCopy();
  const legalHrefs = useMarketingLegalHrefs();
  const rescueCopy = usePlanUpgradeRescueCopy();
  const [panel, setPanel] = useState<SaasBillingPanelSnapshot | null>(null);
  const [billingIntervalOverride, setBillingInterval] =
    useState<InAppBillingInterval | null>(null);
  // Follow loaded subscription data until the captain explicitly picks an interval.
  const billingInterval: InAppBillingInterval =
    billingIntervalOverride ??
    (panel?.hasActiveSubscription && panel.currentInterval === "year"
      ? "year"
      : "month");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<BillingPanelTab>(() =>
    highlightPlanId ? "plans" : parseBillingPanelTab(searchParams.get("tab")),
  );
  /** Once the user picks a tab, stop forcing plans from highlightPlanId. */
  const [tabUserOverride, setTabUserOverride] = useState(false);
  const displayTab = resolveBillingDisplayTab({
    highlightPlanId,
    tabUserOverride,
    activeTab,
  });
  const [retrying, setRetrying] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<SaasSubscriptionPlan | null>(
    null,
  );
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutRecovery, setCheckoutRecovery] = useState<{
    url: string | null;
  } | null>(null);
  const checkoutInFlight = useRef(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [pendingDowngrade, setPendingDowngrade] =
    useState<SaasSubscriptionPlan | null>(null);
  const [reviewCheckout, setReviewCheckout] = useState<{
    plan: SaasSubscriptionPlan;
    rail: CheckoutPaymentMethod | "choose";
    inApp: boolean;
  } | null>(null);
  const [waitingForBitcoin, setWaitingForBitcoin] = useState(false);
  const [pendingBtcpayInvoiceId, setPendingBtcpayInvoiceId] = useState<
    string | null
  >(null);
  /** § 356 Abs. 5 BGB — collected only in purchase dialogs. */
  const [requestEarlyPerformance, setRequestEarlyPerformance] = useState(false);
  const [acknowledgeLossOfWithdrawal, setAcknowledgeLossOfWithdrawal] =
    useState(false);
  const waitingStartedAt = useRef<number | null>(null);
  const highlightHandled = useRef(false);

  useEffect(() => {
    try {
      const stored = sessionStorage
        .getItem(BTCPAY_PENDING_INVOICE_STORAGE_KEY)
        ?.trim();
      if (stored) {
        queueMicrotask(() => setPendingBtcpayInvoiceId(stored));
      }
    } catch {
      /* ignore */
    }
  }, []);
  /** Prevents toast loops while `?subscription=` stays in the URL across re-renders. */
  const subscriptionResultHandled = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const result = await captainFetchResult<{
        panel?: SaasBillingPanelSnapshot;
      }>("/api/billing/subscriptions");
      if (!result.ok) {
        setPanel(null);
        const mapped = billingPanelLoadError(result.status, result.error, {
          tempUnavailable: billingCopy.errors.tempUnavailable,
          signIn: billingCopy.errors.signIn,
        });
        if (mapped.apply) setLoadError(mapped.message);
        return;
      }
      if (!result.data.panel) {
        setPanel(null);
        return;
      }
      setPanel(result.data.panel);
      const openId = result.data.panel.openBtcpayInvoiceId?.trim() || null;
      if (!openId) {
        setPendingBtcpayInvoiceId(null);
        try {
          sessionStorage.removeItem(BTCPAY_PENDING_INVOICE_STORAGE_KEY);
        } catch {
          /* ignore */
        }
      } else {
        // Keep the invoice this tab started; do not swap in a newer renewal.
        setPendingBtcpayInvoiceId((prev) => prev ?? openId);
      }
    } catch {
      setPanel(null);
      setLoadError(billingCopy.errors.connection);
    }
  }, [
    billingCopy.errors.connection,
    billingCopy.errors.signIn,
    billingCopy.errors.tempUnavailable,
  ]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      await withBusy(
        setLoading,
        async () => {
          await load();
        },
        { shouldClear: () => !cancelled },
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    onContentReadyChange?.(!loading);
  }, [loading, onContentReadyChange]);

  useEffect(() => {
    if (!subscriptionResult) {
      subscriptionResultHandled.current = null;
      return;
    }
    if (subscriptionResult !== "success" && subscriptionResult !== "canceled") {
      return;
    }
    if (subscriptionResultHandled.current === subscriptionResult) {
      return;
    }
    subscriptionResultHandled.current = subscriptionResult;

    const params = new URLSearchParams(window.location.search);
    const btcpayWaiting = params.get("btcpay") === "waiting";

    if (subscriptionResult === "success") {
      if (btcpayWaiting) {
        // Defer so this effect only syncs external URL/query → UI (not sync setState).
        queueMicrotask(() => {
          setWaitingForBitcoin(true);
          toast.message(billingCopy.waitingForBitcoin);
        });
      } else {
        toast.success(billingCopy.toasts.paymentReceived);
      }
      void (async () => {
        await load();
        onBillingRefresh?.();
      })();
    } else {
      toast.message(billingCopy.toasts.checkoutCanceled);
    }

    // Drop the query flag so HMR / i18n / load identity changes cannot re-fire.
    let next = stripCheckoutResultQuery(window.location.href, "subscription");
    if (next) {
      next =
        stripCheckoutResultQuery(
          `${window.location.origin}${next}`,
          "btcpay",
        ) ?? next;
      router.replace(next, { scroll: false });
    }
  }, [
    billingCopy.toasts.checkoutCanceled,
    billingCopy.toasts.paymentReceived,
    billingCopy.waitingForBitcoin,
    load,
    onBillingRefresh,
    router,
    subscriptionResult,
  ]);

  // After BTCPay redirect, poll invoice status / panel until settled (cap 10 min).
  useEffect(() => {
    if (!waitingForBitcoin) return;
    if (waitingStartedAt.current == null) {
      waitingStartedAt.current = Date.now();
    }

    if (panel?.hasActiveSubscription && panel.paymentMethod === "btcpay") {
      queueMicrotask(() => {
        setWaitingForBitcoin(false);
        setPendingBtcpayInvoiceId(null);
        waitingStartedAt.current = null;
        try {
          sessionStorage.removeItem(BTCPAY_PENDING_INVOICE_STORAGE_KEY);
        } catch {
          /* ignore */
        }
        toast.success(billingCopy.bitcoinPaymentSettled);
        onBillingRefresh?.();
      });
      return;
    }

    const id = window.setInterval(() => {
      const started = waitingStartedAt.current ?? Date.now();
      if (Date.now() - started > 10 * 60 * 1000) {
        queueMicrotask(() => {
          setWaitingForBitcoin(false);
          toast.message(billingCopy.bitcoinPaymentTimeout);
        });
        return;
      }
      const invoiceId =
        pendingBtcpayInvoiceId ||
        (() => {
          try {
            return sessionStorage.getItem(BTCPAY_PENDING_INVOICE_STORAGE_KEY);
          } catch {
            return null;
          }
        })();
      if (invoiceId) {
        void (async () => {
          try {
            const result = await captainFetchResult<{
              status?: { settled?: boolean; failed?: boolean };
            }>(
              `/api/billing/btcpay/status?invoiceId=${encodeURIComponent(invoiceId)}`,
            );
            if (!result.ok) return;
            if (result.data.status?.settled) {
              await load();
              onBillingRefresh?.();
            } else if (result.data.status?.failed) {
              setWaitingForBitcoin(false);
              toast.error(billingCopy.bitcoinPaymentFailed);
            }
          } catch {
            /* ignore poll errors */
          }
        })();
      } else {
        void load();
      }
    }, 4000);
    return () => window.clearInterval(id);
  }, [
    billingCopy.bitcoinPaymentFailed,
    billingCopy.bitcoinPaymentSettled,
    billingCopy.bitcoinPaymentTimeout,
    load,
    onBillingRefresh,
    panel?.hasActiveSubscription,
    panel?.paymentMethod,
    pendingBtcpayInvoiceId,
    waitingForBitcoin,
  ]);

  useEffect(() => {
    if (!highlightPlanId || !panel || highlightHandled.current) return;
    const node = document.getElementById(`plan-card-${highlightPlanId}`);
    if (!node) return;
    highlightHandled.current = true;
    node.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "nearest",
    });
  }, [highlightPlanId, panel, prefersReducedMotion]);

  async function handleRetry() {
    await withBusy(setRetrying, async () => {
      await load();
    });
  }

  function mapCheckoutError(code: string | undefined): string {
    return mapCheckoutErrorMessage(
      code,
      {
        subscriptionSyncFailed: billingCopy.errors.subscriptionSyncFailed,
        upgradePaymentFailed: billingCopy.errors.upgradePaymentFailed,
        paymentMethodRequired: billingCopy.errors.paymentMethodRequired,
        planDowngradeMembers: billingCopy.errors.planDowngradeMembers,
        withdrawalConsentRequired: billingCopy.withdrawalConsentRequired,
        btcpayNotConfigured: billingCopy.errors.btcpayNotConfigured,
        btcpayAuthFailed: billingCopy.errors.btcpayAuthFailed,
        btcpayStripeActive: billingCopy.errors.btcpayStripeActive,
        yearlyPriceNotConfigured: billingCopy.errors.yearlyPriceNotConfigured,
        changePlan: billingCopy.errors.changePlan,
      },
      localizeError,
    );
  }

  function hasWithdrawalConsent(): boolean {
    return requestEarlyPerformance && acknowledgeLossOfWithdrawal;
  }

  function resetWithdrawalConsent() {
    setRequestEarlyPerformance(false);
    setAcknowledgeLossOfWithdrawal(false);
  }

  function setWithdrawalConsent(next: boolean) {
    setRequestEarlyPerformance(next);
    setAcknowledgeLossOfWithdrawal(next);
  }

  const showIntervalToggle = inAppPlansIntervalToggleVisible({
    stripeRailAvailable: resolveCheckoutRails(panel).stripe,
    plans: panel?.plans ?? [],
  });

  function intervalDecision(plan: SaasSubscriptionPlan) {
    const card = panel?.plans.find((item) => item.planId === plan);
    return inAppCheckoutIntervalDecision({
      toggleVisible: showIntervalToggle,
      selected: billingInterval,
      planId: plan,
      yearlyConfigured: card?.yearlyPriceConfigured === true,
      monthlyAmountMinor: card?.monthlyAmountMinor,
      yearlyAmountMinor: card?.yearlyAmountMinor,
    });
  }

  const displayedPlanPrice = useCallback(
    (plan: SaasSubscriptionPlan): string | null => {
      const card = panel?.plans.find((item) => item.planId === plan);
      if (!card) return null;
      const yearly = inAppPlanYearlyLines({
        monthlyAmountMinor: card.monthlyAmountMinor,
        yearlyAmountMinor: card.yearlyAmountMinor,
        uiLocale: locale,
        totalTemplate: billingCopy.yearlyTotal,
        equivalentTemplate: billingCopy.yearlyEquivalent,
        savingsTemplate: billingCopy.yearlySavings,
      });
      const monthly =
        splitPlanPriceLine(card.priceLabel).hero || card.priceLabel;
      return inAppPlanDisplayedPrice({
        planId: plan,
        yearlyConfigured: card.yearlyPriceConfigured === true,
        selected: billingInterval,
        toggleVisible: showIntervalToggle,
        monthlyPrice: monthly,
        yearlyTotal: yearly.total,
        yearlyEquivalent: yearly.equivalent,
        yearlySavings: yearly.savings,
        monthlyAmountMinor: card.monthlyAmountMinor,
        yearlyAmountMinor: card.yearlyAmountMinor,
      }).price;
    },
    [billingCopy, billingInterval, locale, panel, showIntervalToggle],
  );

  async function runCheckout(
    plan: SaasSubscriptionPlan,
    paymentMethod: CheckoutPaymentMethod,
    inApp: boolean,
  ) {
    if (checkoutInFlight.current || checkoutRecovery) return;
    if (!hasWithdrawalConsent()) {
      toast.error(billingCopy.withdrawalConsentRequired);
      return;
    }
    const intervalChoice = intervalDecision(plan);
    if (intervalChoice.blocked) {
      toast.error(billingCopy.errors.yearlyPriceNotConfigured);
      return;
    }
    setCheckoutError(null);
    checkoutInFlight.current = true;
    try {
      await withBusy(
        (busy) => {
          setCheckoutPlan(busy ? plan : null);
          if (!busy) setPendingDowngrade(null);
        },
        async () => {
          const result = await captainFetchResult<{
            url?: unknown;
            upgraded?: boolean;
            trialEnded?: boolean;
            paymentMethodRequired?: boolean;
            message?: string;
            invoiceId?: string;
          }>("/api/billing/subscriptions/checkout", {
            method: "POST",
            body: JSON.stringify(
              buildSaasCheckoutRequestBody({
                plan,
                paymentMethod,
                requestEarlyPerformance,
                acknowledgeLossOfWithdrawal,
                checkoutSource,
                inApp,
                offerSlug,
                promoCode,
                interval: intervalChoice.interval,
              }),
            ),
          });
          if (!result.ok) {
            const message = mapCheckoutError(result.code ?? result.error);
            setCheckoutError(message);
            if (
              !checkoutFailureAllowsRetry({
                status: result.status,
                code: result.code,
              })
            ) {
              setCheckoutRecovery({ url: null });
            }
            toast.error(message);
            return;
          }
          const data = result.data;
          function redirectToCheckout(value: unknown) {
            const url = validateCheckoutRedirectUrl(value, {
              paymentMethod,
              appOrigin: window.location.origin,
              trustedBtcpayOrigin: panel?.btcpayCheckoutOrigin,
            });
            if (!url) {
              setCheckoutError(billingCopy.errors.startCheckout);
              setCheckoutRecovery({ url: null });
              toast.error(billingCopy.errors.startCheckout);
              return;
            }
            setCheckoutRecovery({ url });
            window.location.href = url;
          }
          if (data.paymentMethodRequired) {
            toast.message(billingCopy.toasts.addCardToUpgrade);
            redirectToCheckout(data.url);
            return;
          }
          if (data.upgraded) {
            setReviewCheckout(null);
            const toastKind = checkoutSuccessToastKind({
              currentPlanId: panel?.currentPlanId,
              targetPlan: plan,
              trialEnded: data.trialEnded,
            });
            toast.success(
              toastKind === "planChanged"
                ? billingCopy.toasts.planChanged
                : toastKind === "planUpgradedTrialEnded"
                  ? billingCopy.toasts.planUpgradedTrialEnded
                  : billingCopy.toasts.planUpgraded,
            );
            await load();
            onBillingRefresh?.();
            return;
          }
          if (paymentMethod === "btcpay" && data.invoiceId) {
            const href = validateCheckoutRedirectUrl(
              buildSettingsBillingBitcoinHref(data.invoiceId),
              { paymentMethod, appOrigin: window.location.origin },
            );
            if (!href) {
              setCheckoutError(billingCopy.errors.startCheckout);
              setCheckoutRecovery({ url: null });
              return;
            }
            try {
              sessionStorage.setItem(
                BTCPAY_PENDING_INVOICE_STORAGE_KEY,
                data.invoiceId,
              );
            } catch {
              /* ignore */
            }
            setPendingBtcpayInvoiceId(data.invoiceId);
            setReviewCheckout(null);
            router.push(href);
            return;
          }
          if (paymentMethod === "btcpay" || !inApp) {
            redirectToCheckout(data.url);
          }
        },
      );
    } catch {
      setCheckoutError(billingCopy.checkoutConnectionError);
      setCheckoutRecovery((existing) => existing ?? { url: null });
      toast.error(billingCopy.checkoutConnectionError);
    } finally {
      checkoutInFlight.current = false;
    }
  }

  function startUpgrade(
    plan: SaasSubscriptionPlan,
    inApp: boolean,
    options?: { confirmedDowngrade?: boolean },
  ) {
    const intervalChoice = intervalDecision(plan);
    if (intervalChoice.blocked) {
      toast.error(billingCopy.errors.yearlyPriceNotConfigured);
      return;
    }
    const decision = decideStartUpgrade({
      plan,
      inApp,
      confirmedDowngrade: options?.confirmedDowngrade,
      interval: intervalChoice.interval,
      panel,
    });
    if (decision.action === "ignore") return;
    if (decision.action === "confirm-downgrade") {
      setPendingDowngrade(plan);
      return;
    }
    if (decision.action === "unavailable") {
      toast.error(billingCopy.errors.startCheckout);
      return;
    }
    setCheckoutError(null);
    setCheckoutRecovery(null);
    resetWithdrawalConsent();
    setReviewCheckout(decision.review);
  }

  async function openPortal() {
    await withBusy(setPortalLoading, async () => {
      const result = await captainFetchResult<{ url?: unknown }>(
        "/api/billing/subscriptions/portal",
        { method: "POST" },
      );
      const url = result.ok
        ? validateCheckoutRedirectUrl(result.data?.url, {
            paymentMethod: "stripe",
            appOrigin: window.location.origin,
          })
        : null;
      if (!result.ok || !url) {
        const err = !result.ok ? (result.code ?? result.error) : undefined;
        toast.error(
          portalOpenErrorMessage(err, {
            portalNoCustomer: billingCopy.errors.portalNoCustomer,
            portalCustomerMissing: billingCopy.errors.portalCustomerMissing,
            portalNotConfigured: billingCopy.errors.portalNotConfigured,
            portalUnavailable: billingCopy.errors.portalUnavailable,
            tempUnavailable: billingCopy.errors.tempUnavailable,
            openPortal: billingCopy.errors.openPortal,
          }),
        );
        return;
      }
      window.location.href = url;
    });
  }

  function handleReviewOpenChange(open: boolean) {
    if (!open && !checkoutInFlight.current) {
      setCheckoutError(null);
      setCheckoutRecovery(null);
      setReviewCheckout(null);
      resetWithdrawalConsent();
    }
  }

  const selectTab = useCallback(
    (tab: BillingPanelTab) => {
      setTabUserOverride(true);
      setActiveTab(tab);
      router.replace(billingPanelTabPath(searchParams.toString(), tab), {
        scroll: false,
      });
    },
    [router, searchParams],
  );

  const tabOptions = useMemo(
    () => [
      { value: "plans" as const, label: billingCopy.plansHeading },
      { value: "usage" as const, label: billingCopy.usageTab },
    ],
    [billingCopy.plansHeading, billingCopy.usageTab],
  );

  const reviewSummary = useMemo(() => {
    if (!reviewCheckout || !panel) return null;
    return buildReviewCheckoutSummary({
      review: reviewCheckout,
      panel,
      locale,
      accessStartsOn: reviewCheckoutAccessStartsOn(),
      copy: {
        planLabel: billingCopy.planLabel,
        formatReviewDate: billingCopy.formatReviewDate,
        reviewStarts: billingCopy.reviewStarts,
        reviewStartsThenBilled: billingCopy.reviewStartsThenBilled,
        reviewStartsOnPayment: billingCopy.reviewStartsOnPayment,
        reviewBody: billingCopy.reviewBody,
        reviewBodySignupTrial: billingCopy.reviewBodySignupTrial,
        reviewBodyInApp: billingCopy.reviewBodyInApp,
        reviewBodyInAppDowngrade: billingCopy.reviewBodyInAppDowngrade,
        reviewBodyInAppEndsTrial: billingCopy.reviewBodyInAppEndsTrial,
      },
      priceOverride: displayedPlanPrice(reviewCheckout.plan),
    });
  }, [reviewCheckout, panel, locale, billingCopy, displayedPlanPrice]);

  const cancelPendingEnd =
    panel?.cancelAtPeriodEnd && panel.currentPeriodEnd
      ? billingCopy.formatRenewalDate(panel.currentPeriodEnd)
      : null;

  const spinnerClass = cn(
    "size-5 shrink-0",
    !prefersReducedMotion && "animate-spin",
  );

  return {
    panel,
    loadError,
    loading,
    retrying,
    displayTab,
    checkoutPlan,
    portalLoading,
    pendingDowngrade,
    setPendingDowngrade,
    reviewCheckout,
    reviewSummary,
    checkoutError,
    checkoutRecovery,
    waitingForBitcoin,
    pendingBtcpayInvoiceId,
    withdrawalConsented: hasWithdrawalConsent(),
    setWithdrawalConsent,
    handleReviewOpenChange,
    spinnerClass,
    tabOptions,
    selectTab,
    cancelPendingEnd,
    promo: promoCode?.trim() || null,
    prefersReducedMotion,
    locale,
    billingCopy,
    billingInterval,
    setBillingInterval,
    showIntervalToggle,
    householdCopy,
    legalHrefs,
    rescueCopy,
    handleRetry,
    startUpgrade,
    runCheckout,
    openPortal,
    load,
  };
}
