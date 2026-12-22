import { installCookieConsentInitScript } from "./helpers/cookie-consent";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Notes consent public pages", () => {
  test("GET confirm does not complete DOI and invalid tokens stay invalid", async ({
    page,
  }) => {
    await installCookieConsentInitScript(page);

    const token = "a".repeat(64);
    await page.goto(`/notes/confirm?token=${token}`);
    await expect(
      page.getByRole("heading", { name: /no longer valid|gilt nicht mehr/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /confirm notes|hinweise bestätigen/i }),
    ).toHaveCount(0);

    await page.goto(`/notes/unsubscribe?token=${token}`);
    await expect(
      page.getByRole("heading", { name: /no longer valid|gilt nicht mehr/i }),
    ).toBeVisible();

    const oneClick = await page.request.post(
      `/api/comms/notes/unsubscribe?token=${token}`,
    );
    expect(oneClick.status()).toBe(200);
  });
});
