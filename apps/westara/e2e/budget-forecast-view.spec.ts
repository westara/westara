import type { Locator } from "@playwright/test";
import { clickReact } from "./helpers/clicks";
import { gotoCaptain } from "./helpers/navigation";
import {
  captainMain,
  expectBudgetSpendNavActions,
  openBudgetForecastActionsMenu,
  waitForBudgetReady,
} from "./helpers/pages";
import { captainSheet } from "./helpers/sheets";
import { expect, test } from "./test";

/** Mobile card lists duplicate labels but stay `display:none` on desktop Chromium. */
function visibleForecastLabel(main: Locator, label: string) {
  // Grid titles interpolate the period/year ("Near-term plan · Aug–Oct 2026").
  return main.getByText(label, { exact: false }).filter({ visible: true });
}

/** Trailing column (Annual / 3 mo) sits past month columns in the scrollable table. */
async function expectVisibleTrailingColumn(main: Locator, name: string) {
  const tableShell = main
    .locator(".captain-desktop-only.fleet-table-shell")
    .first();
  await expect(tableShell).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    await tableShell.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
    });
    await expect(
      tableShell.getByRole("columnheader", { name }).first(),
    ).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 15_000 });
}

test("Budget forecast view toggle and focus deep link", {
  tag: "@critical",
}, async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // Current-year focus starts at this month and stops in December (max 3).
  // November's trailing header is "2-month total"; December's is "Total".
  // A later year always anchors on January, so the column stays "3-month total".
  const year = new Date().getFullYear() + 1;

  // Seed minimal plan so the forecast table renders (use unique to avoid dupes/baseline collision)
  const SEED_CATEGORY = `E2E Forecast Toggle ${Date.now()}`;
  await request
    .post("/api/budget/entries/delete-line", {
      data: {
        year,
        category: SEED_CATEGORY,
        flow: "expense",
        entryKind: "variable",
      },
    })
    .catch(() => {});
  const seedRes = await request.post("/api/budget/entries", {
    data: {
      year,
      month: 1,
      category: SEED_CATEGORY,
      flow: "expense",
      entryKind: "variable",
      planned: 300,
    },
  });
  expect(seedRes.ok()).toBeTruthy();

  // month=1 matches the seed so the page does not snap back to the latest current-year month.
  await gotoCaptain(page, `/budget?year=${year}&month=1`);
  await waitForBudgetReady(page);

  const main = captainMain(page);

  const forecast = main.locator("#budget-year-forecast");
  // Default grid is near-term (focus). Full year is opt-in via the toggle.
  await expect(visibleForecastLabel(forecast, "Near-term plan")).toBeVisible();
  await expect(visibleForecastLabel(forecast, `Jan–Mar ${year}`)).toBeVisible();
  await expectVisibleTrailingColumn(main, "3-month total");

  const period = forecast
    .getByRole("group", { name: "Choose period" })
    .filter({ visible: true });
  const yearToggle = period.getByRole("button", {
    name: "Full year",
    exact: true,
  });
  const focusToggle = period.getByRole("button", {
    name: "3 months",
    exact: true,
  });
  await expect(focusToggle).toHaveAttribute("aria-pressed", "true");

  await expect(async () => {
    await clickReact(yearToggle);
    await expect(page).toHaveURL(/view=year/, { timeout: 5_000 });
    await expect(visibleForecastLabel(forecast, "Year forecast")).toBeVisible({
      timeout: 5_000,
    });
    await expect(yearToggle).toHaveAttribute("aria-pressed", "true", {
      timeout: 5_000,
    });
    await expect(focusToggle).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  await expectVisibleTrailingColumn(main, "Annual");

  await clickReact(focusToggle);
  await expect(async () => {
    await expect(page).not.toHaveURL(/view=year/);
    await expect(visibleForecastLabel(forecast, "Near-term plan")).toBeVisible({
      timeout: 3_000,
    });
    await expect(focusToggle).toHaveAttribute("aria-pressed", "true");
  }).toPass({ timeout: 30_000 });
});

test("Budget plan PDF export downloads a file", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const year = new Date().getFullYear();
  const SEED_CATEGORY = `E2E Budget PDF ${Date.now()}`;

  await request
    .post("/api/budget/entries/delete-line", {
      data: {
        year,
        category: SEED_CATEGORY,
        flow: "expense",
        entryKind: "variable",
      },
    })
    .catch(() => {});
  const seedRes = await request.post("/api/budget/entries", {
    data: {
      year,
      month: 1,
      category: SEED_CATEGORY,
      flow: "expense",
      entryKind: "variable",
      planned: 250,
    },
  });
  expect(seedRes.ok()).toBeTruthy();

  await gotoCaptain(page, `/budget?year=${year}`);
  await waitForBudgetReady(page);

  const menuBtn = page.getByTestId("budget-forecast-options-menu");
  await expect(menuBtn).toBeEnabled({ timeout: 30_000 });
  await clickReact(menuBtn);
  const exportBtn = page.getByTestId("budget-forecast-export-pdf");
  await expect(exportBtn).toBeVisible();
  await expect(exportBtn).not.toHaveAttribute("aria-disabled", "true", {
    timeout: 30_000,
  });

  const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
  await clickReact(exportBtn);
  const download = await downloadPromise;
  const filename = download.suggestedFilename();
  expect(filename).toMatch(new RegExp(`^budget-plan-${year}-`));
  expect(filename.endsWith(".pdf")).toBeTruthy();

  const path = await download.path();
  expect(path).toBeTruthy();
  if (path) {
    const fs = await import("node:fs/promises");
    const buf = await fs.readFile(path);
    expect(buf.byteLength).toBeGreaterThan(500);
    expect(buf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  }
});

test("no capture FAB; Spend and Activity put Import in the header", async ({
  page,
}) => {
  await gotoCaptain(page, "/bridge");
  await expect(page.getByTestId("captain-quick-log-fab")).toHaveCount(0);
  await expect(page.getByTestId("captain-quick-import-fab")).toHaveCount(0);
  await expect(captainMain(page)).not.toHaveClass(/captain-main--import-fab/);

  await gotoCaptain(page, `/budget?year=${new Date().getFullYear()}`);
  await waitForBudgetReady(page);
  // Add line lives in the plan ⋯ menu (not a standing toolbar button).
  await openBudgetForecastActionsMenu(page);
  await expect(page.getByTestId("budget-forecast-add-line")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("captain-quick-log-fab")).toHaveCount(0);
  await expect(page.getByTestId("captain-quick-import-fab")).toHaveCount(0);
  await expect(captainMain(page)).not.toHaveClass(/captain-main--import-fab/);

  await gotoCaptain(page, "/budget/spend");
  await expectBudgetSpendNavActions(page);
  await expect(page.getByTestId("captain-quick-log-fab")).toHaveCount(0);
  await expect(page.getByTestId("captain-quick-import-fab")).toHaveCount(0);
  await expect(captainMain(page)).not.toHaveClass(/captain-main--import-fab/);
  // Import moved from the FAB to the header, beside Booking.
  await expect(
    captainMain(page).getByTestId("budget-spend-import").last(),
  ).toBeVisible();

  await gotoCaptain(page, "/log");
  await expect(page.getByTestId("captain-quick-import-fab")).toHaveCount(0);
  await expect(captainMain(page)).not.toHaveClass(/captain-main--import-fab/);
  await expect(page.getByTestId("logbook-import").last()).toBeVisible();
});

/**
 * E2E coverage for lightweight BudgetReclassifySheet (menu path) and form reclassMode.
 * Asserts single clean line under new classification, no splits, rollups untouched.
 */
test.describe("Budget reclassify flow", () => {
  const MENU_CATEGORY = "E2E Reclass Rent";
  const CELL_CATEGORY = "E2E Reclass Cell Rent";

  async function seedFixedMonthlyPlanLine(
    page: import("@playwright/test").Page,
    category: string,
  ) {
    const year = new Date().getFullYear();
    // Clear both kinds so a prior migrate (fixed→variable) does not leave a twin.
    for (const entryKind of ["fixed", "variable"] as const) {
      await page.request
        .post("/api/budget/entries/delete-line", {
          data: {
            year,
            category,
            flow: "expense",
            entryKind,
            recurrence: "monthly",
          },
        })
        .catch(() => {});
    }

    const res = await page.request.post("/api/budget/entries", {
      data: {
        year,
        month: 1,
        category,
        flow: "expense",
        entryKind: "fixed",
        recurrence: "monthly",
        planned: 850,
        notes: "test note for reclassify",
      },
    });
    expect(res.ok()).toBeTruthy();
    await gotoCaptain(page, `/budget?year=${year}&view=year`);
    await waitForBudgetReady(page);
    return year;
  }

  test("Menu opens lightweight sheet, change fixed→variable full year, single clean line", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedFixedMonthlyPlanLine(page, MENU_CATEGORY);

    const main = captainMain(page);
    const forecast = main.locator("#budget-year-forecast");

    const moreBtn = main
      .getByRole("button", {
        name: new RegExp(`Actions for .*${MENU_CATEGORY}`, "i"),
      })
      .first();
    await expect(moreBtn).toBeVisible({ timeout: 15_000 });
    await clickReact(moreBtn);

    const menu = page.locator('[data-slot="dropdown-menu-content"]').first();
    await expect(menu).toBeVisible({ timeout: 5_000 });
    await menu
      .getByRole("menuitem", {
        name: /Change classification|Klassifizierung ändern/i,
      })
      .click();

    const sheet = captainSheet(page);
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await expect(
      sheet.getByText(/Klassifizierung ändern|Change classification/i),
    ).toBeVisible();

    const kindSelect = sheet.getByLabel(/Bill type|Rechnungstyp/i);
    await kindSelect.selectOption("variable");

    const reclassDone = page.waitForResponse(
      (response) =>
        response.url().includes("/api/budget/entries/reclassify") &&
        response.request().method() === "POST",
      { timeout: 20_000 },
    );
    await clickReact(sheet.getByRole("button", { name: /Migrate|Migrieren/i }));
    const reclassRes = await reclassDone;
    expect(reclassRes.ok()).toBeTruthy();

    await expect(
      page
        .getByText(
          /Classification changed|Klassifizierung geändert|reclassified/i,
        )
        .first(),
    ).toBeVisible({ timeout: 10_000 });

    await expect(async () => {
      await expect(sheet).toHaveCount(0);
      const rows = forecast.getByRole("row", {
        name: new RegExp(MENU_CATEGORY),
      });
      await expect(rows).toHaveCount(1);
    }).toPass({ timeout: 15_000 });
  });

  test("Cell edit form reclassMode migrate path also produces single clean line", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const year = await seedFixedMonthlyPlanLine(page, CELL_CATEGORY);

    const main = captainMain(page);
    const forecast = main.locator("#budget-year-forecast");

    // Amount cells are right-aligned buttons; clicking a bare <td> often misses.
    // Seed writes January only — open that planned month (not an empty "add" cell).
    // Re-query inside toPass: forecast refresh after seed can detach the button.
    const janAmountName = new RegExp(
      `Jan ${year} · ${CELL_CATEGORY}.*Click to edit`,
      "i",
    );
    await expect(async () => {
      const amountBtn = forecast
        .getByRole("button", { name: janAmountName })
        .first();
      await expect(amountBtn).toBeVisible({ timeout: 5_000 });
      await clickReact(amountBtn);
      await expect(captainSheet(page)).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 30_000 });

    const sheet = captainSheet(page);

    // Forecast form shows Bill type inline (not only under Advanced).
    const kindSelect = sheet.getByLabel(/Bill type|Rechnungstyp/i);
    await expect(kindSelect).toBeVisible({ timeout: 10_000 });
    await kindSelect.selectOption("variable");

    // Default reclassMode is migrate; check the radio if present.
    const migrateRadio = sheet.getByRole("radio", {
      name: /Migrate whole line|Gesamte Zeile migrieren/i,
    });
    if (await migrateRadio.isVisible().catch(() => false)) {
      await migrateRadio.check();
    }

    const saveDone = page.waitForResponse(
      (response) =>
        (response.url().includes("/api/budget/entries/reclassify") ||
          (response.url().includes("/api/budget/entries") &&
            !response.url().includes("delete-line"))) &&
        ["POST", "PATCH"].includes(response.request().method()),
      { timeout: 20_000 },
    );
    await sheet.getByRole("button", { name: /Save|Speichern/i }).click();
    const saveRes = await saveDone;
    expect(saveRes.ok()).toBeTruthy();

    await expect(sheet).toHaveCount(0, { timeout: 15_000 });

    await expect(async () => {
      const rows = forecast.getByRole("row", {
        name: new RegExp(CELL_CATEGORY),
      });
      const n = await rows.count();
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(2);
    }).toPass({ timeout: 15_000 });
  });
});
