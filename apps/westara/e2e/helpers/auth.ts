import { expect, type Locator, type Page } from "@playwright/test";

import {
  provisionE2eCaptainAccount,
  syncE2eCaptainAuthState,
} from "./deployment";
import {
  BRIDGE_HOME_URL,
  BRIDGE_PAGE_HEADING,
  isBridgeHomePathname,
} from "./pages";
import { dismissWhatsNewIfPresent } from "./whats-new";

export const E2E_CAPTAIN_EMAIL =
  process.env.E2E_CAPTAIN_EMAIL ?? "captain@example.com";
export const E2E_CAPTAIN_PASSWORD =
  process.env.E2E_CAPTAIN_PASSWORD ?? "e2e-test-password-1";

function onBridgePath(url: string): boolean {
  return isBridgeHomePathname(new URL(url).pathname);
}

async function fillControlledInput(locator: Locator, value: string) {
  await locator.click();
  await locator.fill(value);
  await expect(locator).toHaveValue(value, { timeout: 5_000 });
}

/** NextAuth credentials sign-in — sets session cookies on the page context. */
async function signInCaptainViaApi(
  page: Page,
  callbackUrl = "/bridge",
): Promise<void> {
  const csrfRes = await page.request.get("/api/auth/csrf");
  expect(csrfRes.ok()).toBeTruthy();
  const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };

  const signInRes = await page.request.post("/api/auth/callback/credentials", {
    form: {
      csrfToken,
      email: E2E_CAPTAIN_EMAIL,
      password: E2E_CAPTAIN_PASSWORD,
      callbackUrl,
      json: "true",
    },
  });
  expect(signInRes.ok()).toBeTruthy();
  const body = (await signInRes.json()) as { url?: string; error?: string };
  expect(body.error).toBeUndefined();

  const sessionRes = await page.request.get("/api/auth/session");
  expect(sessionRes.ok()).toBeTruthy();
  const session = (await sessionRes.json()) as { user?: { email?: string } };
  expect(session.user?.email?.toLowerCase()).toBe(
    E2E_CAPTAIN_EMAIL.toLowerCase(),
  );
}

async function signInCaptainViaUi(page: Page): Promise<void> {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  if (onBridgePath(page.url())) return;

  const email = page.locator("#signin-email");
  const password = page.locator("#signin-password");
  await page
    .locator('#signin-email, [data-testid="login-use-password"]')
    .first()
    .waitFor({ state: "visible", timeout: 10_000 });
  if (!(await email.isVisible())) {
    await page.getByTestId("login-use-password").click();
  }
  await email.waitFor({ state: "visible", timeout: 10_000 });
  await fillControlledInput(email, E2E_CAPTAIN_EMAIL);
  await fillControlledInput(password, E2E_CAPTAIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(BRIDGE_HOME_URL, { timeout: 30_000 });
}

async function waitForBridge(page: Page): Promise<void> {
  await page.getByRole("heading", { name: BRIDGE_PAGE_HEADING }).waitFor({
    timeout: 30_000,
  });
}

/** Credentials sign-in — lands on Bridge. Idempotent when storageState is warm. */
export async function loginAsCaptain(page: Page) {
  await provisionE2eCaptainAccount(E2E_CAPTAIN_EMAIL, E2E_CAPTAIN_PASSWORD);

  await page.goto("/bridge", { waitUntil: "domcontentloaded" });
  if (onBridgePath(page.url())) {
    await dismissWhatsNewIfPresent(page);
    try {
      await waitForBridge(page);
      return;
    } catch {
      // Stale storage or session — sign in below.
    }
  }

  await expect(async () => {
    await syncE2eCaptainAuthState(E2E_CAPTAIN_EMAIL, E2E_CAPTAIN_PASSWORD);
    try {
      await signInCaptainViaApi(page);
    } catch {
      await signInCaptainViaUi(page);
      return;
    }

    await page.goto("/bridge", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(BRIDGE_HOME_URL, { timeout: 15_000 });
    await dismissWhatsNewIfPresent(page);
    await waitForBridge(page);
  }).toPass({ timeout: 90_000 });
  await dismissWhatsNewIfPresent(page);
}
