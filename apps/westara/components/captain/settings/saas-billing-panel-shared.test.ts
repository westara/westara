import { getSharedPlanCardContent } from "@captain/marketing-shared/plan-card-shared";
import { describe, expect, it } from "vitest";

import { resolveSaasPlanCardPriceLabel } from "@/lib/billing/plan-card-price-shared";
import type {
  SaasBillingPanelSnapshot,
  SaasPlanCard,
} from "@/lib/billing/subscriptions-shared";

import {
  aiQuotaNoteArgs,
  billingPanelLoadError,
  billingPanelTabPath,
  billingPaymentRailKind,
  billingPortalDisabled,
  billingPortalNoteKind,
  billingStripeModeUnset,
  billingUsagePeriodText,
  buildReviewCheckoutSummary,
  buildSaasCheckoutRequestBody,
  buildSaasPlanTierCardModel,
  type CheckoutErrorMessages,
  checkoutSuccessToastKind,
  decideStartUpgrade,
  mapCheckoutErrorMessage,
  parseBillingPanelTab,
  planBadgeIsMutedFree,
  portalOpenErrorMessage,
  resolveBillingDisplayTab,
  resolveCheckoutRails,
  resolveUsagePolicyText,
  reviewCheckoutAccessStartsOn,
  reviewCheckoutStartLine,
  showFreeTrialNudge,
  usagePercent,
} from "./saas-billing-panel-shared";

const errors: CheckoutErrorMessages = {
  subscriptionSyncFailed: "sync",
  upgradePaymentFailed: "pay",
  paymentMethodRequired: "method",
  planDowngradeMembers: "members",
  withdrawalConsentRequired: "consent",
  btcpayNotConfigured: "btc-config",
  btcpayAuthFailed: "btc-auth",
  btcpayStripeActive: "btc-stripe",
  yearlyPriceNotConfigured: "yearly",
  changePlan: "change",
};

function snapshot(
  overrides: Partial<SaasBillingPanelSnapshot> = {},
): SaasBillingPanelSnapshot {
  return {
    subscriptionsEnabled: true,
    stripeConfigured: true,
    btcpayConfigured: true,
    isOwner: true,
    householdId: "hh",
    currentPlanId: "saas_free",
    subscriptionStatus: null,
    currentPeriodEnd: null,
    trialDays: 14,
    hasStripeCustomer: false,
    hasActiveSubscription: false,
    paymentMethod: null,
    openBtcpayInvoiceId: null,
    isComped: false,
    compedUntil: null,
    compedUntilLabel: null,
    compedNote: null,
    isSignupTrial: false,
    signupTrialEndsAt: null,
    signupTrialEndsAtLabel: null,
    signupTrialDaysRemaining: null,
    signupTrialConsumed: false,
    plans: [],
    inheritedSeat: null,
    nextPayment: null,
    ...overrides,
  };
}

function planCard(overrides: Partial<SaasPlanCard> = {}): SaasPlanCard {
  return {
    planId: "saas_pro",
    label: "Solo",
    priceLabel: "snapshot",
    highlights: [],
    isCurrent: false,
    canUpgrade: true,
    canCheckoutUpgrade: true,
    canInAppUpgrade: false,
    canInAppDowngrade: false,
    trialDays: 14,
    ...overrides,
  };
}

const reviewCopy = {
  planLabel: (plan: "saas_pro" | "saas_family") => `fallback:${plan}`,
  formatReviewDate: (ymd: string) => `d:${ymd}`,
  reviewStarts: (date: string) => `starts:${date}`,
  reviewStartsThenBilled: (date: string, billedFrom: string) =>
    `then:${date}|${billedFrom}`,
  reviewStartsOnPayment: (date: string) => `pay:${date}`,
  reviewBody: (planLabel: string) => `body:${planLabel}`,
  reviewBodySignupTrial: (planLabel: string) => `signup:${planLabel}`,
  reviewBodyInApp: (planLabel: string) => `inapp:${planLabel}`,
  reviewBodyInAppDowngrade: (planLabel: string) => `down:${planLabel}`,
  reviewBodyInAppEndsTrial: (planLabel: string) => `end:${planLabel}`,
};

describe("billing panel tabs", () => {
  it("parses the usage tab and treats anything else as plans", () => {
    expect(parseBillingPanelTab("usage")).toBe("usage");
    expect(parseBillingPanelTab("plans")).toBe("plans");
    expect(parseBillingPanelTab("USAGE")).toBe("plans");
    expect(parseBillingPanelTab(null)).toBe("plans");
  });

  it("keeps a highlighted plan on Tarife until the captain picks a tab", () => {
    expect(
      resolveBillingDisplayTab({
        highlightPlanId: "saas_pro",
        tabUserOverride: false,
        activeTab: "usage",
      }),
    ).toBe("plans");
    expect(
      resolveBillingDisplayTab({
        highlightPlanId: "saas_pro",
        tabUserOverride: true,
        activeTab: "usage",
      }),
    ).toBe("usage");
    expect(
      resolveBillingDisplayTab({
        highlightPlanId: null,
        tabUserOverride: false,
        activeTab: "usage",
      }),
    ).toBe("usage");
  });

  it("writes the tab query without dropping other params", () => {
    expect(billingPanelTabPath("", "plans")).toBe("/settings/billing");
    expect(billingPanelTabPath("foo=1&tab=usage", "plans")).toBe(
      "/settings/billing?foo=1",
    );
    expect(billingPanelTabPath("foo=1", "usage")).toBe(
      "/settings/billing?foo=1&tab=usage",
    );
  });
});

describe("review checkout start line", () => {
  const formatDate = (ymd: string) => `d:${ymd}`;
  const line = {
    formatDate,
    starts: (date: string) => `starts:${date}`,
    startsThenBilled: (date: string, billedFrom: string) =>
      `then:${date}|${billedFrom}`,
    startsOnPayment: (date: string) => `pay:${date}`,
  };

  it("prefers on-payment copy over a billed-from date", () => {
    expect(
      reviewCheckoutStartLine({
        accessStartsOn: "2026-10-26",
        billedFrom: "2026-11-09",
        onPayment: true,
        ...line,
      }),
    ).toBe("pay:d:2026-10-26");
  });

  it("mentions the first charge when access and billing differ", () => {
    expect(
      reviewCheckoutStartLine({
        accessStartsOn: "2026-10-26",
        billedFrom: "2026-11-09",
        onPayment: false,
        ...line,
      }),
    ).toBe("then:d:2026-10-26|d:2026-11-09");
  });

  it("names only the start day when billing is immediate", () => {
    expect(
      reviewCheckoutStartLine({
        accessStartsOn: "2026-10-26",
        billedFrom: null,
        onPayment: false,
        ...line,
      }),
    ).toBe("starts:d:2026-10-26");
  });
});

describe("usage percent", () => {
  it("treats unlimited and non-positive limits as empty", () => {
    expect(usagePercent(4, -1)).toBe(0);
    expect(usagePercent(4, 0)).toBe(0);
  });

  it("rounds and caps at 100", () => {
    expect(usagePercent(1, 3)).toBe(33);
    expect(usagePercent(2, 3)).toBe(67);
    expect(usagePercent(150, 100)).toBe(100);
  });
});

describe("checkout rails and upgrade decision", () => {
  it("locks an active subscription to its rail", () => {
    expect(resolveCheckoutRails(null)).toEqual({
      stripe: false,
      btcpay: false,
    });
    expect(
      resolveCheckoutRails(
        snapshot({
          hasActiveSubscription: true,
          paymentMethod: "stripe",
          btcpayConfigured: true,
        }),
      ),
    ).toEqual({ stripe: true, btcpay: false });
    expect(
      resolveCheckoutRails(
        snapshot({
          hasActiveSubscription: true,
          paymentMethod: "btcpay",
          btcpayConfigured: false,
        }),
      ),
    ).toEqual({ stripe: false, btcpay: false });
    expect(
      resolveCheckoutRails(
        snapshot({ stripeConfigured: true, btcpayConfigured: false }),
      ),
    ).toEqual({ stripe: true, btcpay: false });
  });

  it("hides Family checkout for an inherited seat", () => {
    expect(
      decideStartUpgrade({
        plan: "saas_family",
        inApp: false,
        panel: snapshot({
          inheritedSeat: {
            ownerName: "Ada",
            role: "member",
            householdName: "Ada",
          },
        }),
      }).action,
    ).toBe("ignore");
  });

  it("asks before an in-app Family to Solo step", () => {
    const panel = snapshot({
      currentPlanId: "saas_family",
      hasActiveSubscription: true,
      paymentMethod: "stripe",
    });
    expect(
      decideStartUpgrade({ plan: "saas_pro", inApp: true, panel }).action,
    ).toBe("confirm-downgrade");
    expect(
      decideStartUpgrade({
        plan: "saas_pro",
        inApp: true,
        confirmedDowngrade: true,
        panel,
      }),
    ).toEqual({
      action: "review",
      review: { plan: "saas_pro", rail: "stripe", inApp: true },
    });
  });

  it("lets a new captain choose a rail, and keeps an in-app card switch on Stripe", () => {
    const open = snapshot({
      stripeConfigured: true,
      btcpayConfigured: true,
      paymentMethod: "stripe",
      hasActiveSubscription: false,
    });
    expect(
      decideStartUpgrade({ plan: "saas_pro", inApp: false, panel: open }),
    ).toEqual({
      action: "review",
      review: { plan: "saas_pro", rail: "choose", inApp: false },
    });
    expect(
      decideStartUpgrade({ plan: "saas_pro", inApp: true, panel: open }),
    ).toEqual({
      action: "review",
      review: { plan: "saas_pro", rail: "stripe", inApp: true },
    });
  });

  it("opens Bitcoin only, or reports checkout unavailable", () => {
    expect(
      decideStartUpgrade({
        plan: "saas_family",
        inApp: false,
        panel: snapshot({
          stripeConfigured: false,
          btcpayConfigured: true,
        }),
      }),
    ).toEqual({
      action: "review",
      review: { plan: "saas_family", rail: "btcpay", inApp: false },
    });
    expect(
      decideStartUpgrade({
        plan: "saas_pro",
        inApp: false,
        panel: snapshot({ stripeConfigured: false, btcpayConfigured: false }),
      }).action,
    ).toBe("unavailable");
  });

  it("keeps the entitlement plan and closes Stripe when mode is unset", () => {
    const panel = snapshot({
      stripeMode: null,
      stripeConfigured: true,
      currentPlanId: "saas_pro",
      hasActiveSubscription: true,
      paymentMethod: "stripe",
      btcpayConfigured: true,
      isOwner: true,
    });
    expect(billingStripeModeUnset(panel)).toBe(true);
    expect(panel.currentPlanId).toBe("saas_pro");
    expect(resolveCheckoutRails(panel)).toEqual({
      stripe: false,
      btcpay: false,
    });
    expect(
      decideStartUpgrade({ plan: "saas_family", inApp: true, panel }).action,
    ).toBe("unavailable");
    expect(showFreeTrialNudge(snapshot({ stripeMode: null }))).toBe(false);
    expect(
      billingPortalDisabled({
        isOwner: true,
        subscriptionsEnabled: true,
        stripeConfigured: true,
        stripeMode: null,
        isComped: false,
        isSignupTrial: false,
        portalLoading: false,
        busyPlan: false,
      }),
    ).toBe(true);
    expect(
      buildSaasPlanTierCardModel({
        planCard: planCard({
          canCheckoutUpgrade: true,
          canInAppUpgrade: true,
        }),
        panel,
        locale: "en",
        highlightPlanId: null,
        checkoutPlan: null,
        planLabel: (id) => id,
        planHighlights: () => [],
      }).showUpgradeCta,
    ).toBe(false);
  });

  it("closes Bitcoin when Stripe mode is unset", () => {
    const panel = snapshot({
      stripeMode: null,
      stripeConfigured: false,
      btcpayConfigured: true,
      hasActiveSubscription: false,
    });
    expect(resolveCheckoutRails(panel)).toEqual({
      stripe: false,
      btcpay: false,
    });
    expect(
      decideStartUpgrade({ plan: "saas_pro", inApp: false, panel }).action,
    ).toBe("unavailable");
  });

  it("keeps a yearly choice on the card rail", () => {
    expect(
      decideStartUpgrade({
        plan: "saas_pro",
        inApp: false,
        interval: "year",
        panel: snapshot({
          stripeConfigured: true,
          btcpayConfigured: true,
        }),
      }),
    ).toEqual({
      action: "review",
      review: { plan: "saas_pro", rail: "stripe", inApp: false },
    });
    expect(
      decideStartUpgrade({
        plan: "saas_pro",
        inApp: false,
        interval: "year",
        panel: snapshot({
          stripeConfigured: false,
          btcpayConfigured: true,
        }),
      }).action,
    ).toBe("unavailable");
  });
});

describe("checkout request and errors", () => {
  it("sends offer and promo only on a new Stripe checkout", () => {
    expect(
      buildSaasCheckoutRequestBody({
        plan: "saas_pro",
        paymentMethod: "stripe",
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
        checkoutSource: "  usage_tab ",
        inApp: false,
        offerSlug: " founder ",
        promoCode: " EARLY ",
      }),
    ).toEqual({
      plan: "saas_pro",
      paymentMethod: "stripe",
      requestEarlyPerformance: true,
      acknowledgeLossOfWithdrawal: true,
      source: "usage_tab",
      offer: "founder",
      promo: "EARLY",
    });
    expect(
      buildSaasCheckoutRequestBody({
        plan: "saas_pro",
        paymentMethod: "btcpay",
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
        checkoutSource: " ",
        inApp: false,
        offerSlug: "founder",
        promoCode: "EARLY",
      }),
    ).toEqual({
      plan: "saas_pro",
      paymentMethod: "btcpay",
      requestEarlyPerformance: true,
      acknowledgeLossOfWithdrawal: true,
    });
    expect(
      buildSaasCheckoutRequestBody({
        plan: "saas_family",
        paymentMethod: "stripe",
        requestEarlyPerformance: false,
        acknowledgeLossOfWithdrawal: false,
        checkoutSource: null,
        inApp: true,
        offerSlug: "founder",
        promoCode: "EARLY",
      }).offer,
    ).toBeUndefined();
  });

  it("passes interval year on Stripe checkout and never on Bitcoin", () => {
    expect(
      buildSaasCheckoutRequestBody({
        plan: "saas_pro",
        paymentMethod: "stripe",
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
        checkoutSource: null,
        inApp: false,
        offerSlug: null,
        promoCode: null,
        interval: "year",
      }).interval,
    ).toBe("year");
    expect(
      buildSaasCheckoutRequestBody({
        plan: "saas_pro",
        paymentMethod: "btcpay",
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
        checkoutSource: null,
        inApp: false,
        offerSlug: null,
        promoCode: null,
        interval: "year",
      }).interval,
    ).toBeUndefined();
    expect(
      buildSaasCheckoutRequestBody({
        plan: "saas_family",
        paymentMethod: "stripe",
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
        checkoutSource: null,
        inApp: true,
        offerSlug: "founder",
        promoCode: null,
        interval: "year",
      }),
    ).toMatchObject({ interval: "year", plan: "saas_family" });
  });

  it("maps known checkout codes and localizes the rest", () => {
    const localize = (code: string) => `loc:${code}`;
    expect(
      mapCheckoutErrorMessage("SUBSCRIPTION_TRIAL_NOT_ENDED", errors, localize),
    ).toBe("sync");
    expect(
      mapCheckoutErrorMessage("BTCPAY_CHECKOUT_LINK_MISSING", errors, localize),
    ).toBe("btc-config");
    expect(
      mapCheckoutErrorMessage("WITHDRAWAL_CONSENT_REQUIRED", errors, localize),
    ).toBe("consent");
    expect(mapCheckoutErrorMessage("NOPE", errors, localize)).toBe("loc:NOPE");
    expect(
      mapCheckoutErrorMessage("YEARLY_PRICE_NOT_CONFIGURED", errors, localize),
    ).toBe("yearly");
    expect(mapCheckoutErrorMessage(undefined, errors, localize)).toBe(
      "loc:change",
    );
    expect(mapCheckoutErrorMessage("", errors, localize)).toBe("loc:");
  });

  it("names the success toast from downgrade before trial-ended", () => {
    expect(
      checkoutSuccessToastKind({
        currentPlanId: "saas_family",
        targetPlan: "saas_pro",
        trialEnded: true,
      }),
    ).toBe("planChanged");
    expect(
      checkoutSuccessToastKind({
        currentPlanId: "saas_pro",
        targetPlan: "saas_family",
        trialEnded: true,
      }),
    ).toBe("planUpgradedTrialEnded");
    expect(
      checkoutSuccessToastKind({
        currentPlanId: undefined,
        targetPlan: "saas_pro",
      }),
    ).toBe("planUpgraded");
  });

  it("names portal and load failures", () => {
    const portalMessages = {
      portalNoCustomer: "none",
      portalCustomerMissing: "missing",
      portalNotConfigured: "config",
      portalUnavailable: "unavailable",
      tempUnavailable: "temp",
      openPortal: "open",
    };
    expect(portalOpenErrorMessage("PORTAL_NO_CUSTOMER", portalMessages)).toBe(
      "none",
    );
    expect(portalOpenErrorMessage(undefined, portalMessages)).toBe("open");
    expect(portalOpenErrorMessage("", portalMessages)).toBe("open");
    expect(portalOpenErrorMessage("INTERNAL", portalMessages)).toBe("open");
    expect(
      portalOpenErrorMessage("PORTAL_CUSTOMER_MISSING", portalMessages),
    ).toBe("missing");
    expect(
      portalOpenErrorMessage("PORTAL_NOT_CONFIGURED", portalMessages),
    ).toBe("config");
    expect(portalOpenErrorMessage("PORTAL_UNAVAILABLE", portalMessages)).toBe(
      "unavailable",
    );
    expect(
      portalOpenErrorMessage("STRIPE_MODE_NOT_CONFIGURED", portalMessages),
    ).toBe("temp");
    expect(
      billingPanelLoadError(503, "", { tempUnavailable: "temp", signIn: "in" }),
    ).toEqual({
      apply: true,
      message: "temp",
    });
    expect(
      billingPanelLoadError(429, "slow", {
        tempUnavailable: "temp",
        signIn: "in",
      }),
    ).toEqual({ apply: true, message: "slow" });
    expect(
      billingPanelLoadError(401, "x", {
        tempUnavailable: "temp",
        signIn: "in",
      }),
    ).toEqual({
      apply: true,
      message: "in",
    });
    expect(
      billingPanelLoadError(400, "x", {
        tempUnavailable: "temp",
        signIn: "in",
      }),
    ).toEqual({
      apply: true,
      message: null,
    });
    expect(
      billingPanelLoadError(200, "x", {
        tempUnavailable: "temp",
        signIn: "in",
      }),
    ).toEqual({
      apply: false,
    });
  });
});

describe("review checkout summary", () => {
  it("shows a Stripe trial charge after the access day", () => {
    const marketing = getSharedPlanCardContent("en", "saas_pro");
    const summary = buildReviewCheckoutSummary({
      review: { plan: "saas_pro", rail: "stripe", inApp: false },
      panel: snapshot({
        plans: [
          planCard({ planId: "saas_pro", trialDays: 14, priceLabel: "snap" }),
        ],
      }),
      locale: "en",
      accessStartsOn: "2026-10-26",
      copy: reviewCopy,
    });
    expect(summary.body).toBe(`body:${marketing?.label}`);
    expect(summary.price).toBe(
      resolveSaasPlanCardPriceLabel(marketing?.priceFallback, "snap"),
    );
    expect(summary.headerStart).toBe("then:d:2026-10-26|d:2026-11-09");
    expect(summary.stripeStart).toBe(summary.headerStart);
    expect(summary.btcpayStart).toBe("pay:d:2026-10-26");
  });

  it("charges today when an in-app switch ends the Solo trial", () => {
    const summary = buildReviewCheckoutSummary({
      review: { plan: "saas_family", rail: "stripe", inApp: true },
      panel: snapshot({
        currentPlanId: "saas_pro",
        subscriptionStatus: "trialing",
        plans: [planCard({ planId: "saas_family", trialDays: 0 })],
      }),
      locale: "en",
      accessStartsOn: "2026-10-26",
      copy: reviewCopy,
    });
    const label = getSharedPlanCardContent("en", "saas_family")?.label;
    expect(summary.body).toBe(`end:${label}`);
    expect(summary.headerStart).toBe("then:d:2026-10-26|d:2026-10-26");
    expect(summary.stripeStart).toBe("starts:d:2026-10-26");
  });

  it("uses downgrade copy and Bitcoin on-payment wording", () => {
    const down = buildReviewCheckoutSummary({
      review: { plan: "saas_pro", rail: "stripe", inApp: true },
      panel: snapshot({
        currentPlanId: "saas_family",
        subscriptionStatus: "active",
        plans: [planCard({ planId: "saas_pro", trialDays: 0 })],
      }),
      locale: "en",
      accessStartsOn: "2026-10-26",
      copy: reviewCopy,
    });
    expect(down.body).toBe(
      `down:${getSharedPlanCardContent("en", "saas_pro")?.label}`,
    );
    expect(down.headerStart).toBe("starts:d:2026-10-26");

    const bitcoin = buildReviewCheckoutSummary({
      review: { plan: "saas_pro", rail: "btcpay", inApp: false },
      panel: snapshot({
        plans: [planCard({ planId: "saas_pro", trialDays: 14 })],
      }),
      locale: "en",
      accessStartsOn: "2026-10-26",
      copy: reviewCopy,
    });
    expect(bitcoin.headerStart).toBe("pay:d:2026-10-26");
  });

  it("reads the access day in Europe/Berlin", () => {
    expect(reviewCheckoutAccessStartsOn(new Date("2026-10-26T12:00:00Z"))).toBe(
      "2026-10-26",
    );
  });
});

describe("plan card model", () => {
  const basePanel = snapshot();

  function model(
    card: SaasPlanCard,
    panel = basePanel,
    extra: {
      highlightPlanId?: "saas_pro" | "saas_family" | null;
      checkoutPlan?: "saas_pro" | "saas_family" | null;
    } = {},
  ) {
    return buildSaasPlanTierCardModel({
      planCard: card,
      panel,
      locale: "en",
      highlightPlanId: extra.highlightPlanId ?? null,
      checkoutPlan: extra.checkoutPlan ?? null,
      planLabel: (id) => `L:${id}`,
      planHighlights: () => ["only"],
    });
  }

  it("recommends Solo on Free and falls back when marketing has no card", () => {
    const solo = model(planCard());
    expect(solo.showRecommended).toBe(true);
    expect(solo.primaryCta).toBe(true);
    expect(solo.featured).toBe(true);
    expect(solo.timingNote).toBe("trial");
    expect(solo.idleLabel).toBe("upgrade-pro");
    expect(solo.showUpgradeCta).toBe(true);

    const unknown = model(
      planCard({
        planId: "sovereign_full",
        priceLabel: "Custom",
        canCheckoutUpgrade: false,
        trialDays: 0,
      }),
    );
    expect(unknown.localizedLabel).toBe("L:sovereign_full");
    expect(unknown.includes).toEqual(["only"]);
    expect(unknown.priceLabel).toBe("Custom");
    expect(unknown.timingNote).toBe("spacer");
  });

  it("hides Family checkout for an inherited seat", () => {
    const hidden = model(
      planCard({ planId: "saas_family", trialDays: 0 }),
      snapshot({
        inheritedSeat: {
          ownerName: "Ada",
          role: "member",
          householdName: "Ada",
        },
      }),
    );
    expect(hidden.showRecommended).toBe(false);
    expect(hidden.showUpgradeCta).toBe(false);
  });

  it("marks the Family upgrade from Solo as the primary action", () => {
    const family = model(
      planCard({
        planId: "saas_family",
        canCheckoutUpgrade: false,
        canInAppUpgrade: true,
        trialDays: 0,
      }),
      snapshot({
        currentPlanId: "saas_pro",
        subscriptionStatus: "active",
        paymentMethod: "stripe",
      }),
    );
    expect(family.primaryCta).toBe(true);
    expect(family.timingNote).toBe("upgrade");
    expect(family.idleLabel).toBe("upgrade-family");
  });

  it("picks Bitcoin, downgrade, trial-end, and keep-Solo labels", () => {
    expect(
      model(
        planCard({
          canCheckoutUpgrade: false,
          canInAppUpgrade: true,
          trialDays: 0,
        }),
        snapshot({
          subscriptionStatus: "active",
          paymentMethod: "btcpay",
        }),
      ).timingNote,
    ).toBe("bitcoin");
    expect(
      model(
        planCard({
          canCheckoutUpgrade: false,
          canInAppDowngrade: true,
          canInAppUpgrade: false,
          trialDays: 0,
        }),
        snapshot({ subscriptionStatus: "active", paymentMethod: "stripe" }),
      ),
    ).toMatchObject({ timingNote: "downgrade", idleLabel: "switch-pro" });
    expect(
      model(
        planCard({
          planId: "saas_family",
          canCheckoutUpgrade: false,
          canInAppUpgrade: true,
          trialDays: 0,
        }),
        snapshot({
          currentPlanId: "saas_pro",
          subscriptionStatus: "trialing",
          paymentMethod: "stripe",
        }),
      ).timingNote,
    ).toBe("upgrade-ends-trial");
    expect(
      model(
        planCard({ canCheckoutUpgrade: true, trialDays: 14 }),
        snapshot({ isSignupTrial: true }),
      ).idleLabel,
    ).toBe("keep-pro");
    expect(
      model(planCard(), snapshot(), { checkoutPlan: "saas_pro" }),
    ).toMatchObject({ busy: true, busyLabel: "opening" });
    expect(
      model(planCard({ canInAppUpgrade: true }), snapshot(), {
        checkoutPlan: "saas_pro",
      }).busyLabel,
    ).toBe("switching");
  });
});

describe("usage tab copy decisions", () => {
  it("builds the policy line from the kind", () => {
    const copy = {
      signupTrialDescription: ({ untilLabel }: { untilLabel: string | null }) =>
        `trial:${untilLabel}`,
      compedDescription: ({ planLabel }: { planLabel: string }) =>
        `comp:${planLabel}`,
      fallbackPlanLabel: "Solo",
      freeAfterTrial: "after",
      free: "free",
      usagePolicy: (kind: string) => `policy:${kind}`,
    };
    expect(
      resolveUsagePolicyText({
        usagePolicyKind: "signup_trial",
        signupTrialConsumed: false,
        signupTrialEndsAtLabel: "1 Nov",
        compedUntilLabel: null,
        compedNote: null,
        currentPlanLabel: null,
        copy,
      }),
    ).toBe("trial:1 Nov");
    expect(
      resolveUsagePolicyText({
        usagePolicyKind: "comped",
        signupTrialConsumed: false,
        signupTrialEndsAtLabel: null,
        compedUntilLabel: null,
        compedNote: null,
        currentPlanLabel: null,
        copy,
      }),
    ).toBe("comp:Solo");
    expect(
      resolveUsagePolicyText({
        usagePolicyKind: "free",
        signupTrialConsumed: true,
        signupTrialEndsAtLabel: null,
        compedUntilLabel: null,
        compedNote: null,
        currentPlanLabel: null,
        copy,
      }),
    ).toBe("after");
    expect(
      resolveUsagePolicyText({
        usagePolicyKind: "stripe_solo",
        signupTrialConsumed: false,
        signupTrialEndsAtLabel: null,
        compedUntilLabel: null,
        compedNote: null,
        currentPlanLabel: "Solo",
        copy,
      }),
    ).toBe("policy:stripe_solo");
    expect(
      resolveUsagePolicyText({
        usagePolicyKind: null,
        signupTrialConsumed: false,
        signupTrialEndsAtLabel: null,
        compedUntilLabel: null,
        compedNote: null,
        currentPlanLabel: null,
        copy,
      }),
    ).toBeNull();
  });

  it("prefers the signup-trial end, then a pending cancel", () => {
    const format = (iso: string) => `f:${iso}`;
    const common = {
      formatRenewalDate: format,
      ends: (date: string) => `ends:${date}`,
      endsOn: (date: string) => `endson:${date}`,
      renews: (date: string) => `renews:${date}`,
    };
    expect(
      billingUsagePeriodText({
        isSignupTrial: true,
        signupTrialEndsAt: "2026-11-01",
        cancelPendingEnd: "formatted-cancel",
        currentPeriodEnd: "2026-12-01",
        usagePolicyKind: "signup_trial",
        ...common,
      }),
    ).toBe("ends:f:2026-11-01");
    expect(
      billingUsagePeriodText({
        isSignupTrial: false,
        signupTrialEndsAt: null,
        cancelPendingEnd: "formatted-cancel",
        currentPeriodEnd: "2026-12-01",
        usagePolicyKind: "canceled",
        ...common,
      }),
    ).toBe("endson:formatted-cancel");
    expect(
      billingUsagePeriodText({
        isSignupTrial: false,
        signupTrialEndsAt: null,
        cancelPendingEnd: null,
        currentPeriodEnd: "2026-12-01",
        usagePolicyKind: "canceled",
        ...common,
      }),
    ).toBe("ends:f:2026-12-01");
    expect(
      billingUsagePeriodText({
        isSignupTrial: false,
        signupTrialEndsAt: null,
        cancelPendingEnd: null,
        currentPeriodEnd: "2026-12-01",
        usagePolicyKind: "stripe_solo",
        ...common,
      }),
    ).toBe("renews:f:2026-12-01");
  });

  it("gates the free-trial nudge, portal, rail, and badge", () => {
    const open = snapshot();
    expect(showFreeTrialNudge(open)).toBe(true);
    expect(showFreeTrialNudge(snapshot({ trialDays: 0 }))).toBe(false);
    expect(showFreeTrialNudge(snapshot({ isOwner: false }))).toBe(false);
    expect(
      billingPortalDisabled({
        isOwner: true,
        subscriptionsEnabled: true,
        stripeConfigured: true,
        isComped: false,
        isSignupTrial: false,
        portalLoading: false,
        busyPlan: false,
      }),
    ).toBe(false);
    expect(
      billingPortalDisabled({
        isOwner: true,
        subscriptionsEnabled: true,
        stripeConfigured: true,
        isComped: false,
        isSignupTrial: false,
        portalLoading: false,
        busyPlan: true,
      }),
    ).toBe(true);
    expect(
      billingPaymentRailKind(
        snapshot({ hasActiveSubscription: true, paymentMethod: "btcpay" }),
      ),
    ).toBe("btcpay");
    expect(billingPaymentRailKind(snapshot())).toBeNull();
    expect(
      billingPortalNoteKind(
        snapshot({ isComped: true, paymentMethod: "btcpay" }),
      ),
    ).toBe("comped");
    expect(billingPortalNoteKind(snapshot({ paymentMethod: "btcpay" }))).toBe(
      "bitcoin",
    );
    expect(billingPortalNoteKind(snapshot({ isOwner: false }))).toBe(
      "owner-only",
    );
    expect(billingPortalNoteKind(snapshot())).toBeNull();
    expect(planBadgeIsMutedFree(snapshot())).toBe(true);
    expect(planBadgeIsMutedFree(snapshot({ isSignupTrial: true }))).toBe(false);
  });

  it("builds the AI quota caption only for a finite monthly metric", () => {
    expect(
      aiQuotaNoteArgs({
        key: "max_ai_messages_month",
        scope: "household",
        resetsAt: "2026-11-01T00:00:00.000Z",
        limit: 10,
        used: 12,
      }),
    ).toEqual({
      scope: "household",
      remaining: 0,
      resetsAt: "2026-11-01T00:00:00.000Z",
    });
    expect(
      aiQuotaNoteArgs({
        key: "max_ai_messages_month",
        scope: "user",
        resetsAt: "2026-11-01",
        limit: 0,
        used: 0,
      }),
    ).toBeNull();
    expect(
      aiQuotaNoteArgs({
        key: "max_symbols",
        limit: 5,
        used: 1,
      }),
    ).toBeNull();
  });
});
