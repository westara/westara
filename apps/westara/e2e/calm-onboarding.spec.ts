/**
 * Calm sign-up and first screens in detail. `signup-bridge.spec.ts` guards the
 * same door on every pull request; `saas-onboarding.spec.ts` covers the earlier
 * flow, which the Ops switch brings back.
 */
import type { Page } from "@playwright/test";

import el from "../messages/el.json";
import en from "../messages/en.json";
import {
  calmSignUpForE2e,
  holdCalmSwitchForE2e,
} from "./helpers/calm-onboarding";
import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchDeploymentRuntime,
  provisionE2eCaptainAccount,
  signInCaptainForE2e,
} from "./helpers/deployment";
import { emailLinkForE2e } from "./helpers/email-link";
import { captainMain, waitForBridgeShell } from "./helpers/pages";
import { expect, test } from "./test";

const copy = en.calmOnboarding;
const messages = { en, el };
/** The words of a headline without the marks for its italic part. */
const plain = (text: string) => text.replace(/<\/?em>/g, "");
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const SHORT_PHONE = { width: 375, height: 667 };

/** The terms sentence: small print in the form body, under the button. */
const terms = (page: Page) =>
  page.locator(".auth-stage__body > .auth-stage__fine").last();

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const next = (page: Page) =>
  page.getByRole("button", { name: copy.continue, exact: true });

async function pick(page: Page, value: string) {
  await page.locator(`label:has(input[value="${value}"])`).click();
  await expect(page.locator(`input[value="${value}"]`)).toBeChecked();
}

/** Nothing may stick out sideways. */
async function expectFits(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Offer and form are one pair: headlines level, both blocks end together. */
async function expectBalanced(page: Page) {
  const gaps = await page.evaluate(() => {
    const box = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect() as DOMRect;
    const offer = box(".auth-stage__timeline");
    const form = box(".auth-stage__body");
    return {
      headline:
        box(".auth-stage__headline").bottom - box(".auth-stage__title").bottom,
      top: offer.top - form.top,
      bottom: offer.bottom - form.bottom,
      width: offer.width - form.width,
    };
  });
  for (const gap of Object.values(gaps)) expect(Math.abs(gap)).toBeLessThan(3);
}

holdCalmSwitchForE2e(true);

test.describe("calm sign-up, hosted", () => {
  test.beforeEach(async ({ page }) => {
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for SaaS",
    );
  });

  test("code on the same card, four questions, then the account form", {
    tag: "@fast",
  }, async ({ page, context }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(DESKTOP);
    const email = `e2e-calm-${Date.now()}@example.com`;
    try {
      await page.goto("/sign-up");
      const heading = (await title(page).textContent()) ?? "";
      await expect(terms(page)).toBeInViewport();
      await expectBalanced(page);
      const headingBox = await title(page).boundingBox();
      await page.locator("#signup-email").fill(email);
      await page.locator("#signup-email").press("Enter");

      // Same card: the title stays, the address stays, the code joins them.
      await expect(page.locator("#auth-email-code")).toBeVisible({
        timeout: 30_000,
      });
      await expect(title(page)).toHaveText(heading);
      expect((await title(page).boundingBox())?.y).toBe(headingBox?.y);
      await expect(page.locator("#signup-email")).toHaveValue(email);
      await expect(terms(page)).toBeInViewport();
      await expect(
        page.getByRole("button", { name: en.auth.stage.inbox.codeContinue }),
      ).toBeVisible();

      // The link opens in another tab; this one notices and moves on.
      const mail = await context.newPage();
      await mail.goto(
        await emailLinkForE2e(new URL(page.url()).origin, email),
        { waitUntil: "domcontentloaded" },
      );
      await mail.waitForURL(/\/onboarding/, { timeout: 45_000 });
      await mail.close();
      await page.bringToFront();
      // A real browser tells a tab that it is in front again; headless may not.
      await page
        .evaluate(() => window.dispatchEvent(new Event("focus")))
        .catch(() => undefined);
      await page.waitForURL(/\/onboarding/, { timeout: 45_000 });

      await expect(title(page)).toHaveText(plain(copy.name.title));
      await expect(page.locator(".captain-app-shell")).toHaveCount(0);
      await expect(next(page)).toBeDisabled();
      await page.locator("#calm-name:visible").fill("Alex");
      await expect(next(page)).toBeEnabled();
      await page.locator("#calm-name:visible").press("Enter");

      await expect(title(page)).toHaveText(plain(copy.focus.title));
      await expectFits(page);
      await pick(page, "household");
      await page.keyboard.press("Enter");

      await expect(title(page)).toHaveText(plain(copy.assistant.title));
      await pick(page, "mcp");
      await next(page).click();

      await expect(title(page)).toHaveText(plain(copy.data.title));
      await pick(page, "account");
      await next(page).click();

      // The household dashboard, with the form open and a clean address.
      await page.waitForURL(/\/bridge\/household/, { timeout: 45_000 });
      const form = page.getByTestId("account-form-sheet");
      await expect(form).toBeVisible({ timeout: 30_000 });
      expect(new URL(page.url()).searchParams.get("add")).toBeNull();
      await page.keyboard.press("Escape");
      await expect(form).toBeHidden();
      await waitForBridgeShell(page);
      await expect(captainMain(page).getByText(/Alex/).first()).toBeVisible();

      const card = page.getByTestId("calm-assistant-card");
      await expect(card).toContainText(copy.assistantCard.title);
      await expect(
        page.getByTestId("calm-assistant-card-connect"),
      ).toHaveAttribute("href", "/settings/connected-apps");
      await page.getByTestId("calm-assistant-card-dismiss").click();
      await expect(card).toHaveCount(0);

      await page.getByTestId("sidebar-help-menu").click();
      await expect(page.getByTestId("calm-help-learn")).toBeVisible();
      await page.getByTestId("calm-help-more").click();
      await expect(page.getByTestId("calm-help-export")).toBeVisible();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("calm-help-panel")).toBeHidden();

      await page.locator(".captain-sidebar-user-trigger").click();
      await expect(page.getByTestId("calm-menu-upgrade")).toBeVisible();
      await expect(page.getByTestId("calm-menu-settings")).toBeVisible();
      await expect(page.getByTestId("calm-menu-invite")).toBeVisible();
      await expect(page.getByTestId("calm-menu-email")).toHaveText(email);

      // Done means done: a reload brings neither the form nor the questions.
      await page.reload();
      await waitForBridgeShell(page);
      await expect(form).toHaveCount(0);
      await expect(card).toHaveCount(0);
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });

  for (const locale of ["en", "el"] as const) {
    test(`terms sentence sits under the button on a short phone (${locale})`, {
      tag: "@fast",
    }, async ({ page, context, baseURL }) => {
      // Scoped by URL, so it works on localhost and on any CI host.
      await context.addCookies([
        { name: "captain-locale-preference", value: locale, url: baseURL },
      ]);
      await page.setViewportSize(SHORT_PHONE);
      await page.goto("/sign-up");
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(title(page)).toHaveText(
        plain(messages[locale].auth.signUp.title),
      );
      await expect(terms(page)).toBeInViewport({ ratio: 1 });
      const links = terms(page).getByRole("link");
      expect(await links.count()).toBeGreaterThan(0);
      for (const link of await links.all()) {
        await expect(link).toBeInViewport({ ratio: 1 });
      }
      const button = await page
        .locator(".auth-stage__stack .auth-btn[type=submit]")
        .boundingBox();
      const line = await terms(page).boundingBox();
      expect(line?.y ?? 0).toBeGreaterThanOrEqual(
        (button?.y ?? 0) + (button?.height ?? 0),
      );
      expect(
        (line?.y ?? 0) - ((button?.y ?? 0) + (button?.height ?? 0)),
      ).toBeLessThan(80);
    });
  }

  test("the code screen stays on /sign-up while the code is typed", {
    tag: "@fast",
  }, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(DESKTOP);
    const email = `e2e-calm-stay-${Date.now()}@example.com`;
    try {
      await page.goto("/sign-up");
      await page.locator("#signup-email").fill(email);
      await page.locator("#signup-email").press("Enter");
      await expect(page.locator("#auth-email-code")).toBeVisible({
        timeout: 30_000,
      });
      // No mail leaves e2e. Nothing may carry this tab away to /login.
      await page.waitForTimeout(10_000);
      expect(new URL(page.url()).pathname).toBe("/sign-up");
      await expect(page.locator("#auth-email-code")).toBeVisible();
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });

  test("on a phone every question can be skipped", {
    tag: "@fast",
  }, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(PHONE);
    const email = `e2e-calm-skip-${Date.now()}@example.com`;
    try {
      await calmSignUpForE2e(page, email);

      await expect(title(page)).toHaveText(plain(copy.name.title));
      await expect(next(page)).toBeInViewport();
      await expectFits(page);
      await page.getByRole("button", { name: copy.skip }).click();
      await expect(title(page)).toHaveText(plain(copy.focus.title));
      await expect(next(page)).toBeInViewport();
      await expectFits(page);
      await page.getByRole("button", { name: copy.skip }).click();
      await expect(title(page)).toHaveText(plain(copy.assistant.title));
      await expectFits(page);
      await page.getByRole("button", { name: copy.assistant.none }).click();
      await expect(title(page)).toHaveText(plain(copy.data.title));
      await expect(next(page)).toBeInViewport();
      await expectFits(page);

      // The sample is a look, not data: labelled, and one press leaves it.
      await pick(page, "sample");
      await next(page).click();
      await expect(page.getByTestId("calm-sample")).toBeVisible();
      await expect(
        page.getByTestId("calm-sample").getByTitle(copy.sample.title),
      ).toBeInViewport();
      await expectFits(page);
      await page.getByRole("button", { name: copy.sample.exit }).click();

      await page.waitForURL(/\/bridge/, { timeout: 45_000 });
      await waitForBridgeShell(page);
      await expect(page.locator("#bridge-getting-started")).toBeVisible();
      await expect(captainMain(page).getByText(/\bYou\b,|, You\b/)).toHaveCount(
        0,
      );
      await expect(page.getByTestId("calm-assistant-card")).toHaveCount(0);
      await expect(page.getByTestId("account-form-sheet")).toHaveCount(0);
      await expectFits(page);
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });

  test("answers survive a reload", {
    tag: "@fast",
  }, async ({ page }) => {
    test.setTimeout(120_000);
    const email = `e2e-calm-reload-${Date.now()}@example.com`;
    try {
      await calmSignUpForE2e(page, email);
      await page.locator("#calm-name:visible").fill("Alex");
      await expect(next(page)).toBeEnabled();
      await next(page).click();
      await pick(page, "portfolio");
      await page.reload();
      await expect(title(page)).toHaveText(plain(copy.focus.title));
      await expect(page.locator('input[value="portfolio"]')).toBeChecked();
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });
});

test.describe("calm menus, self-hosted", () => {
  test("no upgrade and no billing link, even with the switch on", {
    tag: "@sovereign",
  }, async ({ page }) => {
    test.setTimeout(120_000);
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(
      runtime.mode !== "sovereign",
      "Requires DEPLOYMENT_MODE=sovereign",
    );
    await page.setViewportSize(DESKTOP);
    const email = `e2e-calm-self-${Date.now()}@example.com`;
    try {
      expect((await page.goto("/sign-up"))?.status()).toBe(404);
      await page.goto("/login");
      await expect(page.locator("#signin-email")).toBeVisible();
      await provisionE2eCaptainAccount(email, E2E_DEPLOYMENT_PASSWORD);
      await signInCaptainForE2e(page, email, E2E_DEPLOYMENT_PASSWORD);
      await page.goto("/bridge");
      await waitForBridgeShell(page);
      await page.locator(".captain-sidebar-user-trigger").click();
      await expect(
        page.getByTestId("captain-account-menu-sign-out"),
      ).toBeVisible();
      await expect(page.getByTestId("calm-menu-upgrade")).toHaveCount(0);
      await expect(page.locator('a[href*="/settings/billing"]')).toHaveCount(0);
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });
});
