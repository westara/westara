import { gotoCaptain } from "./helpers/navigation";
import { captainMain } from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Bitcoin pay surface", () => {
  test("empty invoice page offers Back to plans", {
    tag: "@billing",
  }, async ({ page }) => {
    await gotoCaptain(page, "/settings/billing/bitcoin");
    // Scope to the settled captain main. Login/streaming can leave two
    // shells in the DOM, so an unscoped getByTestId hits a strict-mode
    // violation (S2-15). Both links share href /settings/billing.
    const back = captainMain(page).getByRole("link", {
      name: /^(Back|Zurück)$/,
    });
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(/\/settings\/billing(?:\?|$)/);
  });
});
