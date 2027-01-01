/**
 * The earlier sign-up, with the calm one turned off in Ops: an inbox step, then
 * straight to the setup list on Overview.
 */
import { authMarketingCopy } from "./helpers/auth-marketing-copy";
import { holdCalmSwitchForE2e } from "./helpers/calm-onboarding";
import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchDeploymentRuntime,
  markEmailVerifiedForE2e,
  signInCaptainForE2e,
} from "./helpers/deployment";
import { signUpByEmailLinkForE2e } from "./helpers/email-link";
import { setGermanLocale } from "./helpers/locale";
import { BRIDGE_PAGE_HEADING } from "./helpers/pages";
import { expect, test } from "./test";

const FOCUS_HINT_EN = "Full app is on · change it in the account menu";
const FOCUS_HINT_DE = "Ganze App ist an · im Kontomenü änderbar";

/**
 * Test-fixture setup only: creates a verified password captain via the API so
 * downstream onboarding/focus assertions do not repeat the full email-link
 * ceremony. The real SaaS email-link signup path is covered by the primary
 * `@critical` test below.
 */
async function createVerifiedCaptainFixture(
  page: import("@playwright/test").Page,
  email: string,
  displayName: string,
) {
  const registerRes = await page.request.post("/api/auth/register", {
    data: {
      email,
      password: E2E_DEPLOYMENT_PASSWORD,
      displayName,
    },
  });
  // 500 = account created but Resend unavailable in CI — still valid for this fixture.
  expect([200, 500]).toContain(registerRes.status());
  await markEmailVerifiedForE2e(email);
}

/** Wizard is parked: /onboarding lands on Übersicht Einrichten. */
async function expectParkedEinrichten(
  page: import("@playwright/test").Page,
  _hint?: string,
  options: { navigateToOnboarding?: boolean } = {},
) {
  const complete = page.waitForResponse(
    (res) =>
      res.url().includes("/api/onboarding/complete") &&
      res.request().method() === "POST" &&
      res.ok(),
    { timeout: 30_000 },
  );
  if (options.navigateToOnboarding !== false) {
    await page.goto("/onboarding", { waitUntil: "domcontentloaded" });
  }
  await page.waitForURL(/\/bridge/, { timeout: 30_000 });
  expect(page.url()).toMatch(/setup=1/);
  await expect(
    page.getByRole("heading", { name: "What do you want Westara for?" }),
  ).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "You're ready" })).toHaveCount(
    0,
  );
  const checklist = page.locator("#bridge-getting-started");
  await expect(checklist).toHaveCount(1, { timeout: 15_000 });
  await expect(checklist).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("bridge-activation-focus-hint")).toHaveCount(0);
  await complete;
  await expect(checklist).toHaveCount(1);
}

const auth = authMarketingCopy("en");
const authDe = authMarketingCopy("de");

test.use({ storageState: { cookies: [], origins: [] } });
holdCalmSwitchForE2e(false);

test.describe("SaaS sign-up and onboarding", () => {
  test("email-link sign-up, confirmation, and onboarding reach the bridge", {
    tag: "@critical",
  }, async ({ page }) => {
    // Full real SaaS funnel (/sign-up → email link → /auth/confirm → callback → /bridge).
    test.setTimeout(120_000);

    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for SaaS",
    );

    const email = `e2e-saas-${Date.now()}@example.com`;

    try {
      await page.goto("/sign-up");
      await expect(
        page.getByRole("heading", { name: auth.signUp.title }),
      ).toBeVisible();
      // One field. The emailed link replaces the password.
      await expect(page.locator("#signup-email")).toBeVisible();
      await expect(page.locator("form input")).toHaveCount(1);

      const complete = page.waitForResponse(
        (res) =>
          res.url().includes("/api/onboarding/complete") &&
          res.request().method() === "POST" &&
          res.ok(),
        { timeout: 45_000 },
      );

      // Real SaaS signup: submit email on /sign-up → inbox step → /auth/confirm → callback → /bridge.
      await signUpByEmailLinkForE2e(page, email);

      await page.waitForURL(/\/bridge/, { timeout: 30_000 });
      expect(page.url()).toMatch(/setup=1/);
      await expect(
        page.getByRole("heading", { name: "What do you want Westara for?" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("heading", { name: "You're ready" }),
      ).toHaveCount(0);

      const checklist = page.locator("#bridge-getting-started");
      await expect(checklist).toHaveCount(1, { timeout: 15_000 });
      await expect(checklist).toBeVisible({ timeout: 15_000 });
      await expect(
        page.getByTestId("bridge-activation-focus-hint"),
      ).toHaveCount(0);
      await complete;
      await expect(checklist).toHaveCount(1);

      await expect(
        page.getByRole("heading", { name: BRIDGE_PAGE_HEADING }),
      ).toBeVisible();
      await expect(page.getByText("Runtime Error")).toHaveCount(0);
      await expect(page.getByText("PROFILE_NOT_FOUND")).toHaveCount(0);
      await expect(page.getByText(/broker CSV|bank export/i)).toHaveCount(0);
      await expect(page.getByText(/starter content|sample data/i)).toHaveCount(
        0,
      );
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });

  test("German sign-up keeps German onboarding", {
    tag: "@critical",
  }, async ({ page, context }) => {
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for SaaS",
    );

    await setGermanLocale(context);

    const email = `e2e-saas-de-${Date.now()}@example.com`;
    const displayName = "E2E DE Captain";

    try {
      await page.goto("/sign-up");
      await expect(
        page.getByRole("heading", { name: authDe.signUp.title }),
      ).toBeVisible();

      // Fixture setup via /api/auth/register (real email-link signup is tested above).
      await createVerifiedCaptainFixture(page, email, displayName);

      await expect(async () => {
        await signInCaptainForE2e(
          page,
          email,
          E2E_DEPLOYMENT_PASSWORD,
          "/onboarding",
        );
      }).toPass({ timeout: 45_000 });

      await expectParkedEinrichten(page, FOCUS_HINT_DE);
      await expect(
        page.getByRole("heading", {
          name: "Wofür möchtest du Westara nutzen?",
        }),
      ).toHaveCount(0);
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });

  /**
   * Parked /onboarding opens Overview Einrichten (not @critical — keeps PR net ≤15).
   */
  test("parked onboarding opens Overview setup", {
    tag: "@fast",
  }, async ({ page }) => {
    test.setTimeout(120_000);
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for SaaS",
    );

    const email = `e2e-saas-import-${Date.now()}@example.com`;

    try {
      // Fixture setup via /api/auth/register (real email-link signup is tested above).
      await createVerifiedCaptainFixture(page, email, "E2E Import Captain");

      await expect(async () => {
        await signInCaptainForE2e(
          page,
          email,
          E2E_DEPLOYMENT_PASSWORD,
          "/onboarding",
        );
      }).toPass({ timeout: 45_000 });

      await expectParkedEinrichten(page, FOCUS_HINT_EN);
      await expect(
        page.getByRole("button", { name: "Import a file now", exact: true }),
      ).toHaveCount(0);
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });

  test("parked onboarding keeps App-Fokus in the account menu", {
    tag: "@fast",
  }, async ({ page }) => {
    test.setTimeout(120_000);
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for SaaS",
    );

    const email = `e2e-saas-hh-import-${Date.now()}@example.com`;

    try {
      // Fixture setup via /api/auth/register (real email-link signup is tested above).
      await createVerifiedCaptainFixture(page, email, "E2E HH Import Captain");

      await expect(async () => {
        await signInCaptainForE2e(
          page,
          email,
          E2E_DEPLOYMENT_PASSWORD,
          "/onboarding",
        );
      }).toPass({ timeout: 45_000 });

      await expectParkedEinrichten(page, FOCUS_HINT_EN);
      await page.getByRole("button", { name: /account menu/i }).click();
      await expect(
        page.getByTestId("captain-account-menu-app-focus"),
      ).toBeVisible();
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });
});
