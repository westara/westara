import { authMarketingCopy } from "./helpers/auth-marketing-copy";
import { installCookieConsentInitScript } from "./helpers/cookie-consent";
import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchDeploymentRuntime,
  markEmailVerifiedForE2e,
  signInCaptainForE2e,
} from "./helpers/deployment";
import { setGermanLocale } from "./helpers/locale";
import { BRIDGE_PAGE_HEADING } from "./helpers/pages";
import { expect, test } from "./test";

const FOCUS_HINT_EN = "Full app is on · change it in the account menu";
const FOCUS_HINT_DE = "Ganze App ist an · im Kontomenü änderbar";

/** Wizard is parked: /onboarding lands on Übersicht Einrichten. */
async function expectParkedEinrichten(
  page: import("@playwright/test").Page,
  hint: string,
) {
  const complete = page.waitForResponse(
    (res) =>
      res.url().includes("/api/onboarding/complete") &&
      res.request().method() === "POST" &&
      res.ok(),
    { timeout: 30_000 },
  );
  await page.goto("/onboarding", { waitUntil: "domcontentloaded" });
  await page.waitForURL(/\/bridge/, { timeout: 30_000 });
  expect(page.url()).toMatch(/from=onboarding/);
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
  await expect(page.getByTestId("bridge-activation-focus-hint")).toHaveText(
    hint,
    { timeout: 15_000 },
  );
  await complete;
  await expect(checklist).toHaveCount(1);
}

const auth = authMarketingCopy("en");
const authDe = authMarketingCopy("de");

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("SaaS sign-up and onboarding", () => {
  test("sign-up, verification, and onboarding reach the bridge", {
    tag: "@critical",
  }, async ({ page }) => {
    // Full funnel (register → verify → onboarding → bridge) needs headroom.
    test.setTimeout(120_000);

    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for SaaS",
    );

    await installCookieConsentInitScript(page);

    const email = `e2e-saas-${Date.now()}@example.com`;
    const displayName = "E2E SaaS Captain";

    try {
      await page.goto("/sign-up");
      await expect(
        page.getByRole("heading", { name: auth.signUp.title }),
      ).toBeVisible();
      const notesBox = page.locator("#signup-notes-consent").first();
      await expect(notesBox).toBeVisible();
      await expect(notesBox).not.toBeChecked();

      const registerRes = await page.request.post("/api/auth/register", {
        data: {
          email,
          password: E2E_DEPLOYMENT_PASSWORD,
          displayName,
        },
      });
      // 500 = account created but Resend unavailable in CI — still valid for this flow.
      expect([200, 500]).toContain(registerRes.status());

      await markEmailVerifiedForE2e(email);

      await page.goto(`/verify-email?email=${encodeURIComponent(email)}`);
      await expect(
        page.getByRole("heading", { name: auth.verifyEmail.headline }),
      ).toBeVisible();
      await expect(
        page.getByText(auth.verifyEmail.subtitlePending),
      ).toBeVisible();

      // Credentials API only — do not use signInEphemeralCaptainForE2e here:
      // that helper marks onboarding complete (shared-captain path).
      await expect(async () => {
        await signInCaptainForE2e(
          page,
          email,
          E2E_DEPLOYMENT_PASSWORD,
          "/onboarding",
        );
      }).toPass({ timeout: 45_000 });

      // Preference wizard is parked. /onboarding opens Einrichten.
      await expectParkedEinrichten(page, FOCUS_HINT_EN);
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
      await expect(
        page.locator("#signup-notes-consent").first(),
      ).not.toBeChecked();

      const registerRes = await page.request.post("/api/auth/register", {
        data: {
          email,
          password: E2E_DEPLOYMENT_PASSWORD,
          displayName,
        },
      });
      expect([200, 500]).toContain(registerRes.status());

      await markEmailVerifiedForE2e(email);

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

    await installCookieConsentInitScript(page);
    const email = `e2e-saas-import-${Date.now()}@example.com`;

    try {
      const registerRes = await page.request.post("/api/auth/register", {
        data: {
          email,
          password: E2E_DEPLOYMENT_PASSWORD,
          displayName: "E2E Import Captain",
        },
      });
      expect([200, 500]).toContain(registerRes.status());
      await markEmailVerifiedForE2e(email);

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

    await installCookieConsentInitScript(page);
    const email = `e2e-saas-hh-import-${Date.now()}@example.com`;

    try {
      const registerRes = await page.request.post("/api/auth/register", {
        data: {
          email,
          password: E2E_DEPLOYMENT_PASSWORD,
          displayName: "E2E HH Import Captain",
        },
      });
      expect([200, 500]).toContain(registerRes.status());
      await markEmailVerifiedForE2e(email);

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
