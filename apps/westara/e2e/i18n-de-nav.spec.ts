import type { BrowserContext, Page } from "@playwright/test";

import esAuth from "../lib/i18n/namespace-snippets/auth-marketing-es.json";
import {
  authMarketingCopy,
  plainHeadline,
} from "./helpers/auth-marketing-copy";
import { setCaptainLocaleCookie, setGermanLocale } from "./helpers/locale";
import { gotoCaptain } from "./helpers/navigation";
import { expect, test } from "./test";

const authDe = authMarketingCopy("de");
const ES_LOGIN_TITLE = plainHeadline(esAuth.auth.stage.login.title);

/**
 * Cookie is request source of truth; also PATCH profile so multi-device
 * preference stays aligned for authenticated E2E captains.
 */
async function applyGermanLocaleForCaptain(
  page: Page,
  context: BrowserContext,
) {
  await setGermanLocale(context);
  const response = await page.request.patch("/api/settings/locale", {
    data: { locale: "de" },
  });
  expect(response.ok()).toBe(true);
}

test.describe("German locale — authenticated captain", () => {
  test.beforeEach(async ({ page, context }) => {
    await applyGermanLocaleForCaptain(page, context);
  });

  test.afterEach(async ({ page }) => {
    const response = await page.request.patch("/api/settings/locale", {
      data: { locale: "en" },
    });
    expect(response.ok()).toBe(true);
  });

  // Demoted from @critical in #301 to admit stale-cookie clear-stale (auth).
  // Nav labels stay covered by messages/{locale}.json pins + this fast e2e.
  test("sidebar shows German nav labels", async ({ page }) => {
    await gotoCaptain(page, "/bridge");

    // Locale-aware aria-label: EN "Main navigation" · DE "Hauptnavigation".
    const nav = page.getByRole("navigation", {
      name: /Main navigation|Hauptnavigation|Captain-Navigation/i,
    });
    // „Übersicht“ heads its two dashboards (2026-12-21); it is not a link.
    await expect(nav.getByRole("region", { name: "Übersicht" })).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Vermögen", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Haushalt", exact: true }),
    ).toBeVisible();
    await expect(nav.getByRole("link", { name: "Konten" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Finanzwerte" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Depotumsätze" })).toBeVisible();
    // Radar (Beobachtung) is ops-staff preview only while coming soon.
    await expect(nav.getByRole("link", { name: "Beobachtung" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Home" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Start" })).toHaveCount(0);
    // Category heading above portfolio destinations (not the bridge link).
    await expect(nav.getByRole("region", { name: "Anlagen" })).toBeVisible();
  });

  test("bridge page shell greets in German", async ({ page }) => {
    await gotoCaptain(page, "/bridge");

    // The greeting is the dashboard's big heading; its name is the label.
    await expect(
      page.getByRole("heading", {
        name: /^(Guten Morgen|Guten Tag|Guten Abend|Gute Nacht)(, .+)?$/,
      }),
    ).toBeVisible();
    // Mark age sits on the refresh row. The page does not print a clock.
    await expect(page.getByText(/Stand heute \d{2}:\d{2}/)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Overview", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Familienvermögen", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", {
        name: /Familienvermögen & Investitionen|Family wealth & investments/,
      }),
    ).toHaveCount(0);
  });

  test("budget actuals page shows German shell title", async ({ page }) => {
    await gotoCaptain(page, "/budget/spend");

    await expect(
      page.getByRole("heading", { name: "Einnahmen & Ausgaben" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Actuals" })).toHaveCount(0);
  });

  test("help and learn uses German product voice, not English calques", async ({
    page,
  }) => {
    await gotoCaptain(page, "/help");

    await expect(
      page.getByRole("heading", { name: "Hilfe & Lernen" }),
    ).toBeVisible();
    await expect(page.getByText("Nach Thema")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Erste Schritte", exact: true }),
    ).toBeVisible();

    await gotoCaptain(page, "/help?item=start-setup-order");
    await expect(
      page.getByRole("heading", {
        name: "In welcher Reihenfolge richte ich Westara ein?",
      }),
    ).toBeVisible();
    await expect(page.getByText("Familien-Tarif").first()).toBeVisible();
    await expect(page.getByText("Free-Tarif")).toHaveCount(0);
    await expect(page.getByText("Family-Tarif")).toHaveCount(0);
    await expect(page.getByText("Hüllen")).toHaveCount(0);
    await expect(page.getByText("Erstes Live-Bild")).toHaveCount(0);
  });
});

test.describe("German locale — public marketing", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeEach(async ({ context }) => {
    await setGermanLocale(context);
  });

  test("signed-out help redirects to marketing or login (German locale cookie)", async ({
    page,
  }) => {
    await page.goto("/help");

    // Soft cutover → marketing-web help (often still English in local e2e).
    const marketingNav = page.getByRole("navigation", {
      name: "Marketing site",
    });
    if (await marketingNav.isVisible().catch(() => false)) {
      await expect(
        page.getByRole("heading", {
          name: /Answers for your money|Antworten für dein Geld|Help & FAQ|Hilfe & FAQ/i,
        }),
      ).toBeVisible();
      return;
    }

    // Product /help is in-app only — signed-out lands on login.
    await expect(page).toHaveURL(/\/login/);
  });

  test("welcome aliases to marketing home or product login", async ({
    page,
  }) => {
    await page.goto("/welcome");

    const marketingNav = page.getByRole("navigation", {
      name: "Marketing site",
    });
    if (await marketingNav.isVisible().catch(() => false)) {
      await expect(page.locator("body")).toBeVisible();
      return;
    }

    await expect(page).toHaveURL(/\/login/);
  });

  test("login page shows German form labels", async ({ page }) => {
    await page.goto("/login");

    // One page title only.
    await expect(
      page.getByRole("heading", {
        name: plainHeadline(authDe.stage.login.title),
        level: 1,
      }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(
      page.getByRole("heading", {
        name: authDe.marketing.brand.headline,
      }),
    ).toHaveCount(0);

    // SaaS opens passwordless-first when the server can send mail; switching to
    // password reveals the password form. Without mail (CI) it opens there.
    const canSendMail = await page.locator("#magic-email").isVisible();
    if (canSendMail) {
      await expect(
        page.getByRole("button", {
          name: authDe.stage.login.sendLink,
          exact: true,
        }),
      ).toBeVisible();
      await page.getByTestId("login-use-password").click();
    }

    await expect(page.locator("#signin-email")).toBeVisible();
    await expect(page.locator("#signin-password")).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: authDe.login.views.signin,
        exact: true,
      }),
    ).toBeVisible();

    const forgotPassword = page.getByRole("button", {
      name: authDe.login.forgotPassword,
      exact: true,
    });
    if (!canSendMail) {
      // No link can be sent, so the page says how to recover instead.
      await expect(
        page.getByText(authDe.stage.login.noEmailRecoveryHint, { exact: true }),
      ).toBeVisible();
      await expect(forgotPassword).toHaveCount(0);
      return;
    }

    // Forgot-password sits under the password field.
    await expect(forgotPassword).toBeVisible();
    await forgotPassword.click();
    await expect(page.locator("#magic-email")).toBeVisible();
    await expect(page.locator("#signin-password")).toHaveCount(0);
  });
});

test.describe("Spanish locale — public auth funnel", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeEach(async ({ context }) => {
    await setCaptainLocaleCookie(context, "es");
  });

  test("login shows Spanish conversion copy with es cookie", async ({
    page,
  }) => {
    await page.goto("/login");

    // Soft cutover may send welcome marketing elsewhere — stay on product login.
    if (!page.url().includes("/login")) {
      await page.goto("/login");
    }

    // Primary CTA (email-link default on SaaS or password on self-hosted)
    await expect(
      page
        .getByRole("button", {
          name: /Enviar enlace|Iniciar sesión|Signing in|Anmelden|Sign in/i,
        })
        .first(),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      ES_LOGIN_TITLE,
    );
  });
});
