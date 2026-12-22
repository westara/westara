import { loginAsCaptain } from "./helpers/auth";
import { gotoCaptain } from "./helpers/navigation";
import { expect, test } from "./test";

/**
 * Not @critical — API 401 / settings snapshot. Path gates live in Vitest
 * (`proxy-routes`, `two-factor-shared`). Seeded TOTP login is the admission
 * candidate if the PR net has a slot. Keeps the always-on suite ≤15.
 */
test.describe("captain two-factor", () => {
  test("verify is not a public auth prefix", async ({ request }) => {
    const res = await request.post("/api/two-factor/verify", {
      data: { code: "000000" },
    });
    expect(res.status()).toBe(401);
  });

  test("settings snapshot is session-gated", async ({ page }) => {
    await loginAsCaptain(page);
    const res = await page.request.get("/api/settings/two-factor");
    expect(res.ok()).toBeTruthy();
    const body = (await res.json()) as {
      entitled?: boolean;
      status?: string;
    };
    expect(body.status).toBe("disabled");
    expect(typeof body.entitled).toBe("boolean");

    await gotoCaptain(page, "/settings/security");
    await expect(
      page.getByRole("heading", {
        name: /Two-factor authentication|Zwei-Faktor-Authentifizierung/,
      }),
    ).toBeVisible();
  });
});
