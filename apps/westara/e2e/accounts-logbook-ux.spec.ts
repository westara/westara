import { LOGBOOK_E2E } from "@/lib/captain/logbook/e2e-contract-shared";
import { ensureFleetAccount } from "./helpers/fleet";
import {
  expectCreateTradeSheet,
  getFirstAccountId,
  logBuyViaApi,
  openLogbookManualCreate,
} from "./helpers/logbook";
import { gotoCaptain } from "./helpers/navigation";
import {
  captainMain,
  openLogbookOptionsMenu,
  waitForLogbookPopulated,
} from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Accounts and logbook UX", () => {
  test.beforeEach(async ({ page }) => {
    await ensureFleetAccount(page);
  });

  test("logbook ⋯ manual log opens create sheet while on page", async ({
    page,
  }) => {
    await logBuyViaApi(page);
    await gotoCaptain(page, "/log");
    await waitForLogbookPopulated(page);

    await expect(page.getByTestId("captain-quick-log-fab")).toHaveCount(0);
    await expect(
      page.locator("header").getByRole("button", { name: "Log a trade" }),
    ).toHaveCount(0);

    await openLogbookManualCreate(page);
    await expect(page).toHaveURL(/\/log(?:\?|$)/);
    expect(new URL(page.url()).searchParams.has("create")).toBe(false);

    const sheet = page.getByTestId(LOGBOOK_E2E.tradeSheet);
    await sheet.getByRole("button", { name: "Cancel" }).click();
    await expect(sheet).toHaveCount(0);

    await openLogbookManualCreate(page);
    await expectCreateTradeSheet(page);
  });

  test("logbook summary strip and overflow actions", async ({ page }) => {
    await logBuyViaApi(page);
    await gotoCaptain(page, "/log");
    await waitForLogbookPopulated(page);
    const main = captainMain(page);
    await expect(
      main.getByRole("button", { name: /Activity filter summary/i }),
    ).toBeVisible();

    // openLogbookOptionsMenu already asserts Export all, Restore JSON, Edit all matching.
    const menu = await openLogbookOptionsMenu(page);
    await expect(menu).toBeVisible();
  });

  test("log a trade type control stays inside a phone sheet", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const accountId = await getFirstAccountId(page);
    await gotoCaptain(page, `/log?create=1&accountId=${accountId}`, {
      searchMayBeConsumed: true,
    });
    const sheet = await expectCreateTradeSheet(page);
    const lens = sheet.getByRole("group", { name: "Transaction type" });
    // Cash keeps a three-way lens. A brokerage list is a menu so eight
    // labels do not wrap inside a 390px sheet.
    if ((await lens.count()) > 0) {
      await expect(lens).toBeVisible();
      await expect(lens).toHaveAttribute("data-sliding-thumb", "true");
      await expect
        .poll(async () =>
          lens.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const tops = [
              ...el.querySelectorAll(".captain-segmented-item"),
            ].map((item) => Math.round(item.getBoundingClientRect().top));
            const thumb = el.querySelector(".captain-segmented__thumb");
            const active = el.querySelector('[data-active="true"]');
            const thumbAligned =
              thumb instanceof HTMLElement &&
              active instanceof HTMLElement &&
              Math.abs(
                thumb.getBoundingClientRect().left -
                  active.getBoundingClientRect().left,
              ) <= 1.5 &&
              Math.abs(
                thumb.getBoundingClientRect().width -
                  active.getBoundingClientRect().width,
              ) <= 1.5;
            return {
              withinViewport: box.x >= -1 && box.x + box.width <= 391,
              singleRow: new Set(tops).size === 1,
              noInnerScroll: el.scrollWidth <= el.clientWidth + 2,
              thumbAligned,
            };
          }),
        )
        .toEqual({
          withinViewport: true,
          singleRow: true,
          noInnerScroll: true,
          thumbAligned: true,
        });
      await lens.getByRole("button", { name: "Sell" }).click();
      await expect
        .poll(async () =>
          lens.evaluate((el) => {
            const thumb = el.querySelector(".captain-segmented__thumb");
            const active = el.querySelector('[data-active="true"]');
            if (
              !(thumb instanceof HTMLElement) ||
              !(active instanceof HTMLElement) ||
              active.getAttribute("data-segment") !== "sell"
            ) {
              return false;
            }
            const thumbBox = thumb.getBoundingClientRect();
            const activeBox = active.getBoundingClientRect();
            return (
              Math.abs(thumbBox.left - activeBox.left) <= 1.5 &&
              Math.abs(thumbBox.width - activeBox.width) <= 1.5
            );
          }),
        )
        .toBe(true);
    } else {
      const trigger = sheet.getByRole("button", { name: "Transaction type" });
      await expect(trigger).toBeVisible();
      await expect(trigger).toContainText("Buy");
      await expect
        .poll(async () =>
          trigger.evaluate((el) => {
            const box = el.getBoundingClientRect();
            return box.x >= -1 && box.right <= 391 && box.width >= 44;
          }),
        )
        .toBe(true);

      await trigger.click();
      const menu = page.getByRole("menu");
      const sell = menu.getByRole("menuitemradio", {
        name: "Sell",
        exact: true,
      });
      await expect(sell).toBeVisible();
      await expect
        .poll(async () =>
          menu.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const items = [
              ...el.querySelectorAll('[role="menuitemradio"]'),
            ].map((item) => item.getBoundingClientRect());
            return {
              withinViewport:
                box.x >= -1 &&
                box.right <= 391 &&
                box.y >= -1 &&
                box.bottom <= 845,
              itemsInside:
                items.length > 1 &&
                items.every(
                  (item) =>
                    item.x >= box.x - 1 &&
                    item.right <= box.right + 1 &&
                    item.y >= -1 &&
                    item.bottom <= 845,
                ),
            };
          }),
        )
        .toEqual({ withinViewport: true, itemsInside: true });
      await sell.click();
      await expect(trigger).toContainText("Sell");
    }

    const pageOverflowed = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 2,
    );
    expect(pageOverflowed).toBe(false);
  });
});
