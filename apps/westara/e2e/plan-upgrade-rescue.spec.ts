import {
  isBillingE2eConfigured,
  resetE2eHouseholdBillingToFree,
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

test.describe("@billing plan upgrade rescue deep links", () => {
  test("household usage accepts solo plan and quota_symbols source params", {
    tag: "@critical",
  }, async ({ page }) => {
    await gotoCaptain(page, "/settings/billing?plan=solo&source=quota_symbols");
    await expect(page).toHaveURL(/\/settings\/billing/);
    await expect(page).toHaveURL(/plan=solo/);
    await expect(page).toHaveURL(/source=quota_symbols/);
  });

  test("free captain deep link highlights Solo plan with trial line", {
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

    const stamp = Date.now();
    const ownerEmail = `e2e-rescue-${stamp}@example.com`;
    const ownerName = "E2E Rescue Captain";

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

      await gotoCaptain(
        page,
        "/settings/billing?plan=solo&source=quota_watchlist",
      );

      const main = captainMain(page);
      await expect(main.getByText(/Solo/i).first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        main
          .getByText(
            /free trial\s*[—–-]\s*no credit card required|kostenlos testen\s*[—–-]\s*keine kreditkarte nötig/i,
          )
          .first(),
      ).toBeVisible();
      // Plans H2 is sr-only; the segmented tab is the visible control.
      await expect(
        main
          .getByRole("button", { name: /^(Plans|Tarife)$/i })
          .or(main.getByRole("tab", { name: /^(Plans|Tarife)$/i }))
          .first(),
      ).toBeVisible();

      // Review & pay: combined Widerruf gate before checkout.
      const upgradeSolo = main.getByRole("button", {
        name: /Upgrade to Solo|Auf Solo upgraden/i,
      });
      await expect(upgradeSolo.first()).toBeVisible({ timeout: 15_000 });
      await upgradeSolo.first().click();

      const dialog = page.getByRole("alertdialog");
      await expect(
        dialog.getByRole("heading", {
          name: /Review & pay|Prüfen & bezahlen/i,
        }),
      ).toBeVisible({ timeout: 10_000 });

      await expect(dialog.getByText(/Starts |Startet /).first()).toBeVisible();

      // Dual-rail: Card (Stripe) / Karte (Stripe); single-rail: Continue / Zur Zahlung.
      const continuePay = dialog.getByRole("button", {
        name: /Continue to payment|Zur Zahlung|Card \(Stripe\)|Karte \(Stripe\)/i,
      });
      // Primary continue (or dual-rail Card) stays disabled until consent.
      await expect(continuePay.first()).toBeDisabled();

      const consent = dialog.getByRole("checkbox");
      await expect(consent).toBeVisible();
      await consent.check();
      await expect(continuePay.first()).toBeEnabled();
    } finally {
      await deleteUserByEmailForE2e(ownerEmail);
    }
  });
});
