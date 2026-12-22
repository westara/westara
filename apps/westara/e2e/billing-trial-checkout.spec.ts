import {
  buildCheckoutCompletedEvent,
  cancelE2eStripeSubscription,
  clearE2eBillingAnalyticsCapture,
  countBillingAnalyticsEvent,
  createE2eTrialSubscription,
  ensureE2eStripeTaxHeadOffice,
  extractCheckoutSessionIdFromUrl,
  getHouseholdBillingState,
  isBillingE2eConfigured,
  postStripeWebhookEvent,
  readE2eBillingAnalyticsCapture,
  resetE2eHouseholdBillingToFree,
  retrieveStripeCheckoutSession,
} from "./helpers/billing-trial";
import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchDeploymentRuntime,
  provisionOnboardingCaptainForE2e,
  signInEphemeralCaptainForE2e,
} from "./helpers/deployment";
import { householdIdFromOverview } from "./helpers/household-invite";
import { gotoCaptain } from "./helpers/navigation";
import { captainMain } from "./helpers/pages";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("@billing trial checkout", () => {
  test("partner nudge deep link → Family checkout → trialing webhook", {
    tag: "@billing",
  }, async ({ page }) => {
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for ephemeral E2E users",
    );
    test.skip(
      !isBillingE2eConfigured(),
      "Requires STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_SAAS_FAMILY, STRIPE_SUBSCRIPTIONS_ENABLED=true",
    );
    await ensureE2eStripeTaxHeadOffice();

    const stamp = Date.now();
    const ownerEmail = `e2e-billing-owner-${stamp}@example.com`;
    const ownerName = "E2E Billing Owner";
    const eventId = `evt_e2e_billing_${stamp}`;
    let subscriptionId: string | null = null;

    clearE2eBillingAnalyticsCapture();

    try {
      await provisionOnboardingCaptainForE2e(
        ownerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        ownerName,
      );
      await signInEphemeralCaptainForE2e(
        page,
        ownerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        "/onboarding",
      );

      const onboardRes = await page.request.post("/api/onboarding/complete", {
        data: {
          profile: {
            displayName: ownerName,
            baseCurrency: "EUR",
            timezone: "Europe/Berlin",
          },
          portfolioChoice: "fresh",
          captainFocus: "household",
        },
      });
      expect(onboardRes.ok()).toBeTruthy();

      const householdRes = await page.request.get("/api/settings/household");
      expect(householdRes.ok()).toBeTruthy();
      const householdBody = (await householdRes.json()) as {
        overview?: { id: string; ownerId: string };
      };
      const ids = householdIdFromOverview(householdBody);
      if (!ids) {
        throw new Error("Expected household overview for billing owner");
      }

      await resetE2eHouseholdBillingToFree(ids.householdId);
      // Signup trial already logged billing.trial_started — isolate checkout.
      clearE2eBillingAnalyticsCapture();

      // Partner nudge deep link — same URL Bridge CTA uses for Family upgrade.
      await gotoCaptain(
        page,
        "/settings/billing?plan=family&source=partner_nudge",
      );
      const main = captainMain(page);
      await expect(main.getByText(/Family/i).first()).toBeVisible({
        timeout: 15_000,
      });

      const checkoutRes = await page.request.post(
        "/api/billing/subscriptions/checkout",
        {
          data: {
            plan: "saas_family",
            source: "partner_nudge",
            requestEarlyPerformance: true,
            acknowledgeLossOfWithdrawal: true,
          },
        },
      );
      expect(checkoutRes.ok()).toBeTruthy();
      const checkoutBody = (await checkoutRes.json()) as { url?: string };
      const checkoutUrl = checkoutBody.url;
      if (!checkoutUrl) {
        throw new Error("Checkout response missing Stripe redirect url");
      }

      const sessionId = extractCheckoutSessionIdFromUrl(checkoutUrl);
      if (!sessionId) {
        throw new Error("Could not parse Stripe checkout session id from url");
      }

      const session = await retrieveStripeCheckoutSession(sessionId);
      expect(session.metadata?.upgrade_source).toBe("partner_nudge");
      expect(session.metadata?.target_plan_id).toBe("saas_family");
      expect(session.metadata?.household_id).toBe(ids.householdId);
      // § 356 Abs. 5 dual consent must survive into Checkout session metadata.
      expect(session.metadata?.wd_request_early_perf).toBe("true");
      expect(session.metadata?.wd_ack_loss_of_right).toBe("true");
      expect(session.metadata?.wd_consent_version).toBeTruthy();
      // Free trial is Solo-only (1 Oct 2026): Family Checkout charges today.
      expect(session.payment_method_collection).toBe("always");

      const trial = await createE2eTrialSubscription({
        householdId: ids.householdId,
        ownerEmail,
        ownerUserId: ids.ownerId,
      });
      subscriptionId = trial.subscriptionId;

      const webhookEvent = buildCheckoutCompletedEvent({
        eventId,
        sessionId,
        customerId: trial.customerId,
        subscriptionId: trial.subscriptionId,
        householdId: ids.householdId,
        userId: ids.ownerId,
      });

      const firstWebhook = await postStripeWebhookEvent(
        page.request,
        webhookEvent,
      );
      expect(firstWebhook.ok).toBeTruthy();

      await expect
        .poll(async () => getHouseholdBillingState(ids.householdId), {
          timeout: 20_000,
        })
        .toMatchObject({
          planId: "saas_family",
          subscriptionStatus: "trialing",
        });

      const analyticsAfterFirst = readE2eBillingAnalyticsCapture();
      expect(
        analyticsAfterFirst.some(
          (row) =>
            row.event === "billing.checkout_started" &&
            row.source === "partner_nudge" &&
            row.planId === "saas_family",
        ),
      ).toBeTruthy();
      expect(
        countBillingAnalyticsEvent(
          analyticsAfterFirst,
          "billing.trial_started",
        ),
      ).toBe(1);
      expect(
        countBillingAnalyticsEvent(
          analyticsAfterFirst,
          "billing.upgraded_to_family",
        ),
      ).toBe(1);

      // Stripe retry — same event id must not duplicate funnel events.
      const retryWebhook = await postStripeWebhookEvent(
        page.request,
        webhookEvent,
      );
      expect(retryWebhook.ok).toBeTruthy();

      const analyticsAfterRetry = readE2eBillingAnalyticsCapture();
      expect(
        countBillingAnalyticsEvent(
          analyticsAfterRetry,
          "billing.trial_started",
        ),
      ).toBe(1);
      expect(
        countBillingAnalyticsEvent(
          analyticsAfterRetry,
          "billing.upgraded_to_family",
        ),
      ).toBe(1);

      const billingAfterRetry = await getHouseholdBillingState(ids.householdId);
      expect(billingAfterRetry?.subscriptionStatus).toBe("trialing");
      expect(billingAfterRetry?.planId).toBe("saas_family");
    } finally {
      if (subscriptionId) {
        await cancelE2eStripeSubscription(subscriptionId);
      }
      await deleteUserByEmailForE2e(ownerEmail);
    }
  });
});
