import { fetchSetupStatus } from "./helpers/deployment";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

// Self-hosted installs have no web first-boot: the first account comes from
// scripts/create-sovereign-admin.mjs (StartOS: Actions -> Create Admin Account).
test.describe("@sovereign setup", () => {
  test("/setup, /sign-up and /register are gone on a self-hosted install", {
    tag: "@sovereign",
  }, async ({ page }) => {
    const status = await fetchSetupStatus(page.request);
    test.skip(
      status.mode !== "sovereign",
      "Requires DEPLOYMENT_MODE=sovereign",
    );
    expect(status.needsSetup).toBe(false);
    expect(status.registrationEnabled).toBe(false);

    for (const path of ["/setup", "/sign-up", "/register"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }

    const register = await page.request.post("/api/auth/register", {
      data: {},
    });
    expect(register.status()).toBe(404);
    const setup = await page.request.post("/api/setup/sovereign", {
      data: {},
    });
    expect(setup.status()).toBe(404);
  });

  test("/login shows the server-admin note on a self-hosted install", {
    tag: "@sovereign",
  }, async ({ page }) => {
    const status = await fetchSetupStatus(page.request);
    test.skip(
      status.mode !== "sovereign",
      "Requires DEPLOYMENT_MODE=sovereign",
    );

    await page.goto("/login");
    await expect(page.locator("#signin-email")).toBeVisible();
    await expect(
      page.getByTestId("sovereign-admin-accounts-note"),
    ).toBeVisible();
  });

  test("/setup redirects to /login on SaaS", {
    tag: "@sovereign",
  }, async ({ page }) => {
    const status = await fetchSetupStatus(page.request);
    test.skip(status.mode === "sovereign", "SaaS only");

    await page.goto("/setup");
    await page.waitForURL("**/login");
    await expect(page.locator("#signin-email")).toBeVisible();
  });
});
