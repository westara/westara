import type { Page } from "@playwright/test";

import {
  authMarketingCopy,
  plainHeadline,
} from "./helpers/auth-marketing-copy";
import {
  holdCalmSwitchForE2e,
  skipCalmQuestionsForE2e,
} from "./helpers/calm-onboarding";
import {
  deleteUserByEmailForE2e,
  fetchDeploymentRuntime,
} from "./helpers/deployment";
import { signUpByEmailLinkForE2e } from "./helpers/email-link";
import {
  captainMain,
  isBridgeHomePathname,
  waitForBridgeShell,
} from "./helpers/pages";
import { dismissWhatsNewIfPresent } from "./helpers/whats-new";
import { expect, test } from "./test";

const LOGIN_HEADING = plainHeadline(authMarketingCopy("en").stage.login.title);

/** Healthy post-signup path is a handful of hops; a /login loop exceeds this. */
const MAX_MAIN_FRAME_NAVIGATIONS_AFTER_SIGNUP = 8;

test.use({ storageState: { cookies: [], origins: [] } });
// The app as shipped: no stored switch.
holdCalmSwitchForE2e(null);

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

/** From the emailed link through the first questions, all of them skipped. */
async function passFirstQuestions(page: Page) {
  await page.waitForURL(
    (url) => ["/onboarding", "/login"].includes(pathnameOf(url.toString())),
    { timeout: 30_000 },
  );
  expect(
    pathnameOf(page.url()),
    `unexpected landing after the link: ${page.url()}`,
  ).toBe("/onboarding");
  await skipCalmQuestionsForE2e(page);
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
  const navigations = recordMainFrameNavigations(page);

  try {
    const afterSignupFrom = navigations.length;
    // One email, one link. No password, no name, no second form.
    await signUpByEmailLinkForE2e(page, email);
    await passFirstQuestions(page);

    await page.waitForURL(
      (url) => {
        const path = pathnameOf(url.toString());
        return isBridgeHomePathname(path) || path === "/login";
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
  const navigations = recordMainFrameNavigations(page);

  try {
    await signUpByEmailLinkForE2e(page, email);
    await passFirstQuestions(page);

    await page.waitForURL(
      (url) => {
        const path = pathnameOf(url.toString());
        return isBridgeHomePathname(path) || path === "/login";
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
      page.getByRole("heading", { name: LOGIN_HEADING, level: 1 }),
    ).toBeVisible();
  } finally {
    await deleteUserByEmailForE2e(email);
  }
});
