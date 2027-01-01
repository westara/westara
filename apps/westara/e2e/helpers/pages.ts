import { expect, type Locator, type Page } from "@playwright/test";

import {
  BAR_NO_FLEET_HINT,
  BAR_NO_FLEET_LABEL,
} from "@/lib/captain/fleet/fleet-empty-shared";
import { LOGBOOK_E2E } from "@/lib/captain/logbook/e2e-contract-shared";

import { clickReact, dispatchDomClick } from "./clicks";
import { captainSheet } from "./sheets";

/**
 * Settled captain shell.
 *
 * `captain-shell`, `auth-site-chrome`, and `auth-brand-shell` each render
 * `id="main-content"`. Login and streaming navigations can leave more than
 * one in the DOM, and Playwright strict mode then fails. `.captain-app-shell`
 * is only the captain shell. When a transition mounts two, the later visible
 * shell is the incoming one, so callers see a single match.
 */
export function captainShell(page: Page): Locator {
  return page.locator(".captain-app-shell:visible").last();
}

/** Captain `<main class="captain-main">` inside {@link captainShell}. */
export function captainMain(page: Page): Locator {
  return captainShell(page).locator("main.captain-main");
}

/** Header duplicate-review whisper, scoped to the settled captain main. */
export function budgetDuplicatesWhisper(page: Page): Locator {
  return captainMain(page).getByTestId("budget-spend-duplicates-whisper");
}

export function captainMobileMenu(page: Page): Locator {
  return captainShell(page).getByTestId("captain-bar-mobile-menu");
}

export function captainMobileBack(page: Page): Locator {
  return captainShell(page).getByTestId("captain-bar-mobile-back");
}

/** Reads the active year/month from spend URL or the period picker. */
export async function readBudgetSpendPeriod(page: Page): Promise<{
  year: number;
  month: number | "all";
}> {
  const url = new URL(page.url());
  const yearParam = url.searchParams.get("year");
  const monthParam = url.searchParams.get("month");
  if (yearParam && monthParam) {
    const year = Number(yearParam);
    expect(Number.isInteger(year)).toBeTruthy();
    if (monthParam === "all") {
      return { year, month: "all" };
    }
    const month = Number(monthParam);
    expect(month).toBeGreaterThan(0);
    expect(month).toBeLessThanOrEqual(12);
    return { year, month };
  }

  const main = captainMain(page);
  const stepper = main.locator("[data-budget-period]").first();
  await expect(stepper).toBeVisible({ timeout: 30_000 });
  const [yearText, monthText] = (
    (await stepper.getAttribute("data-budget-period")) ?? ""
  ).split("-");
  const year = Number(yearText);
  expect(Number.isInteger(year)).toBeTruthy();
  if (monthText === "all") {
    return { year, month: "all" };
  }
  const month = Number(monthText);
  expect(month).toBeGreaterThan(0);
  expect(month).toBeLessThanOrEqual(12);
  return { year, month };
}

/**
 * Pick an Actuals month once in the period picker, then wait for the URL.
 * Wait until the picker has hydrated — a click on the server HTML is lost.
 * Do not re-click while year-All RSC is in flight — a retry aborts it and
 * leaves `month` on the calendar month.
 */
export async function selectBudgetSpendMonth(
  page: Page,
  month: number | "all",
  year?: number,
) {
  const main = captainMain(page);
  const stepper = main.locator("[data-budget-period-ready]").first();
  await expect(stepper).toBeVisible({ timeout: 15_000 });

  const current = await readBudgetSpendPeriod(page);
  const expectedYear = year ?? current.year;
  if (current.month === month && current.year === expectedYear) return;

  await stepper.getByTestId("budget-period-trigger").click();
  if (expectedYear !== current.year) {
    await page.locator(`[data-budget-period-year="${expectedYear}"]`).click();
  }
  const chip = page.locator(`[data-budget-period-month="${month}"]`);
  await expect(chip).toBeVisible({ timeout: 15_000 });
  await dispatchDomClick(chip);
  await page.waitForURL(
    (url) => {
      const next = new URL(url);
      return (
        next.searchParams.get("month") === String(month) &&
        next.searchParams.get("year") === String(expectedYear)
      );
    },
    { timeout: 30_000, waitUntil: "commit" },
  );
}

/** Header whisper — remount-safe click, then wait for the review sheet. */
export async function openBudgetDuplicateReviewSheet(page: Page) {
  const whisper = budgetDuplicatesWhisper(page);
  // One whisper inside the settled captain main (strict mode).
  await expect(whisper).toHaveCount(1);
  await expect(whisper).toBeVisible({ timeout: 15_000 });
  const sheet = captainSheet(page);
  const heading = sheet.getByRole("heading", {
    name: /review duplicates|duplikate/i,
  });
  await expect(async () => {
    if (await heading.isVisible().catch(() => false)) return;
    await dispatchDomClick(whisper);
    await expect(heading).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  return sheet;
}

export async function waitForSpendReady(page: Page) {
  await expect(
    page
      .getByRole("heading", { name: "Income & expenses" })
      .or(page.getByRole("heading", { name: "Budget" })),
  ).toBeVisible({ timeout: 30_000 });
  // Table-first Actuals: trend chart is collapsed by default — wait for the
  // category summary, inbox, empty state, or (if expanded) the trend heading.
  const main = captainMain(page);
  await expect(
    main
      .locator("#budget-category-summary")
      .or(main.locator("#budget-transactions-inbox"))
      .or(main.getByText(/No spending yet|Noch keine Ausgaben/))
      .or(main.getByText("Your budget starts here"))
      .or(main.locator("#budget-trend-heading"))
      .or(main.getByRole("button", { name: /Show year trend|Jahres-Trend/i }))
      // Categories and bookings are both in the page; one of them is shown.
      .filter({ visible: true })
      .first(),
  ).toBeVisible({ timeout: 30_000 });
}

/**
 * Spend toolbar Import + Plus + ⋯ — import and booking are visible; export stays in ⋯.
 * Prefer the last visible trigger: soft navigations / empty↔data remounts
 * can briefly leave more than one `budget-spend-options-menu` in the tree.
 */
export function budgetSpendOptionsMenu(page: Page) {
  const main = captainMain(page);
  return main
    .getByTestId("budget-spend-options-menu")
    .or(
      main.getByRole("button", {
        name: /Income & expenses options|Einnahmen & Ausgaben-Optionen/i,
      }),
    )
    .last();
}

/** Spend toolbar Import + Plus + ⋯ — export and review stay in ⋯. */
export async function expectBudgetSpendNavActions(page: Page) {
  await expect(budgetSpendOptionsMenu(page)).toBeVisible({ timeout: 30_000 });
}

export async function waitForRadarScanReady(page: Page) {
  await expect(page.getByRole("heading", { name: "Watch" })).toBeVisible({
    timeout: 30_000,
  });
  const main = captainMain(page);
  // Copy evolved: "Score momentum" (current) · "Scan fleet" / "Scan the fleet" (legacy).
  const scan = main.getByRole("button", {
    name: /Score momentum|Scan fleet|Scan the fleet/i,
  });
  await expect(async () => {
    if (await scan.isVisible()) return;
    if (await main.getByText("No portfolio positions yet").isVisible()) {
      throw new Error(
        "Radar scan tab is empty — fleet/radar baseline seed did not run",
      );
    }
    await expect(scan).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
}

export async function waitForBudgetReady(page: Page) {
  await expect(page.getByRole("heading", { name: "Budget" })).toBeVisible({
    timeout: 30_000,
  });
  const main = captainMain(page);
  // Toolbar mounts before BudgetForecast Suspense content — wait for the body.
  await expect(
    main
      .getByText("No budget forecast yet")
      .or(main.locator("#budget-year-forecast"))
      .first(),
  ).toBeVisible({ timeout: 30_000 });
}

/** Plan ⋯ menu — Add line / Build plan live here, not as toolbar buttons. */
export async function openBudgetForecastActionsMenu(page: Page) {
  const trigger = page.getByTestId("budget-forecast-options-menu");
  await expect(trigger).toBeVisible({ timeout: 15_000 });
  await clickReact(trigger);
  await expect(page.getByTestId("budget-forecast-add-line")).toBeVisible({
    timeout: 5_000,
  });
}

/** One-time Family welcome after invite accept — blocks the captain shell until dismissed. */
export async function dismissHouseholdWelcomeIfPresent(page: Page) {
  const dialog = page.getByTestId("household-welcome-dialog");
  const continueBtn = page.getByTestId("household-welcome-continue");
  if (!(await continueBtn.isVisible().catch(() => false))) {
    try {
      await continueBtn.waitFor({ state: "visible", timeout: 12_000 });
    } catch {
      return;
    }
  }
  await continueBtn.click();
  await expect(dialog).toBeHidden({ timeout: 10_000 });
}

/** Deferred rollup repair — best-effort wait (do not block the full test timeout). */
export function startBudgetReconcileWatch(page: Page) {
  return page
    .waitForResponse(
      (res) =>
        res.url().includes("/api/budget/entries/reconcile-actuals") &&
        res.request().method() === "POST" &&
        res.ok(),
      { timeout: 20_000 },
    )
    .catch(() => {});
}

/** Page H1 only — owner group titles also include the word “accounts”. */
export function accountsPageHeading(page: Page) {
  return page.getByRole("heading", { name: "Accounts", exact: true, level: 1 });
}

/**
 * Visible Konten net-worth band.
 * Streaming SSR can leave a second `accounts-net-worth-band` in the DOM
 * (server `useId`, hidden from the accessibility tree). `getByTestId` matches
 * both and strict mode fails; the region name matches only the painted one.
 */
export function accountsNetWorthBand(page: Page) {
  return captainMain(page).getByRole("region", { name: "Net worth" });
}

export async function waitForAccountsReady(page: Page) {
  await expect(accountsPageHeading(page)).toBeVisible({
    timeout: 30_000,
  });
  // Liquid Konten paints the net-worth band for both an empty registry and a
  // filled list. The old expandable "Accounts summary" button is gone.
  await expect(accountsNetWorthBand(page)).toBeVisible({
    timeout: 30_000,
  });
}

export async function waitForIntegrationsReady(
  page: Page,
  options: { aiCard: boolean },
) {
  const main = captainMain(page);
  await expect(
    main.getByRole("heading", { name: "Integrations", level: 1 }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    main.getByRole("navigation", { name: "Integration status" }),
  ).toBeVisible({ timeout: 30_000 });
  if (!options.aiCard) return;
  await expect(
    main.getByRole("heading", { name: /^(AI|Intelligence|KI-Plattform)$/ }),
  ).toBeVisible({
    timeout: 30_000,
  });
  await expect(main.getByText("Grok", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
}

function logbookMain(page: Page) {
  return captainMain(page);
}

export function logbookSearchInput(page: Page) {
  return logbookMain(page).getByRole("searchbox", {
    name: "Search transactions",
  });
}

/** Symbol cell in the populated logbook table (feed button or edit row). */
export function logbookSymbolInTable(page: Page, symbol: string) {
  const main = logbookMain(page);
  return main
    .locator(`tr[aria-label*="Edit ${symbol}"]`)
    .or(
      main.getByRole("button", {
        name: new RegExp(
          `Configure (Price listing|live feed) for ${symbol}|Kurs-Listing für ${symbol}`,
          "i",
        ),
      }),
    )
    .first();
}

export async function waitForLogbookReady(page: Page) {
  await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible({
    timeout: 30_000,
  });
  const main = logbookMain(page);
  // Populated logbook shows options; a brand-new captain sees the empty state.
  await expect(
    main
      .getByRole("button", { name: "Activity options" })
      .or(main.getByText("No transactions yet"))
      .first(),
  ).toBeVisible({ timeout: 30_000 });
}

/** Waits until the logbook toolbar is populated (not the dashed empty state). */
export async function waitForLogbookPopulated(page: Page) {
  await waitForLogbookReady(page);
  const main = logbookMain(page);
  const optionsButton = main.getByRole("button", { name: "Activity options" });
  await expect(optionsButton).toBeVisible({ timeout: 30_000 });
  await expect(main.getByText("No transactions yet")).toHaveCount(0);
  // Options toolbar + non-empty state means the list has already rendered.
  // Do not wait for a *new* /api/logbook/transactions response — that often
  // already completed before this helper runs and burned a full 30s timeout.
}

export async function openLogbookOptionsMenu(page: Page) {
  const main = logbookMain(page);
  const trigger = main.getByRole("button", { name: "Activity options" });
  await expect(trigger).toBeEnabled({ timeout: 15_000 });

  // Soft navigations / remounts close Base UI menus mid-assert — re-open until
  // the full options set is stable (not just the first item).
  const menu = page.locator('[data-slot="dropdown-menu-content"]').first();
  await expect(async () => {
    const exportItem = page.getByRole("menuitem", {
      name: /Export all|Alles exportieren/i,
    });
    const bulkEditItem = page.getByRole("menuitem", {
      name: /Edit all matching|Alle Treffer bearbeiten/i,
    });
    const restoreItem = page.getByRole("menuitem", {
      name: /Restore from JSON|Aus JSON wiederherstellen/i,
    });
    const menuOpen =
      (await exportItem.isVisible().catch(() => false)) &&
      (await bulkEditItem.isVisible().catch(() => false));
    if (!menuOpen) {
      // Close a half-open menu, then open cleanly.
      if (await menu.isVisible().catch(() => false)) {
        await page.keyboard.press("Escape");
        await expect(menu)
          .toHaveCount(0, { timeout: 3_000 })
          .catch(() => {});
      }
      await trigger.click({ timeout: 5_000 });
    }
    await expect(exportItem).toBeVisible({ timeout: 5_000 });
    await expect(bulkEditItem).toBeVisible({ timeout: 5_000 });
    await expect(restoreItem).toBeVisible({ timeout: 5_000 });
    await expect(menu).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 45_000 });

  return menu;
}

/** Bridge headline wealth KPI — “Wealth” / “Vermögen” on the unified book. */
export async function expectBridgeAumVisible(page: Page) {
  await expect(
    captainMain(page)
      .getByText(/^(Wealth|Vermögen|Total|Gesamt)$/)
      .first(),
  ).toBeVisible();
}

/**
 * Bridge H1: the time-of-day greeting (optionally ", name") since 15da38f81.
 * Overview / Übersicht stays accepted for the tab-title fallback.
 */
export const BRIDGE_PAGE_HEADING =
  /^(Overview|Übersicht|Wealth|Household|Vermögen|Haushalt|(Good morning|Good afternoon|Good evening|Good night|Guten Morgen|Guten Tag|Guten Abend|Gute Nacht)(, .+)?)$/;

/**
 * `/bridge` opens one of Übersicht's two dashboards (2026-12-21). Landing
 * checks accept the home address and both dashboards.
 */
export const BRIDGE_HOME_URL = /\/bridge(?:\/(?:wealth|household))?(?:[?#]|$)/;

export function isBridgeHomePathname(pathname: string): boolean {
  const path = pathname.replace(/\/$/, "");
  return (
    path === "/bridge" ||
    path === "/bridge/wealth" ||
    path === "/bridge/household"
  );
}

/**
 * Wait for Bridge shell before asserting client-hydrated content.
 * `toHaveCount(1)` is the check that {@link captainMain} resolved to one element.
 */
export async function waitForBridgeShell(page: Page) {
  const main = captainMain(page);
  await expect(main).toHaveCount(1, { timeout: 30_000 });
  await expect(
    main.getByRole("heading", { name: BRIDGE_PAGE_HEADING }),
  ).toBeVisible({ timeout: 30_000 });
}

/**
 * Sticky bar portfolio KPIs are loaded and match /api/bridge/bar-stats.
 * Call from a non-Bridge route (e.g. /fleet) in unified/portfolio focus —
 * /bridge hides the full pulse when Overview owns it; household focus is
 * Vermögen only on every route (`resolveCaptainBarKpiMode`).
 */
export async function expectFleetBarReady(page: Page) {
  const summary = captainShell(page).getByRole("region", {
    name: "Portfolio summary",
  });
  await expect(summary).toHaveCount(1);
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(summary.getByText("AUM", { exact: true })).toBeVisible();

  const statsResponse = await page.request.get("/api/bridge/bar-stats");
  expect(statsResponse.ok()).toBe(true);
  const stats = (await statsResponse.json()) as {
    hasFleetData?: boolean;
    aumLabel?: string;
  };

  if (stats.hasFleetData) {
    await expect(summary.getByText(BAR_NO_FLEET_HINT)).toHaveCount(0);
    expect(stats.aumLabel).not.toBe(BAR_NO_FLEET_LABEL);
  } else {
    await expect(summary.getByText(BAR_NO_FLEET_HINT)).toBeVisible();
    expect(stats.aumLabel).toBe(BAR_NO_FLEET_LABEL);
  }
}

/** @deprecated Use expectFleetBarReady — E2E DB may already have fleet holdings. */
export async function expectEmptyFleetBar(page: Page) {
  await expectFleetBarReady(page);
}

export async function captainHasFleetData(page: Page): Promise<boolean> {
  const statsResponse = await page.request.get("/api/bridge/bar-stats");
  if (!statsResponse.ok()) return false;
  const stats = (await statsResponse.json()) as { hasFleetData?: boolean };
  return stats.hasFleetData === true;
}

/** True when bar-stats reports holdings with positive total AUM. */
export async function captainHasValuedFleet(page: Page): Promise<boolean> {
  const statsResponse = await page.request.get("/api/bridge/bar-stats");
  if (!statsResponse.ok()) return false;
  const stats = (await statsResponse.json()) as {
    hasFleetData?: boolean;
    totalAum?: number;
    aumLabel?: string;
  };
  if (!stats.hasFleetData) return false;
  if (typeof stats.totalAum === "number") return stats.totalAum > 0;
  const label = stats.aumLabel?.trim() ?? "";
  return label.length > 0 && label !== BAR_NO_FLEET_LABEL;
}

/** Waits until bar-stats reports positive AUM (needed for year-end snapshot prefill). */
export async function ensureValuedFleet(page: Page) {
  if (await captainHasValuedFleet(page)) return;
  await expect(async () => {
    expect(await captainHasValuedFleet(page)).toBe(true);
  }).toPass({ timeout: 60_000 });
}

export async function waitForImportSuccess(
  page: Page,
  jobId?: string,
  timeout = 180_000,
) {
  const deadline = Date.now() + timeout;

  if (jobId) {
    while (Date.now() < deadline) {
      const jobResponse = await page.request.get(
        `/api/import?jobId=${encodeURIComponent(jobId)}`,
      );
      if (jobResponse.ok()) {
        const job = (await jobResponse.json()) as {
          status?: string;
          error?: string | null;
        };
        if (job.status === "failed") {
          throw new Error(job.error ?? "Import job failed");
        }
        if (job.status === "completed") break;
      }
      await page.waitForTimeout(600);
    }
  }

  const main = captainMain(page);
  await expect(
    main
      .getByRole("button", {
        name: /Open Overview|Übersicht öffnen|Open Bridge/i,
      })
      .or(main.getByText("Activity imported", { exact: true }))
      .or(page.getByText("Activity imported"))
      .or(main.getByText("Year-end AUM imported"))
      .first(),
  ).toBeVisible({ timeout: Math.max(5_000, deadline - Date.now()) });
}

export async function expectLogbookFeedSaved(page: Page) {
  await expect(
    page.getByText(/Price listing updated|Live feed updated/),
  ).toBeVisible({
    timeout: 30_000,
  });
  // Feed sheet closes after save — “No feed” badge should clear for the row.
  await expect(
    captainMain(page).getByRole("button", { name: /No feed/i }),
  ).toHaveCount(0, { timeout: 15_000 });
}

export async function expectLogbookEditSheet(page: Page, symbol?: string) {
  const sheet = page.getByTestId(LOGBOOK_E2E.tradeSheet);
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  // Edit mode uses a plain “Edit transaction” title (symbol is in the form body).
  await expect(
    sheet.getByRole("heading", { name: /Edit transaction/i }),
  ).toBeVisible({ timeout: 30_000 });
  if (symbol) {
    const symbolField = sheet
      .getByTestId(LOGBOOK_E2E.symbolInput)
      .or(sheet.getByLabel(/^Symbol$/i));
    await expect(symbolField.first()).toHaveValue(
      new RegExp(`^${symbol}$`, "i"),
      { timeout: 15_000 },
    );
  }
  return sheet;
}

export async function waitForYearEndAumReady(page: Page) {
  await expect(page.getByRole("heading", { name: "Year-end AUM" })).toBeVisible(
    { timeout: 30_000 },
  );
  const main = captainMain(page);
  // Header ⋯ menu (import + export) is always available.
  await expect(main.getByTestId("aum-export-menu").first()).toBeVisible({
    timeout: 30_000,
  });
}

/** Opens Upload history via header ⋯ → Upload history. */
export async function openYearEndUploadHistory(page: Page) {
  const main = captainMain(page);
  const optionsMenu = main.getByTestId("aum-export-menu").first();
  await expect(optionsMenu).toBeVisible({ timeout: 30_000 });

  await expect(async () => {
    await optionsMenu.click();
    const uploadItem = page.getByTestId("aum-import");
    await expect(uploadItem).toBeVisible({ timeout: 3_000 });
    await uploadItem.click();
    const sheet = page.locator('[data-slot="sheet-content"]').filter({
      has: page.getByTestId("year-end-aum-import-file"),
    });
    await expect(
      sheet.getByRole("heading", { name: /Upload year-end history/i }),
    ).toBeVisible({ timeout: 3_000 });
    await expect(sheet.getByTestId("year-end-aum-import-file")).toBeAttached({
      timeout: 3_000,
    });
    // Copy is CSV-only after spreadsheet/xlsx import removal (reports.aum.import.dropHint).
    await expect(
      sheet.getByText(/Choose or drop a CSV|CSV wählen oder ablegen/i),
    ).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 30_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
}

type YearEndAumImportPreviewBody = {
  preview?: { rows: Array<{ year: number }> };
};

/** Upload CSV and return parsed preview rows from the import API. */
export async function uploadYearEndAumCsvPreview(page: Page, csv: string) {
  // File input lives in the upload sheet (portal).
  const fileInput = page.getByTestId("year-end-aum-import-file");
  await expect(fileInput).toBeAttached({ timeout: 15_000 });

  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        res.url().includes("/api/reports/year-end-aum/import"),
      { timeout: 30_000 },
    ),
    fileInput.setInputFiles({
      name: "year-end-aum.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    }),
  ]);
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as YearEndAumImportPreviewBody;
  expect(body.preview?.rows?.length).toBeGreaterThan(0);
  return body.preview as NonNullable<YearEndAumImportPreviewBody["preview"]>;
}

function yearEndEntrySheet(page: Page): Locator {
  return page.locator('[data-slot="sheet-content"]').filter({
    has: page.locator("#year-end-aum"),
  });
}

export function yearEndRowLocator(page: Page, year: number) {
  const main = captainMain(page);
  return main.getByRole("button", {
    name: `Edit ${year} year-end AUM`,
  });
}

export async function expectYearEndRowInApi(page: Page, year: number) {
  await expect(async () => {
    const response = await page.request.get("/api/reports/year-end-aum");
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as { rows?: { year: number }[] };
    expect(body.rows?.some((row) => row.year === year)).toBe(true);
  }).toPass({ timeout: 30_000 });
}

export async function expectYearEndRowVisible(page: Page, year: number) {
  const row = yearEndRowLocator(page, year);
  await expect(async () => {
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
}

export async function saveYearEndSnapshotSheet(page: Page, sheet: Locator) {
  const confirm = sheet.getByRole("button", { name: "Confirm & save" });
  await expect(confirm).toBeEnabled({ timeout: 30_000 });
  const patchDone = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().includes("/api/reports/year-end-aum"),
    { timeout: 30_000 },
  );
  await confirm.click();
  const patchResponse = await patchDone;
  expect(patchResponse.ok()).toBeTruthy();
}

export async function openYearEndSnapshotSheet(page: Page) {
  await waitForYearEndAumReady(page);
  const main = captainMain(page);
  const cta = main.getByTestId("year-end-snapshot-cta");
  await expect(cta).toHaveCount(1, { timeout: 30_000 });
  await expect(cta).toBeEnabled({ timeout: 30_000 });

  let sheet: Locator | undefined;
  let totalValue = "";
  await expect(async () => {
    await cta.scrollIntoViewIfNeeded();
    await cta.click();
    const panel = yearEndEntrySheet(page);
    await expect(panel).toBeVisible({ timeout: 5_000 });
    const totalInput = panel.locator("#year-end-aum");
    await expect(totalInput).toBeVisible({ timeout: 5_000 });
    await expect(totalInput).not.toHaveValue("", { timeout: 5_000 });
    totalValue = await totalInput.inputValue();
    sheet = panel;
  }).toPass({ timeout: 60_000 });

  expect(totalValue.trim().length).toBeGreaterThan(0);
  return sheet as Locator;
}

export async function openAccountFormSheet(page: Page) {
  const toolbarAdd = page
    .getByRole("button", { name: "Add manual account" })
    .first();
  await expect(toolbarAdd).toBeVisible({ timeout: 30_000 });
  await expect(toolbarAdd).toBeEnabled({ timeout: 15_000 });
  await toolbarAdd.click();
  const sheet = page.getByTestId("account-form-sheet");
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  return sheet;
}
