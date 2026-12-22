import {
  E2E_GTM_FAMILY_OFFER_SLUG,
  ensureE2eGtmFamilyOfferAndCampaign,
  ensureE2eStripeTaxHeadOffice,
  extractCheckoutSessionIdFromUrl,
  isBillingE2eConfigured,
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

/**
 * GTM path: live offer + partner campaign → usage deep link → Checkout price
 * from offer slug (not only env default).
 */
test.describe("@billing GTM offer checkout", () => {
  test("usage deep link with offer+promo → checkout uses offer price id", {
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

    const gtm = await ensureE2eGtmFamilyOfferAndCampaign({
      promoCode: "E2EFAMILY",
    });

    const stamp = Date.now();
    const ownerEmail = `e2e-gtm-${stamp}@example.com`;
    const ownerName = "E2E GTM Captain";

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

      const usageUrl =
        `/settings/billing?plan=family&source=partner_nudge` +
        `&offer=${E2E_GTM_FAMILY_OFFER_SLUG}&promo=E2EFAMILY&utm_campaign=e2e_partner`;

      await gotoCaptain(page, usageUrl);
      const main = captainMain(page);
      await expect(main.getByText(/Family/i).first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(main.getByText(/E2EFAMILY/i).first()).toBeVisible({
        timeout: 10_000,
      });

      const surfaceRes = await page.request.get(
        "/api/billing/gtm/surface?surface=partner_nudge&planId=saas_free",
      );
      expect(surfaceRes.ok()).toBeTruthy();
      const surfaceBody = (await surfaceRes.json()) as {
        presentation?: {
          offerSlug?: string | null;
          promoCode?: string | null;
          upgradeHref?: string;
        } | null;
      };
      expect(surfaceBody.presentation?.offerSlug).toBe(
        E2E_GTM_FAMILY_OFFER_SLUG,
      );
      expect(surfaceBody.presentation?.promoCode).toBe("E2EFAMILY");
      expect(surfaceBody.presentation?.upgradeHref).toContain(
        `offer=${E2E_GTM_FAMILY_OFFER_SLUG}`,
      );

      const checkoutRes = await page.request.post(
        "/api/billing/subscriptions/checkout",
        {
          data: {
            plan: "saas_family",
            source: "partner_nudge",
            offer: E2E_GTM_FAMILY_OFFER_SLUG,
            promo: "E2EFAMILY",
            requestEarlyPerformance: true,
            acknowledgeLossOfWithdrawal: true,
          },
        },
      );
      expect(checkoutRes.ok()).toBeTruthy();
      const checkoutBody = (await checkoutRes.json()) as {
        url?: string;
        error?: string;
      };
      expect(checkoutBody.url, checkoutBody.error).toBeTruthy();

      const sessionId = extractCheckoutSessionIdFromUrl(checkoutBody.url ?? "");
      if (!sessionId) {
        throw new Error("Expected Checkout session id in redirect URL");
      }
      const session = await retrieveStripeCheckoutSession(sessionId);
      expect(session.mode).toBe("subscription");
      expect(session.metadata?.offer_slug).toBe(E2E_GTM_FAMILY_OFFER_SLUG);
      expect(session.metadata?.target_plan_id).toBe("saas_family");
      expect(session.metadata?.upgrade_source).toBe("partner_nudge");
      expect(session.metadata?.wd_request_early_perf).toBe("true");
      expect(session.metadata?.wd_ack_loss_of_right).toBe("true");
      expect(session.metadata?.wd_consent_version).toBeTruthy();

      // Expand line items to verify price matches GTM offer (env family price).
      const stripe = await import("./helpers/billing-trial").then((m) =>
        m.getStripeClientForE2e(),
      );
      const full = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ["line_items.data.price"],
      });
      const linePrice = full.line_items?.data?.[0]?.price;
      const linePriceId =
        typeof linePrice === "string" ? linePrice : linePrice?.id;
      expect(linePriceId).toBe(gtm.priceId);
    } finally {
      await deleteUserByEmailForE2e(ownerEmail);
    }
  });
});
