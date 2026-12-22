"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import type { BillingUsagePolicyKind } from "@/lib/billing/subscriptions-shared";
import { formatAiCreditsResetDate } from "@/lib/captain/ai/ai-monthly-credits-shared";
import { formatDateMedium } from "@/lib/captain/core/formatters";
import type { PlanId, QuotaKey } from "@/lib/entitlements/catalog-shared";
import {
  householdPlanLabelKey,
  type PlanHighlightKey,
  planHighlightKeys,
} from "@/lib/household/household-billing-copy-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export function useHouseholdBillingCopy() {
  const t = useTranslations("household.billing");
  const formatLocale = useFormatLocale();

  const planLabel = useCallback(
    (planId: PlanId) => {
      const key = householdPlanLabelKey(planId);
      return key ? t(`plans.${key}`) : planId;
    },
    [t],
  );

  const metricLabel = useCallback(
    (key: QuotaKey) => t(`metrics.${key}` as `metrics.${QuotaKey}`),
    [t],
  );

  const highlightLine = useCallback(
    (key: PlanHighlightKey, params?: { count?: number }) => {
      if (params?.count != null) {
        return formatMessage(t.raw(`highlights.${key}`), {
          count: params.count,
        });
      }
      return t(`highlights.${key}`);
    },
    [t],
  );

  const planHighlights = useCallback(
    (planId: PlanId) =>
      planHighlightKeys(planId).map((item) =>
        highlightLine(item.key, item.params),
      ),
    [highlightLine],
  );

  const subscriptionStatusLabel = useCallback(
    (status: string) => {
      const known = [
        "active",
        "past_due",
        "canceled",
        "trialing",
        "trial",
        "incomplete",
        "incomplete_expired",
        "unpaid",
        "paused",
      ] as const;
      if (known.includes(status as (typeof known)[number])) {
        return t(
          `subscriptionStatuses.${status}` as `subscriptionStatuses.${(typeof known)[number]}`,
        );
      }
      return status.replaceAll("_", " ");
    },
    [t],
  );

  const formatRenewalDate = useCallback(
    (iso: string) => {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return iso;
      return date.toLocaleDateString(formatLocale, { dateStyle: "medium" });
    },
    [formatLocale],
  );

  const formatReviewDate = useCallback(
    (ymd: string) => formatDateMedium(ymd, formatLocale),
    [formatLocale],
  );

  const compedDescription = useCallback(
    (input: {
      planLabel: string;
      compedUntilLabel: string | null;
      compedNote: string | null;
    }) => {
      const note = input.compedNote ? ` ${input.compedNote}` : "";
      if (input.compedUntilLabel) {
        return formatMessage(t.raw("descriptions.compedWithEnd"), {
          plan: input.planLabel,
          until: input.compedUntilLabel,
          note,
        });
      }
      return formatMessage(t.raw("descriptions.compedNoEnd"), {
        plan: input.planLabel,
        note,
      });
    },
    [t],
  );

  const signupTrialDescription = useCallback(
    (input: { untilLabel: string | null }) => {
      if (input.untilLabel) {
        return formatMessage(t.raw("descriptions.signupTrial"), {
          until: input.untilLabel,
        });
      }
      return t("policy.signup_trial");
    },
    [t],
  );

  /** AI metric caption: remaining + reset date; Family marks the shared pool. */
  const aiUsageNote = useCallback(
    (input: {
      scope: "household" | "user";
      remaining: number;
      resetsAt: string;
    }) =>
      formatMessage(
        t.raw(
          input.scope === "household"
            ? "quota.aiNoteHousehold"
            : "quota.aiNoteUser",
        ),
        {
          remaining: String(input.remaining),
          date: formatAiCreditsResetDate(input.resetsAt, formatLocale),
        },
      ),
    [t, formatLocale],
  );

  const quotaUsageLabel = useCallback(
    (_label: string, used: number, limit: number, unlimited: boolean) => {
      if (unlimited) {
        return formatMessage(t.raw("quota.usedUnlimited"), { used });
      }
      return formatMessage(t.raw("quota.usedOf"), { used, limit });
    },
    [t],
  );

  return useMemo(
    () => ({
      planLabel,
      metricLabel,
      planHighlights,
      subscriptionStatusLabel,
      formatRenewalDate,
      formatReviewDate,
      compedDescription,
      signupTrialDescription,
      quotaUsageLabel,
      aiUsageNote,
      loading: t("loading"),
      unavailable: t("unavailable"),
      title: t("title"),
      usageTab: t("usageTab"),
      planBadge: (plan: string) => formatMessage(t.raw("planBadge"), { plan }),
      complimentary: t("complimentary"),
      trialBadge: t("trialBadge"),
      keepPro: t("keepPro"),
      promoBannerTitle: t("promoBannerTitle"),
      promoBannerBody: (code: string) =>
        formatMessage(t.raw("promoBannerBody"), { code }),
      descriptions: {
        free: t("descriptions.free"),
        freeAfterTrial: t("descriptions.freeAfterTrial"),
      },
      usagePolicy: (
        kind: Exclude<
          BillingUsagePolicyKind,
          "free" | "comped" | "signup_trial"
        >,
      ) => t(`policy.${kind}`),
      subscriptionStatus: t("subscriptionStatus"),
      renews: (date: string) => formatMessage(t.raw("renews"), { date }),
      ends: (date: string) => formatMessage(t.raw("ends"), { date }),
      endsOn: (date: string) => formatMessage(t.raw("endsOn"), { date }),
      cancelPendingNotice: (date: string) =>
        formatMessage(t.raw("cancelPendingNotice"), { date }),
      reviewCancelPending: (plan: string, date: string) =>
        formatMessage(t.raw("reviewCancelPending"), { plan, date }),
      resumeSubscription: t("resumeSubscription"),
      resuming: t("resuming"),
      resumeSuccess: t("resumeSuccess"),
      resumeOwnerOnly: t("resumeOwnerOnly"),
      metricsEmpty: t("metricsEmpty"),
      metricsLoading: t("metricsLoading"),
      metricsLoadError: t("metricsLoadError"),
      metricsRetry: t("metricsRetry"),
      manageBilling: t("manageBilling"),
      nextPayment: (input: { amount: string; date: string; method: string }) =>
        formatMessage(t.raw("nextPayment"), input),
      cancelContractsHere: t("cancelContractsHere"),
      stayOnFree: t("stayOnFree"),
      staySwitchSolo: t("staySwitchSolo"),
      paymentFailedTitle: t("paymentFailedTitle"),
      paymentFailedBody: t("paymentFailedBody"),
      openingPortal: t("openingPortal"),
      portalCompedNote: t("portalCompedNote"),
      ownerOnlyNote: t("ownerOnlyNote"),
      inheritedSeat: (owner: string, role: string) =>
        formatMessage(t.raw("inheritedSeat"), { owner, role }),
      tablistAria: t("tablistAria"),
      plansHeading: t("plansHeading"),
      comparePlans: t("comparePlans"),
      comparePlansAria: t("comparePlansAria"),
      current: t("current"),
      intervalMonthly: t("intervalMonthly"),
      intervalYearly: t("intervalYearly"),
      intervalGroupAria: t("intervalGroupAria"),
      planValue: {
        freeJob: t("planValue.freeJob"),
        freeDescription: t("planValue.freeDescription"),
        soloDescription: t("planValue.soloDescription"),
        familyDescription: t("planValue.familyDescription"),
        monthlyPeriod: t("planValue.monthlyPeriod"),
        yearlySave: t.raw("planValue.yearlySave") as string,
        bankLimited: t("planValue.bankLimited"),
        limited: t("planValue.limited"),
        free: t.raw("planValue.free") as string[],
        solo: t.raw("planValue.solo") as string[],
        family: t.raw("planValue.family") as string[],
      },
      soloEyebrow: t("soloEyebrow"),
      yearlyTotal: t.raw("yearlyTotal"),
      yearlyEquivalent: t.raw("yearlyEquivalent"),
      yearlySavings: t.raw("yearlySavings"),
      yearlyUnavailable: t("yearlyUnavailable"),
      yearlyCardOnly: t("yearlyCardOnly"),
      currentPlan: t("currentPlan"),
      brokerCsv: t("brokerCsv"),
      aiCreditsFree: t("aiCreditsFree"),
      aiCreditsSolo: t("aiCreditsSolo"),
      aiCreditsFamily: t("aiCreditsFamily"),
      aiCreditsNote: t("aiCreditsNote"),
      upgradePro: t("upgradePro"),
      upgradeFamily: t("upgradeFamily"),
      switchPro: t("switchPro"),
      switchFamily: t("switchFamily"),
      upgrading: t("upgrading"),
      switching: t("switching"),
      openingCheckout: t("openingCheckout"),
      reviewTitle: t("reviewTitle"),
      reviewBody: (plan: string) =>
        formatMessage(t.raw("reviewBody"), { plan }),
      signupTrialPayNow: t("signupTrialPayNow"),
      reviewBodySignupTrial: (plan: string) =>
        formatMessage(t.raw("reviewBodySignupTrial"), { plan }),
      checkoutConnectionError: t("checkoutConnectionError"),
      checkoutRedirectHelp: t("checkoutRedirectHelp"),
      checkoutStatusUnknown: t("checkoutStatusUnknown"),
      checkoutCheckStatus: t("checkoutCheckStatus"),
      reviewBodyInApp: (plan: string) =>
        formatMessage(t.raw("reviewBodyInApp"), { plan }),
      reviewBodyInAppEndsTrial: (plan: string) =>
        formatMessage(t.raw("reviewBodyInAppEndsTrial"), { plan }),
      reviewBodyInAppDowngrade: (plan: string) =>
        formatMessage(t.raw("reviewBodyInAppDowngrade"), { plan }),
      reviewPlanMeta: (plan: string, price: string) =>
        formatMessage(t.raw("reviewPlanMeta"), { plan, price }),
      reviewStarts: (date: string) =>
        formatMessage(t.raw("reviewStarts"), { date }),
      reviewStartsThenBilled: (date: string, billedFrom: string) =>
        formatMessage(t.raw("reviewStartsThenBilled"), { date, billedFrom }),
      reviewStartsOnPayment: (date: string) =>
        formatMessage(t.raw("reviewStartsOnPayment"), { date }),
      reviewBilledFrom: (date: string) =>
        formatMessage(t.raw("reviewBilledFrom"), { date }),
      continueToPayment: t("continueToPayment"),
      continueInApp: t("continueInApp"),
      payWithCard: t("payWithCard"),
      payWithCardHint: t("payWithCardHint"),
      payWithBitcoin: t("payWithBitcoin"),
      payWithBitcoinHint: t("payWithBitcoinHint"),
      bitcoinHelpLearn: t("bitcoinHelpLearn"),
      bitcoinHelpAria: t("bitcoinHelpAria"),
      waitingForBitcoin: t("waitingForBitcoin"),
      waitingForBitcoinBody: t("waitingForBitcoinBody"),
      payBitcoinBack: t("payBitcoinBack"),
      payBitcoinResume: t("payBitcoinResume"),
      payBitcoinBody: t("payBitcoinBody"),
      payBitcoinLightning: t("payBitcoinLightning"),
      payBitcoinOnchain: t("payBitcoinOnchain"),
      payBitcoinPayInWallet: t("payBitcoinPayInWallet"),
      payBitcoinCopyAddress: t("payBitcoinCopyAddress"),
      payBitcoinCopyInvoice: t("payBitcoinCopyInvoice"),
      payBitcoinCopied: t("payBitcoinCopied"),
      payBitcoinCopyFailed: t("payBitcoinCopyFailed"),
      payBitcoinAddressLabel: t("payBitcoinAddressLabel"),
      payBitcoinInvoiceLabel: t("payBitcoinInvoiceLabel"),
      payBitcoinHostedFallback: t("payBitcoinHostedFallback"),
      payBitcoinHostedFallbackHint: t("payBitcoinHostedFallbackHint"),
      payBitcoinMissingInvoice: t("payBitcoinMissingInvoice"),
      payBitcoinLoadError: t("payBitcoinLoadError"),
      payBitcoinProcessing: t("payBitcoinProcessing"),
      payBitcoinSettledCta: t("payBitcoinSettledCta"),
      bitcoinPaymentFailed: t("bitcoinPaymentFailed"),
      bitcoinPaymentSettled: t("bitcoinPaymentSettled"),
      bitcoinPaymentTimeout: t("bitcoinPaymentTimeout"),
      paymentRail: t("paymentRail"),
      paymentRailBitcoin: t("paymentRailBitcoin"),
      paymentRailCard: t("paymentRailCard"),
      paymentMethodCancel: t("paymentMethodCancel"),
      legalTermsLink: t("legalTermsLink"),
      legalPrivacyLink: t("legalPrivacyLink"),
      legalLinksNewTabHint: t("legalLinksNewTabHint"),
      withdrawalConsentCombined: t.raw("withdrawalConsentCombined"),
      withdrawalConsentRequired: t("withdrawalConsentRequired"),
      portalBitcoinNote: t("portalBitcoinNote"),
      downgradeConfirmTitle: t("downgradeConfirmTitle"),
      downgradeConfirmBody: t("downgradeConfirmBody"),
      downgradeConfirmBodyBitcoin: t("downgradeConfirmBodyBitcoin"),
      downgradeConfirmCancel: t("downgradeConfirmCancel"),
      changePlanUpgradeNote: t("changePlanUpgradeNote"),
      changePlanUpgradeNoteTrial: t("changePlanUpgradeNoteTrial"),
      changePlanDowngradeNote: t("changePlanDowngradeNote"),
      changePlanBitcoinNote: t("changePlanBitcoinNote"),
      changePlanHelpLearn: t("changePlanHelpLearn"),
      changePlanHelpAria: t("changePlanHelpAria"),
      stripeEnvNote: (envVar: string) =>
        formatMessage(t.raw("stripeEnvNote"), { envVar }),
      retry: t("retry"),
      retrying: t("retrying"),
      quota: {
        unlimited: t("quota.unlimited"),
        unlimitedSr: t("quota.unlimitedSr"),
      },
      plans: {
        freeForever: t("plans.freeForever"),
      },
      errors: {
        tempUnavailable: t("errors.tempUnavailable"),
        signIn: t("errors.signIn"),
        connection: t("errors.connection"),
        changePlan: t("errors.changePlan"),
        planDowngradeMembers: t("errors.planDowngradeMembers"),
        startCheckout: t("errors.startCheckout"),
        yearlyPriceNotConfigured: t("errors.yearlyPriceNotConfigured"),
        openPortal: t("errors.openPortal"),
        subscriptionSyncFailed: t("errors.subscriptionSyncFailed"),
        upgradePaymentFailed: t("errors.upgradePaymentFailed"),
        paymentMethodRequired: t("errors.paymentMethodRequired"),
        portalNoCustomer: t("errors.portalNoCustomer"),
        portalCustomerMissing: t("errors.portalCustomerMissing"),
        portalNotConfigured: t("errors.portalNotConfigured"),
        portalUnavailable: t("errors.portalUnavailable"),
        btcpayNotConfigured: t("errors.btcpayNotConfigured"),
        btcpayAuthFailed: t("errors.btcpayAuthFailed"),
        btcpayStripeActive: t("errors.btcpayStripeActive"),
        resume: t("errors.resume"),
      },
      toasts: {
        paymentReceived: t("toasts.paymentReceived"),
        checkoutCanceled: t("toasts.checkoutCanceled"),
        planUpgraded: t("toasts.planUpgraded"),
        planUpgradedTrialEnded: t("toasts.planUpgradedTrialEnded"),
        addCardToUpgrade: t("toasts.addCardToUpgrade"),
        planChanged: t("toasts.planChanged"),
      },
    }),
    [
      aiUsageNote,
      compedDescription,
      signupTrialDescription,
      formatRenewalDate,
      formatReviewDate,
      metricLabel,
      planHighlights,
      planLabel,
      quotaUsageLabel,
      subscriptionStatusLabel,
      t,
    ],
  );
}

export type HouseholdBillingCopy = ReturnType<typeof useHouseholdBillingCopy>;
