import {
  authMarketingCopy,
  plainHeadline,
} from "./helpers/auth-marketing-copy";
import { fetchDeploymentRuntime } from "./helpers/deployment";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

const auth = authMarketingCopy("en");

test("login does not show Google when social login is off", async ({
  page,
}) => {
  const runtime = await fetchDeploymentRuntime(page.request);
  test.skip(
    runtime.googleLoginEnabled,
    "Requires SOCIAL_LOGIN_ENABLED off (or Ops Google flag off)",
  );

  await page.goto("/login");
  await expect(
    page.getByRole("heading", {
      name: plainHeadline(auth.stage.login.title),
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: auth.oauth.continueGoogle }),
  ).toHaveCount(0);
  await expect(page.getByTestId("social-login-privacy-disclosure")).toHaveCount(
    0,
  );
});

test("login maps OAUTH_ACCOUNT_NOT_LINKED without hitting an IdP", async ({
  page,
}) => {
  await page.goto("/login?error=OAUTH_ACCOUNT_NOT_LINKED");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: auth.errors.oauthAccountNotLinked }),
  ).toBeVisible();
});

test("login maps OAUTH_APPLE_RELAY_INVITE without hitting Apple", async ({
  page,
}) => {
  await page.goto("/login?error=OAUTH_APPLE_RELAY_INVITE");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: auth.errors.oauthAppleRelayInvite }),
  ).toBeVisible();
});

test("invite-locked sign-up does not show Apple", async ({ page }) => {
  const token = "a".repeat(64);
  await page.goto(`/sign-up?inviteToken=${token}`);
  await expect(
    page.getByRole("button", { name: auth.oauth.continueApple }),
  ).toHaveCount(0);
});

test("invite-locked login does not show Apple", async ({ page }) => {
  const token = "a".repeat(64);
  await page.goto(`/login?inviteToken=${token}`);
  await expect(
    page.getByRole("button", { name: auth.oauth.continueApple }),
  ).toHaveCount(0);
});
