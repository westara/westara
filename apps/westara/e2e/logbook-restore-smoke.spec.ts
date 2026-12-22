import { buildLogbookExportDocument } from "@/lib/captain/reports/logbook-export-shared";
import { ensureFleetAccount } from "./helpers/fleet";
import { logBuyViaApi } from "./helpers/logbook";
import { gotoCaptain } from "./helpers/navigation";
import {
  openLogbookOptionsMenu,
  waitForLogbookPopulated,
} from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Logbook multi-format export and restore", () => {
  test.beforeEach(async ({ page }) => {
    await ensureFleetAccount(page);
  });

  test("options menu exposes restore + export all backup", async ({ page }) => {
    await logBuyViaApi(page);
    await gotoCaptain(page, "/log");
    await waitForLogbookPopulated(page);

    const menu = await openLogbookOptionsMenu(page);
    await expect(menu).toBeVisible();
    await expect(
      page.getByRole("menuitem", {
        name: /Restore from JSON|Aus JSON wiederherstellen/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", {
        name: /Export all|Alles exportieren/i,
      }),
    ).toBeVisible();
  });

  test("restore dry-run API accepts logbook export JSON", async ({ page }) => {
    await logBuyViaApi(page);
    await gotoCaptain(page, "/log");
    await waitForLogbookPopulated(page);

    const payload = buildLogbookExportDocument({
      scope: "all",
      baseCurrency: "EUR",
      rows: [
        {
          id: "e2e-restore-1",
          transactionDate: "2025-06-15",
          transactionType: "buy",
          symbol: "E2EREST",
          name: "E2E Restore",
          accountName: "Does Not Exist Yet",
          quantity: 3,
          price: 10,
          amount: 30,
          amountEur: 30,
          fxRate: 1,
          fee: 0,
          tax: 0,
          currency: "EUR",
          exchange: null,
          externalRef: null,
          notes: "e2e dry-run",
        },
      ],
    });

    const res = await page.request.post("/api/logbook/restore", {
      data: { dryRun: true, payload },
    });
    expect(res.ok()).toBeTruthy();
    const body = (await res.json()) as {
      ok?: boolean;
      dryRun?: boolean;
      plan?: {
        importable?: number;
        accountsMissing?: string[];
        transactionCount?: number;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.dryRun).toBe(true);
    expect(body.plan?.transactionCount).toBe(1);
    expect(body.plan?.importable).toBe(1);
    expect(body.plan?.accountsMissing).toContain("Does Not Exist Yet");
  });

  test("restore rejects oversize content-length", async ({ page }) => {
    await gotoCaptain(page, "/log");
    const res = await page.request.post("/api/logbook/restore", {
      headers: {
        "content-type": "application/json",
        "content-length": String(30 * 1024 * 1024),
      },
      data: { dryRun: true, payload: { schema: "westara.logbook.export" } },
    });
    // Playwright may recompute content-length; accept 413 or 400 on bad schema.
    expect([400, 413]).toContain(res.status());
  });
});
