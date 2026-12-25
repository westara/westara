import { gotoCaptain } from "./helpers/navigation";
import {
  accountsPageHeading,
  BRIDGE_PAGE_HEADING,
  captainMain,
  captainMobileBack,
  captainMobileMenu,
  isBridgeHomePathname,
} from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Captain mobile flow", () => {
  test("bottom nav, Home command center, and fleet card layout", async ({
    page,
  }) => {
    await gotoCaptain(page, "/bridge");

    const primaryNav = page.getByRole("navigation", { name: "Primary" });
    await expect(primaryNav).toBeVisible();

    await expect(
      page.getByRole("heading", { name: BRIDGE_PAGE_HEADING }),
    ).toBeVisible();
    // Bottom tab uses nav.items.home ("Overview" EN / "Übersicht" DE), not the page title alone.
    await expect(
      primaryNav.getByRole("link", { name: /Overview|Übersicht/i }),
    ).toHaveAttribute("aria-current", "page");
    // Funded homes show recap / Actuals CTAs; empty homes show spend onboarding.
    await expect(
      page
        .getByRole("button", {
          name: /Log family spending|Open Income & expenses|Open Actuals|See Groceries/i,
        })
        .or(captainMain(page).getByText(/^(Wealth|Vermögen|Total|Gesamt)$/i))
        // On phones the header eyebrow "Wealth" is hidden (#528); skip hidden matches.
        .filter({ visible: true })
        .first(),
    ).toBeVisible();

    await expect(primaryNav.getByRole("link")).toHaveText([
      "Overview",
      "Accounts",
      "Holdings",
      "Spend",
    ]);

    // Hard navigations avoid flaky bottom-nav clicks under cookie/toast overlays.
    await gotoCaptain(page, "/accounts");
    await expect(accountsPageHeading(page)).toBeVisible();
    await expect(
      primaryNav.getByRole("link", { name: "Accounts" }),
    ).toHaveAttribute("aria-current", "page");

    await gotoCaptain(page, "/fleet");
    await expect(page.getByRole("heading", { name: "Holdings" })).toBeVisible();
    for (const table of await page.locator(".fleet-table-shell").all()) {
      await expect(table).toBeHidden();
    }
    await expect(
      primaryNav.getByRole("link", { name: "Holdings" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("captain-quick-import-fab")).toBeHidden();

    await gotoCaptain(page, "/budget/spend");
    await expect(
      page.getByRole("heading", { name: "Income & expenses" }),
    ).toBeVisible();
    await expect(
      primaryNav.getByRole("link", { name: "Spend" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("captain-quick-import-fab")).toBeHidden();
    await expect(captainMobileMenu(page)).toBeVisible();
    await expect(captainMobileBack(page)).toHaveCount(0);
  });

  test("overflow pages show Back; tab roots keep the hamburger", async ({
    page,
  }) => {
    await gotoCaptain(page, "/bridge");
    const menu = captainMobileMenu(page);
    const back = captainMobileBack(page);
    await expect(menu).toHaveCount(1);
    await expect(menu).toBeVisible();
    await expect(back).toHaveCount(0);

    await menu.click();
    await page.getByRole("link", { name: "Budget", exact: true }).click();
    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/budget",
    );
    await expect(back).toBeVisible();
    await expect(menu).toHaveCount(0);

    await back.click();
    await page.waitForURL((url) => isBridgeHomePathname(url.pathname));
    await expect(
      page.getByRole("heading", { name: BRIDGE_PAGE_HEADING }),
    ).toBeVisible();
    await expect(menu).toBeVisible();

    await gotoCaptain(page, "/help");
    await expect(back).toBeVisible();
    await expect(menu).toHaveCount(0);
    await back.click();
    await page.waitForURL((url) => isBridgeHomePathname(url.pathname));
    await expect(menu).toBeVisible();
  });
});
