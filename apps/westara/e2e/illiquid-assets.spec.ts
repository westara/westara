import { gotoCaptain } from "./helpers/navigation";
import { expect, test } from "./test";

/**
 * Not @critical — default-off illiquid empty-state; keeps the PR net ≤15.
 */
test("accounts registry add picker excludes illiquid types", async ({
  page,
}) => {
  await gotoCaptain(page, "/accounts");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /add illiquid asset|sachwert hinzufügen/i,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: /accounts options|konten-optionen/i })
    .click();
  await page.getByTestId("accounts-add").click();
  const sheet = page.getByTestId("account-form-sheet");
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  const typeList = sheet.getByRole("radiogroup", { name: /^type$|^typ$/i });
  await expect(typeList).toBeVisible();
  // Radios are sr-only inputs named by their wrapping <label>; match accessible names.
  await expect(typeList.getByRole("radio").first()).toBeAttached();
  await expect(
    typeList.getByRole("radio", {
      name: /real estate|immobilie|vehicle|fahrzeug|valuable|wertgegenstand/i,
    }),
  ).toHaveCount(0);
  await expect(
    typeList.getByRole("radio", { name: /cash|bargeld/i }),
  ).not.toHaveCount(0);
});

test("illiquid page does not reuse the registry bank empty state", async ({
  page,
}) => {
  await gotoCaptain(page, "/accounts?view=illiquid");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /connect bank|bank verbinden/i }),
  ).toHaveCount(0);
  await expect(page.getByTestId("accounts-bank-ais-primary")).toHaveCount(0);
  await expect(
    page.getByRole("link", {
      name: /open help on illiquid assets|open help on a home, a car, or valuables|hilfe zu sachwerten öffnen/i,
    }),
  ).toHaveAttribute("href", "/help?item=accounts-illiquid");
});
