import { CAPTAIN_THEME_COOKIE } from "@captain/marketing-shared/theme-shared";
import type { Page } from "@playwright/test";

import { E2E_CAPTAIN_EMAIL, E2E_CAPTAIN_PASSWORD } from "./helpers/auth";
import { fetchDeploymentRuntime } from "./helpers/deployment";
import { expectEmailLinkSent } from "./helpers/email-link";
import { BRIDGE_HOME_URL } from "./helpers/pages";
import { expect, test } from "./test";

/**
 * The moment before the scripts have loaded. A slow first visit used to show
 * an empty black page, and pressing Enter reloaded the page as
 * `/login?email=…` instead of sending the letter. Not @critical: the order of
 * events is in Vitest (`auth-early-input`, `first-paint`).
 */
test.use({
  storageState: { cookies: [], origins: [] },
  colorScheme: "dark",
});

/** Website palette, night: `SITE_PALETTES.chocolate.dark.canvas`. */
const CANVAS = "rgb(26, 18, 13)";

test.beforeEach(async ({ page }) => {
  const runtime = await fetchDeploymentRuntime(page.request);
  test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
});

/** Holds every script back until the returned function is called. */
async function holdScripts(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") await released;
    await route.continue();
  });
  return release;
}

/**
 * The address of every page that was really loaded. Requests and
 * `framenavigated` count too much: Chrome asks twice for a first page
 * (`Critical-CH`), and the router writes its own history entry.
 */
function recordDocuments(page: Page) {
  const urls: string[] = [];
  page.on("domcontentloaded", () => urls.push(page.url()));
  return urls;
}

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  for (const path of ["/login", "/sign-up"]) {
    test(`${path} arrives complete and brown, not black`, async ({
      page,
      context,
      baseURL,
    }) => {
      // Without scripts the server decides, and it only knows the cookie.
      await context.addCookies([
        { name: CAPTAIN_THEME_COOKIE, value: "dark", url: baseURL },
      ]);
      await page.goto(path);
      await expect(
        page.locator('.auth-stage input[type="email"]'),
      ).toBeVisible();
      await expect(page.locator("body")).toHaveCSS("background-color", CANVAS);
    });
  }
});

for (const path of ["/login", "/sign-up"]) {
  test(`${path} is brown before its first element is there`, async ({
    page,
  }) => {
    // The browser may paint at the splash's inline script, above the screen.
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { __firstCanvas: seen });
      new MutationObserver((_, observer) => {
        if (!document.getElementById("wst-splash")) return;
        observer.disconnect();
        seen.push(getComputedStyle(document.body).backgroundColor);
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(path);
    expect(
      await page.evaluate(() => Reflect.get(window, "__firstCanvas")),
    ).toEqual([CANVAS]);
    // And nothing of it stays behind for the pages after this one.
    await expect(page.locator("html")).not.toHaveAttribute("data-auth-canvas");
  });
}

test("/sign-up sends an address entered before the scripts are there", async ({
  page,
}) => {
  const email = `e2e-early-${Date.now()}@example.com`;
  const documents = recordDocuments(page);
  const release = await holdScripts(page);

  await page.goto("/sign-up", { waitUntil: "commit" });
  await page.locator("#signup-email").fill(email);
  await page.locator("#signup-email").press("Enter");
  release();

  await expectEmailLinkSent(page, email);
  expect(documents).toHaveLength(1);
  expect(page.url()).not.toContain("email=");
});

test("/login signs in with a password entered before the scripts are there", async ({
  page,
}) => {
  const documents = recordDocuments(page);
  const release = await holdScripts(page);

  await page.goto("/login", { waitUntil: "commit" });
  await page.locator('.auth-stage input[type="email"]').waitFor();
  const password = page.locator("#signin-password");
  test.skip(
    !(await password.isVisible()),
    "Email delivery is configured: same form as on /sign-up",
  );
  await page.locator("#signin-email").fill(E2E_CAPTAIN_EMAIL);
  await password.fill(E2E_CAPTAIN_PASSWORD);
  await password.press("Enter");
  release();

  await expect(page).toHaveURL(BRIDGE_HOME_URL, { timeout: 30_000 });
  const logins = documents.filter((url) => url.includes("/login"));
  expect(logins).toHaveLength(1);
  expect(logins[0]).not.toContain("email=");
});
