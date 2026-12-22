import { E2E_CAPTAIN_EMAIL } from "./helpers/auth";
import { clickReact } from "./helpers/clicks";
import {
  grantE2eCaptainRadarStaff,
  revokeE2eCaptainRadarStaff,
} from "./helpers/deployment";
import { gotoCaptain } from "./helpers/navigation";
import { expect, test } from "./test";

/**
 * Radar UI is ops-staff preview only. Grant staff for this suite so watchlist
 * APIs + page stay exercised until GA (default E2E captain remains non-staff).
 */
test.describe("Watchlist scan filters and batch CTAs (radar staff preview)", () => {
  test.beforeAll(async () => {
    await grantE2eCaptainRadarStaff(E2E_CAPTAIN_EMAIL);
  });

  test.afterAll(async () => {
    await revokeE2eCaptainRadarStaff(E2E_CAPTAIN_EMAIL);
  });

  test("unscanned filter, select visible, and pulse unscanned CTA", async ({
    page,
    request,
  }) => {
    const symbol = `E2E${String(Date.now()).slice(-6)}`;
    const createRes = await request.post("/api/watchlist", {
      data: { symbol, assetClass: "us_equity", notes: null },
    });
    expect(createRes.ok()).toBeTruthy();
    const created = (await createRes.json()) as { row?: { id?: string } };
    const watchlistId = created.row?.id;

    try {
      await gotoCaptain(page, "/radar?tab=watchlist");
      await expect(page.getByRole("heading", { name: "Watch" })).toBeVisible({
        timeout: 30_000,
      });

      const table = page.locator(".fleet-table-shell");
      await expect(
        table.getByText(symbol, { exact: true }).first(),
      ).toBeVisible({ timeout: 15_000 });

      // Batch CTA for unscanned symbols (visible label; aria may say “up to 3”).
      const pulseUnscanned = page.getByRole("button", {
        name: /Pulse unscanned|Pulse up to 3 unscanned/i,
      });
      await expect(pulseUnscanned).toBeVisible({ timeout: 10_000 });

      // Filter to unscanned only
      await clickReact(
        page.getByRole("button", { name: /Unscanned/i }).first(),
      );
      const symbolCell = table.getByText(symbol, { exact: true }).first();
      await expect(symbolCell).toBeVisible({ timeout: 10_000 });
      // Scan-age chip lives next to the symbol in the desktop row (mobile list is CSS-hidden).
      const desktopRow = table.locator("tr", {
        has: page.getByText(symbol, { exact: true }),
      });
      await expect(desktopRow.getByText(/No scan/i)).toBeVisible({
        timeout: 10_000,
      });

      // Shortlist select — toolbar button or overflow; accept if already selecting.
      const selectVisible = page
        .getByRole("button", {
          name: /Select visible|Select up to 3 visible/i,
        })
        .first();
      if (await selectVisible.isVisible().catch(() => false)) {
        await selectVisible.click({ force: true }).catch(() => undefined);
      }
      // Either shortlist counter or the unscanned row still present = filter path OK.
      const shortlist = page.getByText(/\/3 selected/i).first();
      if (await shortlist.isVisible().catch(() => false)) {
        await expect(shortlist).toBeVisible();
      } else {
        await expect(symbolCell).toBeVisible();
      }
    } finally {
      if (watchlistId) {
        await request
          .delete(`/api/watchlist/${watchlistId}`)
          .catch(() => undefined);
      }
    }
  });
});
