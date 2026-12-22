/**
 * Ops Staff MFA gate smoke — UI contracts with network mocks.
 * Full TOTP crypto is covered in Vitest; this guards chrome + happy-path panels.
 *
 * Skips cleanly when deployment is not SaaS or the e2e captain is not staff.
 */
import { expect, test } from "./test";

async function isOpsMfaReachable(
  page: import("@playwright/test").Page,
): Promise<boolean> {
  const res = await page.goto("/ops/mfa", { waitUntil: "domcontentloaded" });
  if (!res || res.status() === 404) return false;
  const path = new URL(page.url()).pathname;
  // Staff without session → login; non-staff → bridge; staff → /ops/mfa
  return path === "/ops/mfa" || path.startsWith("/ops/login");
}

test.describe("ops staff MFA gates", () => {
  test("staff login chrome renders on SaaS", async ({ page }) => {
    await page.goto("/ops/login", { waitUntil: "domcontentloaded" });
    if (new URL(page.url()).pathname !== "/ops/login") {
      test.skip(true, "Ops login not available (non-SaaS or redirected)");
    }

    await expect(
      page.getByRole("heading", { name: "Staff sign-in" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Continue to sign in" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Customer login" }),
    ).toBeVisible();
    // Theme toggle present for light/dark readiness
    await expect(page.getByText("Captain Ops").first()).toBeVisible();
  });

  test("session verify form and recovery-code actions (mocked)", async ({
    page,
  }) => {
    const reachable = await isOpsMfaReachable(page);
    if (!reachable) {
      test.skip(true, "Ops MFA route not reachable in this environment");
    }

    // If we landed on login, still validate login chrome only.
    if (new URL(page.url()).pathname.startsWith("/ops/login")) {
      await expect(
        page.getByRole("heading", { name: "Staff sign-in" }),
      ).toBeVisible();
      return;
    }

    await page.route("**/api/ops/mfa", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: "enabled" }),
        });
        return;
      }
      await route.continue();
    });

    await page.route("**/api/ops/mfa/verify", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          setup: false,
          mfaGrant: "e2e-mock-grant-not-real",
        }),
      });
    });

    await page.goto("/ops/mfa", { waitUntil: "domcontentloaded" });
    if (new URL(page.url()).pathname !== "/ops/mfa") {
      test.skip(true, "Staff session required for MFA panel");
    }

    await expect(
      page.getByRole("heading", { name: "Staff MFA" }),
    ).toBeVisible();
    await expect(page.getByLabel("6-digit code")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Verify and continue" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Use a recovery code instead" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Exit to Bridge" }),
    ).toBeVisible();

    // Theme utilities exist for mode readiness
    await expect(page.locator(".ops-surface")).toHaveCount(1);
  });

  test("recovery codes screen shows copy and download (mocked setup)", async ({
    page,
  }) => {
    const reachable = await isOpsMfaReachable(page);
    if (!reachable || new URL(page.url()).pathname !== "/ops/mfa") {
      // Need staff on MFA page — re-check after goto
      await page.goto("/ops/mfa", { waitUntil: "domcontentloaded" });
      if (new URL(page.url()).pathname !== "/ops/mfa") {
        test.skip(true, "Staff session required for recovery-codes UI");
      }
    }

    let status: "pending" | "enabled" = "pending";
    await page.route("**/api/ops/mfa", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status }),
        });
        return;
      }
      await route.continue();
    });

    await page.route("**/api/ops/mfa/setup", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          otpauthUri:
            "otpauth://totp/Captain%20Ops:e2e@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Captain%20Ops",
        }),
      });
    });

    await page.route("**/api/ops/mfa/verify", async (route) => {
      status = "enabled";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          setup: true,
          recoveryCodes: ["abcd-efgh", "ijkl-mnop"],
          mfaGrant: "e2e-mock-grant-setup",
        }),
      });
    });

    await page.goto("/ops/mfa", { waitUntil: "domcontentloaded" });
    if (new URL(page.url()).pathname !== "/ops/mfa") {
      test.skip(true, "Staff session required");
    }

    // Pending / disabled setup entry
    const setupBtn = page.getByRole("button", {
      name: /Set up MFA|Show setup QR again/,
    });
    if (await setupBtn.isVisible().catch(() => false)) {
      await setupBtn.click();
      await expect(page.getByText(/Scan with your authenticator/i)).toBeVisible(
        {
          timeout: 10_000,
        },
      );
    }

    const code = page.getByLabel("6-digit code");
    await expect(code).toBeVisible({ timeout: 10_000 });
    await code.fill("123456");
    await page
      .getByRole("button", { name: /Verify and enable|Verify and continue/ })
      .click();

    await expect(
      page.getByRole("heading", { name: "Save recovery codes" }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("abcd-efgh")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Copy all codes" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Download .txt" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue to Ops" }),
    ).toBeDisabled();
  });
});
