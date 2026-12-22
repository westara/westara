import { gotoCaptain } from "./helpers/navigation";
import { captainShell } from "./helpers/pages";
import { expect, test } from "./test";

/**
 * Mobile command palette (Pixel 7 project) — lean launcher, not second nav.
 * Open via top bar search icon next to the menu button.
 * Desktop chromium ignores this file (testMatch on mobile-pixel-7 only).
 */
test.describe("Command palette mobile", () => {
  test("opens compact top sheet, close works, empty open is not full nav", async ({
    page,
  }) => {
    await gotoCaptain(page, "/bridge");

    const searchTrigger = captainShell(page).getByTestId(
      "captain-bar-mobile-search",
    );
    await expect(searchTrigger).toHaveCount(1);
    await expect(searchTrigger).toBeVisible();
    await searchTrigger.click();

    const searchBox = page
      .getByRole("combobox", {
        name: /Search pages and actions|Seiten und Aktionen suchen/i,
      })
      .or(
        page.getByRole("searchbox", {
          name: /Search pages and actions|Seiten und Aktionen suchen/i,
        }),
      );
    await expect(searchBox).toBeVisible({ timeout: 10_000 });

    const close = page.getByTestId("captain-command-palette-close");
    await expect(close).toBeVisible();

    const listbox = page.getByRole("listbox", { name: /Search|Suche/i });
    await expect(listbox).toBeVisible();

    // Empty open: recents + suggested (+ ≤3 anchors) — never a full primary nav dump.
    const options = listbox.getByRole("option");
    const optionCount = await options.count();
    expect(optionCount).toBeLessThanOrEqual(12);

    // Soft-keyboard Enter must not fire with many rows and no arrow highlight —
    // exercised via unit test; here we only assert Close dismisses.
    await close.click();
    await expect(searchBox).toHaveCount(0);

    // Type-to-search still finds nav destinations.
    await expect(searchTrigger).toBeVisible({ timeout: 10_000 });
    await searchTrigger.click();
    await expect(searchBox).toBeVisible({ timeout: 10_000 });
    await searchBox.fill("overview");
    await expect(
      page
        .getByRole("option", { name: /Overview|Übersicht/i })
        .or(page.getByRole("option").filter({ hasText: /Overview|Übersicht/i }))
        .first(),
    ).toBeVisible({ timeout: 10_000 });
  });
});
