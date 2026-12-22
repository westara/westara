import type { Locator, Page } from "@playwright/test";

import { authMarketingCopy } from "./helpers/auth-marketing-copy";
import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchDeploymentRuntime,
  markEmailVerifiedForE2e,
  signInCaptainForE2e,
} from "./helpers/deployment";
import {
  captainMain,
  isBridgeHomePathname,
  waitForBridgeShell,
} from "./helpers/pages";
import { dismissWhatsNewIfPresent } from "./helpers/whats-new";
import { expect, test } from "./test";

const auth = authMarketingCopy("en");

/** Healthy post-signup path is a handful of hops; a /login loop exceeds this. */
const MAX_MAIN_FRAME_NAVIGATIONS_AFTER_SIGNUP = 8;

const RESEND_UNAVAILABLE_ERROR =
  /Account created but we could not send the verification email/i;

test.use({ storageState: { cookies: [], origins: [] } });

async function fillControlledInput(locator: Locator, value: string) {
  await locator.click();
  await locator.fill(value);
  await expect(locator).toHaveValue(value, { timeout: 5_000 });
}

function pathnameOf(url: string): string {
  return new URL(url).pathname;
}

function recordMainFrameNavigations(page: Page): string[] {
  const urls: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    urls.push(frame.url());
  });
  return urls;
}

async function expectBridgeRendered(page: Page) {
  await waitForBridgeShell(page);
  await expect(page.getByText("Runtime Error")).toHaveCount(0);
  await expect(page.getByText("PROFILE_NOT_FOUND")).toHaveCount(0);
  await expect(page.getByText(/profile not found/i)).toHaveCount(0);
}

test("fresh signup reaches /bridge without a login loop", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(120_000);

  const runtime = await fetchDeploymentRuntime(page.request);
  test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
  test.skip(
    !runtime.registrationEnabled,
    "Requires registration enabled for SaaS",
  );

  const email = `e2e-signup-bridge-${Date.now()}@example.com`;
  const displayName = "E2E Signup Bridge";
  const navigations = recordMainFrameNavigations(page);

  try {
    await page.goto("/sign-up");
    await expect(
      page.getByRole("heading", { name: auth.signUp.title }),
    ).toBeVisible();

    await fillControlledInput(page.locator("#signup-name"), displayName);
    await fillControlledInput(page.locator("#signup-email"), email);
    await fillControlledInput(
      page.locator("#signup-password"),
      E2E_DEPLOYMENT_PASSWORD,
    );

    const createAccount = page.getByRole("button", {
      name: auth.login.createAccount,
      exact: true,
    });
    await expect(createAccount).toBeEnabled({ timeout: 15_000 });

    const registerRes = page.waitForResponse(
      (res) =>
        res.url().includes("/api/auth/register") &&
        res.request().method() === "POST",
      { timeout: 30_000 },
    );
    await createAccount.click();
    const register = await registerRes;
    const registerStatus = register.status();
    if (registerStatus === 500) {
      const body = (await register.json()) as { error?: string };
      expect(body.error ?? "").toMatch(RESEND_UNAVAILABLE_ERROR);
    } else {
      expect(registerStatus).toBe(200);
    }

    await page
      .waitForURL(/\/verify-email/, { timeout: 30_000 })
      .catch(async () => {
        await expect(
          page.getByText(/could not send the verification email/i),
        ).toBeVisible({ timeout: 5_000 });
      });

    const afterSignupFrom = navigations.length;

    await markEmailVerifiedForE2e(email);

    await expect(async () => {
      await signInCaptainForE2e(
        page,
        email,
        E2E_DEPLOYMENT_PASSWORD,
        "/bridge",
      );
    }).toPass({ timeout: 45_000 });

    // Intentional single entry: API sign-in only sets the cookie. One
    // goto("/bridge") starts the real redirect chain — do not re-goto if we
    // bounce elsewhere. (S3-2 / #301: AC must allow this entry goto.)
    await page.goto("/bridge", { waitUntil: "domcontentloaded" });
    await page.waitForURL(
      (url) => {
        const path = pathnameOf(url.toString());
        return (
          isBridgeHomePathname(path) ||
          path === "/onboarding" ||
          path === "/login"
        );
      },
      { timeout: 30_000 },
    );
    expect(
      isBridgeHomePathname(pathnameOf(page.url())),
      `unexpected post-sign-in landing: ${page.url()}`,
    ).toBe(true);

    await dismissWhatsNewIfPresent(page);
    await expect(captainMain(page)).toHaveCount(1);
    await expectBridgeRendered(page);

    const afterSignup = navigations.slice(afterSignupFrom);
    const afterSignupPaths = afterSignup.map(pathnameOf);
    expect(
      afterSignupPaths.filter((path) => path === "/login"),
      `unexpected /login after signup: ${afterSignup.join(" -> ")}`,
    ).toEqual([]);
    expect(afterSignup.length).toBeLessThanOrEqual(
      MAX_MAIN_FRAME_NAVIGATIONS_AFTER_SIGNUP,
    );
    expect(isBridgeHomePathname(pathnameOf(page.url()))).toBe(true);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForURL(
      (url) => isBridgeHomePathname(pathnameOf(url.toString())),
      { timeout: 30_000 },
    );
    await dismissWhatsNewIfPresent(page);
    await expectBridgeRendered(page);
    expect(isBridgeHomePathname(pathnameOf(page.url()))).toBe(true);
  } finally {
    await deleteUserByEmailForE2e(email);
  }
});

/**
 * Stale session cookie (users row gone) must clear via /auth/clear-stale and
 * land on /login — not loop on /bridge. Auth safety net → @critical (#301 S3-3);
 * demoted i18n-de-nav to keep the ≤15 cap.
 */
test("stale session cookie clears through /auth/clear-stale to /login", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(120_000);

  const runtime = await fetchDeploymentRuntime(page.request);
  test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
  test.skip(
    !runtime.registrationEnabled,
    "Requires registration enabled for SaaS",
  );

  const email = `e2e-stale-clear-${Date.now()}@example.com`;
  const displayName = "E2E Stale Clear";
  const navigations = recordMainFrameNavigations(page);

  try {
    await page.goto("/sign-up");
    await expect(
      page.getByRole("heading", { name: auth.signUp.title }),
    ).toBeVisible();

    await fillControlledInput(page.locator("#signup-name"), displayName);
    await fillControlledInput(page.locator("#signup-email"), email);
    await fillControlledInput(
      page.locator("#signup-password"),
      E2E_DEPLOYMENT_PASSWORD,
    );

    const createAccount = page.getByRole("button", {
      name: auth.login.createAccount,
      exact: true,
    });
    await expect(createAccount).toBeEnabled({ timeout: 15_000 });

    const registerRes = page.waitForResponse(
      (res) =>
        res.url().includes("/api/auth/register") &&
        res.request().method() === "POST",
      { timeout: 30_000 },
    );
    await createAccount.click();
    const register = await registerRes;
    const registerStatus = register.status();
    if (registerStatus === 500) {
      const body = (await register.json()) as { error?: string };
      expect(body.error ?? "").toMatch(RESEND_UNAVAILABLE_ERROR);
    } else {
      expect(registerStatus).toBe(200);
    }

    await markEmailVerifiedForE2e(email);
    await expect(async () => {
      await signInCaptainForE2e(
        page,
        email,
        E2E_DEPLOYMENT_PASSWORD,
        "/bridge",
      );
    }).toPass({ timeout: 45_000 });

    // Same intentional entry as the fresh-signup @critical above: API
    // sign-in only sets the cookie; one goto("/bridge") starts the chain.
    await page.goto("/bridge", { waitUntil: "domcontentloaded" });
    await page.waitForURL(
      (url) => {
        const path = pathnameOf(url.toString());
        return (
          isBridgeHomePathname(path) ||
          path === "/onboarding" ||
          path === "/login"
        );
      },
      { timeout: 30_000 },
    );
    expect(
      isBridgeHomePathname(pathnameOf(page.url())),
      `unexpected post-sign-in landing: ${page.url()}`,
    ).toBe(true);

    // Drop the users row; keep the browser session cookie.
    await deleteUserByEmailForE2e(email);

    const from = navigations.length;
    // Prove clear-stale ran (cookie clear is POST-only). framenavigated can
    // miss a fast redirect hop; the network response cannot.
    const clearStalePost = page.waitForResponse(
      (res) => {
        try {
          return (
            new URL(res.url()).pathname === "/auth/clear-stale" &&
            res.request().method() === "POST"
          );
        } catch {
          return false;
        }
      },
      { timeout: 30_000 },
    );
    await page.goto("/bridge", { waitUntil: "domcontentloaded" });
    const clearStale = await clearStalePost;
    expect(
      [302, 303, 307, 308].includes(clearStale.status()),
      `expected clear-stale POST redirect, got ${clearStale.status()}`,
    ).toBe(true);
    await page.waitForURL((url) => pathnameOf(url.toString()) === "/login", {
      timeout: 30_000,
    });

    const hopPaths = navigations.slice(from).map(pathnameOf);
    expect(
      hopPaths.some((path) => path === "/auth/clear-stale"),
      `expected /auth/clear-stale hop, got: ${hopPaths.join(" -> ")}`,
    ).toBe(true);
    expect(pathnameOf(page.url())).toBe("/login");
    await expect(
      page.getByRole("heading", { name: auth.loginPage.headline }),
    ).toBeVisible();
  } finally {
    await deleteUserByEmailForE2e(email);
  }
});
