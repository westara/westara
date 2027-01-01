/** @vitest-environment happy-dom */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SaasBillingPlansSection } from "@/components/captain/settings/saas-billing-plans-section";
import { SaasBillingReviewDialog } from "@/components/captain/settings/saas-billing-review-dialog";
import { useSaasBillingPanel } from "@/components/captain/settings/use-saas-billing-panel";
import { mapBillingSubscriptionRouteError } from "@/lib/billing/billing-route-errors";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import {
  buildSaasPlanCards,
  type SaasBillingPanelSnapshot,
} from "@/lib/billing/subscriptions-shared";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

const navigation = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const params = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
  useSearchParams: () => params,
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ localizeError: (s: string) => s }),
}));
vi.mock("@/hooks/use-household-copy", () => ({ useHouseholdCopy: () => ({}) }));
vi.mock("@/hooks/use-marketing-legal-hrefs", () => ({
  useMarketingLegalHrefs: () => ({
    termsHref: "https://example.test/terms",
    privacyHref: "https://example.test/privacy",
  }),
}));
vi.mock("@/hooks/use-plan-upgrade-rescue-copy", () => ({
  usePlanUpgradeRescueCopy: () => ({ trialLine: "Trial" }),
}));
vi.mock("@/hooks/use-prefers-reduced-motion", () => ({
  usePrefersReducedMotion: () => true,
}));
vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() },
}));
vi.mock("@/components/captain/captain-help-topic-link", () => ({
  CaptainHelpTopicLink: () => null,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function snapshot(
  overrides: Partial<SaasBillingPanelSnapshot> = {},
): SaasBillingPanelSnapshot {
  return {
    subscriptionsEnabled: true,
    stripeConfigured: true,
    stripeMode: "sandbox",
    btcpayConfigured: false,
    isOwner: true,
    householdId: "household_test",
    currentPlanId: "saas_pro",
    subscriptionStatus: "trial",
    currentPeriodEnd: null,
    trialDays: 0,
    hasStripeCustomer: false,
    hasActiveSubscription: false,
    paymentMethod: null,
    openBtcpayInvoiceId: null,
    isComped: false,
    compedUntil: null,
    compedUntilLabel: null,
    compedNote: null,
    isSignupTrial: true,
    signupTrialEndsAt: null,
    signupTrialEndsAtLabel: null,
    signupTrialDaysRemaining: 14,
    signupTrialConsumed: true,
    plans: buildSaasPlanCards({
      currentPlanId: "saas_pro",
      subscriptionsEnabled: true,
      isSignupTrial: true,
      yearlyPriceConfiguredByPlan: { saas_pro: true, saas_family: true },
      amountsByPlan: {
        saas_pro: { monthlyAmountMinor: 1299, yearlyAmountMinor: 9900 },
        saas_family: { monthlyAmountMinor: 1799, yearlyAmountMinor: 13900 },
      },
    }),
    inheritedSeat: null,
    nextPayment: null,
    ...overrides,
  };
}

let state: ReturnType<typeof useSaasBillingPanel>;
function Probe() {
  state = useSaasBillingPanel({
    subscriptionResult: null,
    highlightPlanId: null,
    checkoutSource: null,
    offerSlug: null,
    promoCode: null,
  });
  if (!state.panel) return null;
  return (
    <>
      <SaasBillingPlansSection
        panel={state.panel}
        billingCopy={state.billingCopy}
        trialLine="Trial"
        locale={state.locale}
        highlightPlanId={null}
        checkoutPlan={state.checkoutPlan}
        spinnerClass=""
        billingInterval={state.billingInterval}
        showIntervalToggle={state.showIntervalToggle}
        onBillingIntervalChange={state.setBillingInterval}
        onStartUpgrade={state.startUpgrade}
      />
      <SaasBillingReviewDialog
        reviewCheckout={state.reviewCheckout}
        reviewSummary={state.reviewSummary}
        checkoutError={state.checkoutError}
        checkoutRecovery={state.checkoutRecovery}
        billingCopy={state.billingCopy}
        legalHrefs={state.legalHrefs}
        cancelPendingEnd={null}
        isOwner={state.panel.isOwner}
        checkoutPlan={state.checkoutPlan}
        spinnerClass=""
        consented={state.withdrawalConsented}
        onConsentChange={state.setWithdrawalConsent}
        onOpenChange={state.handleReviewOpenChange}
        onRunCheckout={(...args) => void state.runCheckout(...args)}
        onResumed={state.load}
      />
    </>
  );
}

describe("product trial checkout", () => {
  let root: Root;
  let host: HTMLDivElement;
  let panel: SaasBillingPanelSnapshot;
  let requests: Request[];
  let checkout: () => Promise<Response>;

  beforeEach(() => {
    window.location.href = "https://app.example.test/settings/billing";
    panel = snapshot();
    requests = [];
    checkout = async () =>
      Response.json({
        url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
      });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        const request = new Request(
          new URL(input, "https://app.example.test"),
          init,
        );
        if (request.method === "POST") {
          requests.push(request);
          return checkout();
        }
        return Response.json({ panel });
      }),
    );
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  async function mount(locale: "de" | "en" = "en") {
    await act(async () => {
      root.render(
        <NextIntlClientProvider
          locale={locale}
          messages={locale === "de" ? de : en}
          timeZone="Europe/Berlin"
        >
          <Probe />
        </NextIntlClientProvider>,
      );
    });
  }
  async function review(
    plan: "saas_pro" | "saas_family",
    interval: "month" | "year" = "month",
  ) {
    await act(async () => state.setBillingInterval(interval));
    const button = host.querySelector<HTMLButtonElement>(
      `#plan-card-${plan} button`,
    );
    expect(button?.disabled).toBe(false);
    expect(button?.getAttribute("aria-describedby")).toBe(
      `plan-trial-conversion-${plan}`,
    );
    await act(async () => button?.click());
    expect(state.reviewCheckout).toMatchObject({
      plan,
      rail: "stripe",
      inApp: false,
    });
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    await act(async () => state.setWithdrawalConsent(true));
  }

  function expectSelectedInterval(expected: "month" | "year") {
    expect(state.billingInterval).toBe(expected);
    const radios = host.querySelectorAll<HTMLButtonElement>(
      '[data-testid="billing-interval-toggle"] [role="radio"]',
    );
    expect(radios).toHaveLength(2);
    expect(radios[0]?.getAttribute("aria-checked")).toBe(
      String(expected === "month"),
    );
    expect(radios[1]?.getAttribute("aria-checked")).toBe(
      String(expected === "year"),
    );
    expect(radios[expected === "year" ? 1 : 0]?.tabIndex).toBe(0);
    expect(requests).toHaveLength(0);
  }

  it.each(["month", "year"] as const)(
    "opens with the active subscriber's current %s interval",
    async (currentInterval) => {
      panel = snapshot({
        hasActiveSubscription: true,
        isSignupTrial: false,
        subscriptionStatus: "active",
        paymentMethod: "stripe",
        currentInterval,
      });
      await mount();
      expectSelectedInterval(currentInterval);
    },
  );

  it.each([null, "month", "year"] as const)(
    "defaults non-subscribers to Monthly even with stale interval %s",
    async (currentInterval) => {
      panel = snapshot({ hasActiveSubscription: false, currentInterval });
      await mount();
      expectSelectedInterval("month");
    },
  );

  it("selects Yearly with the first loaded subscriber panel, not an extra effect", async () => {
    let finish: ((response: Response) => void) | undefined;
    vi.mocked(fetch).mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    await mount();
    expect(state.loading).toBe(true);
    expect(state.panel).toBeNull();
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    await act(async () => {
      finish?.(
        Response.json({
          panel: snapshot({
            hasActiveSubscription: true,
            isSignupTrial: false,
            currentInterval: "year",
          }),
        }),
      );
    });
    expect(state.loading).toBe(false);
    expectSelectedInterval("year");
  });

  it.each(["month", "year"] as const)(
    "does not clobber an explicit %s choice during a panel refresh",
    async (chosen) => {
      const opposite = chosen === "month" ? "year" : "month";
      panel = snapshot({
        hasActiveSubscription: true,
        currentInterval: opposite,
      });
      await mount();
      expectSelectedInterval(opposite);
      const radios = host.querySelectorAll<HTMLButtonElement>('[role="radio"]');
      await act(async () => radios[chosen === "year" ? 1 : 0]?.click());
      expectSelectedInterval(chosen);
      await act(async () => state.load());
      expectSelectedInterval(chosen);
      panel = snapshot({ hasActiveSubscription: false, currentInterval: null });
      await act(async () => state.load());
      expectSelectedInterval(chosen);
    },
  );

  it("tracks a refreshed subscriber interval until the captain makes a choice", async () => {
    panel = snapshot({ hasActiveSubscription: true, currentInterval: "month" });
    await mount();
    expectSelectedInterval("month");
    panel = snapshot({ hasActiveSubscription: true, currentInterval: "year" });
    await act(async () => state.load());
    expectSelectedInterval("year");
  });

  it("initializes from a successful retry after a load error", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ error: "UNAVAILABLE" }, { status: 503 }),
    );
    await mount();
    expect(state.panel).toBeNull();
    panel = snapshot({ hasActiveSubscription: true, currentInterval: "year" });
    await act(async () => state.load());
    expectSelectedInterval("year");
  });

  it.each([
    ["en", 14, "Solo trial · 14 days left"],
    ["en", 1, "Solo trial · 1 day left"],
    ["de", 14, "Solo-Test · noch 14 Tage"],
  ] as const)(
    "names the days left on the plan card during the signup trial (%s, %i)",
    async (locale, days, label) => {
      panel = snapshot({ signupTrialDaysRemaining: days });
      await mount(locale);
      const card = host.querySelector("#plan-card-saas_pro");
      expect(card?.textContent).toContain(label);
      expect(card?.textContent).not.toMatch(/Current|Aktuell/);
      expect(
        host.querySelector("#plan-card-saas_family")?.textContent,
      ).not.toContain(label);
    },
  );

  it.each([
    ["en", "Current", "Solo trial"],
    ["de", "Aktuell", "Solo-Test"],
  ] as const)(
    "keeps the plain word for a paid Solo (%s)",
    async (locale, current, trial) => {
      panel = snapshot({
        hasActiveSubscription: true,
        isSignupTrial: false,
        signupTrialDaysRemaining: null,
        subscriptionStatus: "active",
        paymentMethod: "stripe",
      });
      await mount(locale);
      const card = host.querySelector("#plan-card-saas_pro");
      expect(card?.textContent).toContain(current);
      expect(card?.textContent).not.toContain(trial);
    },
  );

  it("requires fresh explicit consent before any checkout request", async () => {
    await mount();
    act(() => state.startUpgrade("saas_pro", false));
    await act(async () => state.runCheckout("saas_pro", "stripe", false));
    expect(requests).toHaveLength(0);
    expect(state.withdrawalConsented).toBe(false);
  });

  it.each(["de", "en"] as const)(
    "exposes Solo and Family in both intervals with explicit pay-now copy (%s)",
    async (locale) => {
      await mount(locale);
      expect(host.textContent).toContain(state.billingCopy.signupTrialPayNow);
      for (const interval of ["month", "year"] as const) {
        for (const plan of ["saas_pro", "saas_family"] as const) {
          await review(plan, interval);
          expect(state.reviewSummary?.body).toBe(
            state.billingCopy.reviewBodySignupTrial(
              state.reviewSummary?.planLabel ?? "",
            ),
          );
          expect(
            document.querySelector('[role="alertdialog"]')?.textContent,
          ).toContain(locale === "de" ? "heute f" : "due today");
          expect(state.reviewSummary?.headerStart).not.toContain(
            locale === "de" ? "Abrechnung ab" : "billed from",
          );
          await act(async () => state.handleReviewOpenChange(false));
        }
      }
    },
  );

  it.each([
    ["saas_pro", "month"],
    ["saas_pro", "year"],
    ["saas_family", "month"],
    ["saas_family", "year"],
  ] as const)(
    "submits %s %s through the real request builder and retains the same checkout link",
    async (plan, interval) => {
      await mount();
      await review(plan, interval);
      await act(async () => state.runCheckout(plan, "stripe", false));
      expect(requests).toHaveLength(1);
      expect(await requests[0]?.json()).toMatchObject({
        plan: plan,
        interval,
        paymentMethod: "stripe",
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
      });
      expect(state.checkoutPlan).toBeNull();
      expect(
        document.querySelector(
          'a[href="https://checkout.stripe.com/c/pay/cs_test_fixture"]',
        ),
      ).not.toBeNull();
      await act(async () => state.runCheckout(plan, "stripe", false));
      expect(requests).toHaveLength(1);
    },
  );

  it.each(["saas_pro", "saas_family"] as const)(
    "contains Failed to fetch without unhandled rejection or blind retry (%s)",
    async (plan) => {
      checkout = async () => {
        throw new TypeError("Failed to fetch");
      };
      await mount();
      await review(plan, "year");
      await act(async () => {
        await expect(
          state.runCheckout(plan, "stripe", false),
        ).resolves.toBeUndefined();
      });
      expect(state.checkoutPlan).toBeNull();
      expect(state.reviewCheckout?.plan).toBe(plan);
      expect(document.querySelector('[role="alert"]')?.textContent).toBe(
        state.billingCopy.checkoutConnectionError,
      );
      expect(
        document.querySelector('a[href="/settings/billing?tab=usage"]')
          ?.textContent,
      ).toBe(state.billingCopy.checkoutCheckStatus);
      expect(
        document.querySelector('[role="alertdialog"]')?.textContent,
      ).toContain(state.billingCopy.checkoutStatusUnknown);
      await act(async () => state.runCheckout(plan, "stripe", false));
      expect(requests).toHaveLength(1);
    },
  );

  it("allows an explicit retry after real mapped pre-side-effect consent validation", async () => {
    checkout = async () =>
      mapBillingSubscriptionRouteError(
        new SubscriptionError("WITHDRAWAL_CONSENT_REQUIRED"),
        {
          requestId: "req_validation",
          userId: "user_test",
          route: "billing.subscriptions.checkout",
          fallbackMessage: "Checkout failed.",
        },
      );
    await mount();
    await review("saas_family", "year");
    await act(async () => state.runCheckout("saas_family", "stripe", false));
    expect(state.checkoutError).toBe(
      state.billingCopy.withdrawalConsentRequired,
    );
    expect(state.checkoutRecovery).toBeNull();
    expect(state.withdrawalConsented).toBe(true);
    checkout = async () =>
      Response.json({ url: "https://checkout.stripe.com/c/pay/cs_test_retry" });
    await act(async () => state.runCheckout("saas_family", "stripe", false));
    expect(requests).toHaveLength(2);
    expect(state.checkoutError).toBeNull();
  });

  it("blocks an in-place retry for real mapped CHECKOUT_SESSION_FAILED / 400", async () => {
    checkout = async () => {
      const response = mapBillingSubscriptionRouteError(
        new SubscriptionError("CHECKOUT_SESSION_FAILED"),
        {
          requestId: "req_post_create",
          userId: "user_test",
          route: "billing.subscriptions.checkout",
          fallbackMessage: "Checkout failed.",
        },
      );
      expect(response.status).toBe(400);
      expect(await response.clone().json()).toMatchObject({
        code: "CHECKOUT_SESSION_FAILED",
        error: "CHECKOUT_SESSION_FAILED",
      });
      return response;
    };
    await mount();
    await review("saas_pro", "year");
    await act(async () => state.runCheckout("saas_pro", "stripe", false));
    expect(state.checkoutRecovery).toEqual({ url: null });
    expect(state.checkoutPlan).toBeNull();
    expect(
      document.querySelector('a[href="/settings/billing?tab=usage"]'),
    ).not.toBeNull();
    await act(async () => state.runCheckout("saas_pro", "stripe", false));
    expect(requests).toHaveLength(1);
  });

  it.each([
    null,
    42,
    {},
    " ",
    "https://checkout.stripe.com/c/pay/with space",
    "javascript:alert(1)",
    "https://foreign.example.test/checkout",
    "https://user:pass@checkout.stripe.com/c/pay/test",
    "https://checkout.stripe.com:444/c/pay/test",
  ])("never navigates or stores unsafe response URL %j", async (url) => {
    checkout = async () => Response.json({ url });
    await mount();
    await review("saas_pro", "year");
    const before = window.location.href;
    await act(async () => state.runCheckout("saas_pro", "stripe", false));
    expect(window.location.href).toBe(before);
    expect(state.checkoutRecovery).toEqual({ url: null });
    expect(state.checkoutError).toBe(state.billingCopy.errors.startCheckout);
    expect(
      document.querySelector('a[href="/settings/billing?tab=usage"]'),
    ).not.toBeNull();
    await act(async () => state.runCheckout("saas_pro", "stripe", false));
    expect(requests).toHaveLength(1);
  });

  it("retains a validated Stripe add-card portal URL as the same-link fallback", async () => {
    const url = "https://billing.stripe.com/p/session_test_fixture";
    checkout = async () => Response.json({ paymentMethodRequired: true, url });
    await mount();
    await review("saas_family");
    await act(async () => state.runCheckout("saas_family", "stripe", false));
    expect(state.checkoutRecovery).toEqual({ url });
    expect(document.querySelector(`a[href="${url}"]`)).not.toBeNull();
    await act(async () => state.runCheckout("saas_family", "stripe", false));
    expect(requests).toHaveLength(1);
  });

  it.each([true, false])(
    "trusts hosted BTCPay only with an explicit configured origin: %s",
    async (configured) => {
      const url = "https://pay.example.test/i/invoice_test";
      panel = snapshot({
        stripeConfigured: false,
        btcpayConfigured: true,
        btcpayCheckoutOrigin: configured ? "https://pay.example.test" : null,
      });
      checkout = async () => Response.json({ url });
      await mount();
      act(() => state.startUpgrade("saas_pro", false));
      act(() => state.setWithdrawalConsent(true));
      await act(async () => state.runCheckout("saas_pro", "btcpay", false));
      expect(state.checkoutRecovery).toEqual({ url: configured ? url : null });
      expect(document.querySelector(`a[href="${url}"]`) !== null).toBe(
        configured,
      );
      await act(async () => state.runCheckout("saas_pro", "btcpay", false));
      expect(requests).toHaveLength(1);
    },
  );

  it("rejects unsafe add-card portal and payment-details URLs through the same boundary", async () => {
    const url = "https://foreign.example.test/portal";
    checkout = async () => Response.json({ paymentMethodRequired: true, url });
    await mount();
    await review("saas_family");
    const before = window.location.href;
    await act(async () => state.runCheckout("saas_family", "stripe", false));
    expect(state.checkoutRecovery).toEqual({ url: null });
    expect(window.location.href).toBe(before);
    await act(async () => state.openPortal());
    expect(window.location.href).toBe(before);
    expect(state.portalLoading).toBe(false);
  });

  it("validates the generated internal BTCPay invoice destination before routing", async () => {
    panel = snapshot({ stripeConfigured: false, btcpayConfigured: true });
    checkout = async () =>
      Response.json({
        invoiceId: "invoice_test",
        url: "https://foreign.example.test/ignored",
      });
    await mount();
    act(() => state.startUpgrade("saas_pro", false));
    act(() => state.setWithdrawalConsent(true));
    await act(async () => state.runCheckout("saas_pro", "btcpay", false));
    expect(navigation.push).toHaveBeenCalledWith(
      "/settings/billing/bitcoin?invoice=invoice_test",
    );
    expect(state.pendingBtcpayInvoiceId).toBe("invoice_test");
    expect(state.checkoutRecovery).toBeNull();
  });

  it.each([500, 503, 200])(
    "does not silently retry an ambiguous %s or missing URL",
    async (status) => {
      checkout = async () => Response.json({}, { status });
      await mount();
      await review("saas_pro", "year");
      await act(async () => state.runCheckout("saas_pro", "stripe", false));
      expect(state.checkoutError).not.toBeNull();
      expect(state.checkoutRecovery).toEqual({ url: null });
      await act(async () => state.runCheckout("saas_pro", "stripe", false));
      expect(requests).toHaveLength(1);
    },
  );

  it("prevents double-submit before a re-render and keeps the busy dialog open", async () => {
    let resolve!: (response: Response) => void;
    checkout = () =>
      new Promise<Response>((done) => {
        resolve = done;
      });
    await mount();
    await review("saas_pro", "year");
    let first!: Promise<void>;
    await act(async () => {
      first = state.runCheckout("saas_pro", "stripe", false);
      void state.runCheckout("saas_pro", "stripe", false);
    });
    expect(state.checkoutPlan).toBe("saas_pro");
    expect(requests).toHaveLength(1);
    act(() => state.handleReviewOpenChange(false));
    expect(state.reviewCheckout).not.toBeNull();
    await act(async () => {
      resolve(
        Response.json({ url: "https://checkout.stripe.com/c/pay/cs_test_one" }),
      );
      await first;
    });
    expect(state.checkoutPlan).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it("keeps main's current paid Solo card non-actionable", async () => {
    panel = snapshot({
      isSignupTrial: false,
      hasActiveSubscription: true,
      paymentMethod: "stripe",
      subscriptionStatus: "active",
      plans: buildSaasPlanCards({
        currentPlanId: "saas_pro",
        subscriptionsEnabled: true,
        hasActiveSubscription: true,
        subscriptionStatus: "active",
      }),
    });
    await mount();
    expect(
      host.querySelector<HTMLButtonElement>("#plan-card-saas_pro button"),
    ).toBeNull();
    expect(requests).toHaveLength(0);
    expect(host.textContent).not.toContain(state.billingCopy.signupTrialPayNow);
  });

  it.each([
    { isOwner: false },
    { subscriptionsEnabled: false },
    { stripeConfigured: false },
  ])(
    "does not enable trial conversion without permission or an available rail: %j",
    async (overrides) => {
      panel = snapshot({
        ...overrides,
        ...(overrides.subscriptionsEnabled === false
          ? {
              plans: buildSaasPlanCards({
                currentPlanId: "saas_pro",
                subscriptionsEnabled: false,
                isSignupTrial: true,
              }),
            }
          : {}),
      });
      await mount();
      expect(
        host.querySelector<HTMLButtonElement>("#plan-card-saas_pro button"),
      ).toBeNull();
      expect(requests).toHaveLength(0);
    },
  );

  it("keeps yearly Solo disabled when its yearly price is missing", async () => {
    panel.plans = panel.plans.map((card) =>
      card.planId === "saas_pro"
        ? { ...card, yearlyPriceConfigured: false }
        : card,
    );
    await mount();
    await act(async () => state.setBillingInterval("year"));
    const button = host.querySelector<HTMLButtonElement>(
      "#plan-card-saas_pro button",
    );
    expect(button?.disabled).toBe(true);
    expect(button?.getAttribute("aria-describedby")).toBe(
      "plan-year-unavailable-saas_pro",
    );
  });
});
