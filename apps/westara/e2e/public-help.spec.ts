import { withCaptainPwaSourcePath } from "@/lib/captain/core/pwa-display-shared";

import { loginAsCaptain } from "./helpers/auth";
import { installCookieConsentInitScript } from "./helpers/cookie-consent";
import { fetchDeploymentRuntime } from "./helpers/deployment";
import { gotoCaptain } from "./helpers/navigation";
import { captainMain } from "./helpers/pages";
import { expect, test } from "./test";

test.describe("installed PWA signed-out routing", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("home, welcome, plans, and help stay on product login", async ({
    page,
  }) => {
    await installCookieConsentInitScript(page);

    for (const path of ["/", "/welcome", "/plans", "/help"]) {
      await page.goto(withCaptainPwaSourcePath(path));
      await expect(page).toHaveURL(/\/login/);
      // PR #535 renamed the login h1 to "Welcome back." / "Willkommen zurück.".
      await expect(
        page.getByRole("heading", {
          name: /Welcome back|Willkommen zur(ü|ue)ck/i,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Sign in|Anmelden/i }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Marketing site" }),
      ).toHaveCount(0);
    }
  });
});

test.describe("signed-out /help", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  /** Soft cutover lands marketing-web (same path /help, different chrome). */
  async function isMarketingWebHelp(page: import("@playwright/test").Page) {
    return page
      .getByRole("navigation", { name: "Marketing site" })
      .isVisible()
      .catch(() => false);
  }

  test("signed-out help goes to marketing or login (not marketing chrome on product)", {
    tag: "@critical",
  }, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await installCookieConsentInitScript(page);
    await page.goto("/help");

    if (await isMarketingWebHelp(page)) {
      await expect(
        page.getByRole("heading", {
          name: /Answers for your money|Antworten für dein Geld|Help & FAQ|Hilfe & FAQ/i,
        }),
      ).toBeVisible();
      return;
    }

    // No cutover: product /help requires session → login with return URL.
    await expect(page).toHaveURL(/\/login/);
    const callback = new URL(page.url()).searchParams.get("callbackUrl");
    expect(callback === "/help" || callback?.startsWith("/help")).toBeTruthy();
  });

  test("signed-out help deep-link preserves query on login or marketing", async ({
    page,
  }) => {
    await installCookieConsentInitScript(page);
    await page.goto("/help?q=grok+privacy");

    if (await isMarketingWebHelp(page)) {
      await expect(page.locator("main")).toBeVisible();
      return;
    }

    await expect(page).toHaveURL(/\/login/);
    const callback = new URL(page.url()).searchParams.get("callbackUrl") ?? "";
    expect(decodeURIComponent(callback)).toMatch(/\/help/);
    expect(decodeURIComponent(callback)).toMatch(/q=/);
  });
});

test.describe("signed-in product help", () => {
  // This file runs under marketing-public (empty storageState). Signed-in
  // assertions need a real captain session — log in per test.
  test.beforeEach(async ({ page }) => {
    await loginAsCaptain(page);
  });

  test("in-app help opens inside captain shell", {
    tag: "@critical",
  }, async ({ page }) => {
    await gotoCaptain(page, "/help");

    const main = captainMain(page);
    await expect(
      main.getByRole("heading", {
        name: /Help & Learn|Hilfe & Lernen|Help & FAQ|Hilfe & FAQ/i,
      }),
    ).toBeVisible();
    // Scope to main — a hidden off-main node can also carry this test id during RSC.
    await expect(main.getByTestId("captain-help-faq")).toBeVisible();
    // Learn center home shows topic collections.
    await expect(
      main.getByRole("heading", {
        name: /Browse by topic|Nach Thema|Collections|Bereiche/i,
      }),
    ).toBeVisible();
    // No marketing site chrome or conversion CTAs.
    await expect(
      page.getByRole("navigation", { name: "Marketing site" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", {
        name: /Get started free|Kostenlos starten|Try free|Kostenlos testen/i,
      }),
    ).toHaveCount(0);
    // Product surface must not deep-link conversion routes.
    await expect(page.locator('a[href="/sign-up"]')).toHaveCount(0);
    await expect(page.locator('a[href="/welcome"]')).toHaveCount(0);
    await expect(page.locator('a[href*="/settings/billing"]')).not.toHaveCount(
      0,
    );
  });

  test("help search deep-link lists a matching guide", async ({ page }) => {
    await gotoCaptain(page, "/help?q=grok+privacy");

    const main = captainMain(page);
    await expect(main.getByTestId("captain-help-faq")).toBeVisible();
    const guideTitle = /What does Ask Westara send|Was sendet Westara fragen/i;
    await expect(
      main.locator(".help-guide-row").filter({ hasText: guideTitle }),
    ).toBeVisible();
    await expect(main.getByTestId("help-ask-submit")).toBeVisible();
    await expect(
      main.getByText(/From this page|Von dieser Seite/i),
    ).toHaveCount(0);
  });

  test("help item deep-link opens a guide article", async ({ page }) => {
    await gotoCaptain(page, "/help?item=security-encryption");

    const main = captainMain(page);
    await expect(main.getByTestId("captain-help-faq")).toBeVisible();
    await expect(main.locator("#help-article")).toBeVisible();
    // Title only — body headings like "Who can see it" also match a broad regex.
    await expect(main.locator("#help-article-title")).toHaveText(
      /who can see my data\?|wer kann meine daten sehen\?/i,
    );
  });

  test("open-banking safety guide answers money and password fears", async ({
    page,
  }) => {
    await gotoCaptain(page, "/help?item=security-open-banking");

    const main = captainMain(page);
    await expect(main.getByTestId("captain-help-faq")).toBeVisible();
    await expect(main.locator("#help-article")).toBeVisible();
    await expect(
      main.getByRole("heading", {
        name: /connecting my bank safe|Bankverbindung sicher/i,
      }),
    ).toBeVisible();
    await expect(
      main.getByText(/cannot move money|kein Geld bewegen/i),
    ).toBeVisible();
    await expect(
      main.getByText(
        /No bank passwords, PINs, or TANs are stored here|Keine Bankpasswörter, PINs oder TANs liegen hier/i,
      ),
    ).toBeVisible();
  });

  test("guide thumbs vote posts and shows thanks", async ({ page }) => {
    await gotoCaptain(page, "/help?item=security-encryption");

    const main = captainMain(page);
    await expect(main.locator("#help-article")).toBeVisible();
    await expect(
      main.getByText(/Was this helpful\?|War das hilfreich\?/),
    ).toBeVisible();

    const voteResponse = page.waitForResponse(
      (res) =>
        res.url().includes("/api/help/useful") &&
        res.request().method() === "POST",
    );

    await main.getByRole("button", { name: /^(Yes|Ja)$/ }).click();

    const res = await voteResponse;
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { ok?: boolean };
    expect(body.ok).toBe(true);

    await expect(
      main.getByText(/Thanks for the feedback|Danke für dein Feedback/),
    ).toBeVisible();
    await expect(main.getByRole("button", { name: /^(Yes|Ja)$/ })).toHaveCount(
      0,
    );
  });
});

test("deployment runtime still reports mode", async ({ page }) => {
  // Sanity for critical suite when only this file is filtered.
  const runtime = await fetchDeploymentRuntime(page.request);
  expect(runtime.mode === "saas" || runtime.mode === "sovereign").toBeTruthy();
});
