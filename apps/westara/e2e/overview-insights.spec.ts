/**
 * P3 Übersicht inline insight lines and the Hinweise bell. An over-plan
 * category is a Haushalt hint, so the test opens that dashboard.
 * Not @critical. Synthetic only: bumps the actual of one budget row in the
 * last closed month (or inserts a marked one) so a category_over_plan fact
 * exists, then restores or deletes it.
 */
import pg from "pg";

import { E2E_CAPTAIN_EMAIL } from "./helpers/auth";
import { gotoCaptain } from "./helpers/navigation";
import { captainMain, captainShell, waitForBridgeShell } from "./helpers/pages";
import { expect, test } from "./test";

const CATEGORY = "Groceries";
const OVER_BY = 120;
const MARKER = "e2e-overview-insights";

type SavedRow = { id: string; actual: string | null };

function connectionString(): string | undefined {
  return process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
}

function lastClosedMonth(now = new Date()): { year: number; month: number } {
  const month = now.getMonth(); // 0-based current month = 1-based previous
  return month === 0
    ? { year: now.getFullYear() - 1, month: 12 }
    : { year: now.getFullYear(), month };
}

async function withCaptain<T>(
  run: (client: pg.PoolClient, userId: string) => Promise<T>,
): Promise<T | null> {
  const url = connectionString();
  if (!url) return null;
  const pool = new pg.Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    const users = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [E2E_CAPTAIN_EMAIL],
    );
    const userId = users.rows[0]?.id;
    if (!userId) return null;
    await client.query("BEGIN");
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [
      userId,
    ]);
    const result = await run(client, userId);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

let saved: SavedRow[] = [];

test.describe("Übersicht insights", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    const period = lastClosedMonth();
    saved =
      (await withCaptain(async (client, userId) => {
        const rows = await client.query<SavedRow & { planned: string }>(
          `SELECT id, actual::text AS actual, planned::text AS planned
             FROM budget_entries
            WHERE user_id = $1 AND year = $2 AND month = $3
              AND category = $4 AND flow = 'expense'`,
          [userId, period.year, period.month, CATEGORY],
        );
        await client.query(
          "DELETE FROM overview_insight_states WHERE user_id = $1",
          [userId],
        );
        const target = rows.rows.find((row) => Number(row.planned) > 0);
        if (target) {
          await client.query(
            "UPDATE budget_entries SET actual = planned + $2 WHERE id = $1",
            [target.id, OVER_BY],
          );
          return [{ id: target.id, actual: target.actual }];
        }
        if (rows.rows.length > 0) return [];
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO budget_entries (
             user_id, year, month, category, flow, entry_kind, recurrence,
             planned, actual, notes, updated_at
           ) VALUES ($1, $2, $3, $4, 'expense', 'variable', '',
             400, $5, $6, now())
           RETURNING id`,
          [userId, period.year, period.month, CATEGORY, 400 + OVER_BY, MARKER],
        );
        const id = inserted.rows[0]?.id;
        return id ? [{ id, actual: null }] : [];
      })) ?? [];
  });

  test.afterAll(async () => {
    await withCaptain(async (client, userId) => {
      for (const row of saved) {
        if (row.actual == null) {
          await client.query(
            "DELETE FROM budget_entries WHERE id = $1 AND notes = $2",
            [row.id, MARKER],
          );
        } else {
          await client.query(
            "UPDATE budget_entries SET actual = $2 WHERE id = $1",
            [row.id, row.actual],
          );
        }
      }
      await client.query(
        "DELETE FROM overview_insight_states WHERE user_id = $1",
        [userId],
      );
    });
  });

  test("desktop: inline lines without top card, × hides the line, bell popover", async ({
    page,
  }) => {
    test.skip(saved.length === 0, "last month's category row has no plan");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await gotoCaptain(page, "/bridge/household");
    await waitForBridgeShell(page);

    await expect(
      captainMain(page).locator('[data-slot="overview-insights-card"]'),
    ).toHaveCount(0);

    const lines = captainMain(page).locator(
      '[data-slot="overview-insight-line"]',
    );
    await expect(lines.first()).toBeVisible({ timeout: 30_000 });
    const before = await lines.count();
    expect(before).toBeGreaterThan(0);

    const bell = captainShell(page).locator('[data-slot="overview-bell"]');
    await expect(bell).toHaveCount(1);
    await expect(bell.locator(".overview-bell__badge")).toHaveText(
      String(before),
    );

    // The × is in the server HTML before the store is filled. Retry until the
    // line hides and the bell badge drops.
    await expect(async () => {
      if ((await lines.count()) >= before) {
        await lines.first().locator(".overview-insights__x").click();
      }
      await expect(lines).toHaveCount(before - 1, { timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    if (before > 1) {
      await expect(bell.locator(".overview-bell__badge")).toHaveText(
        String(before - 1),
      );
    } else {
      await expect(bell.locator(".overview-bell__badge")).toHaveCount(0);
    }

    await bell.click();
    const popover = page.locator(".overview-inbox-popover");
    await expect(popover).toBeVisible();
    await expect(popover.locator('[data-slot="overview-inbox"]')).toBeVisible();
  });

  test("phone: inline line and bell sheet without top card", async ({
    page,
  }) => {
    test.skip(saved.length === 0, "last month's category row has no plan");
    await page.setViewportSize({ width: 390, height: 844 });
    await withCaptain(async (client, userId) => {
      await client.query(
        "DELETE FROM overview_insight_states WHERE user_id = $1",
        [userId],
      );
    });
    await gotoCaptain(page, "/bridge/household");
    await waitForBridgeShell(page);

    await expect(
      captainMain(page).locator('[data-slot="overview-insights-card"]'),
    ).toHaveCount(0);
    await expect(
      captainMain(page).locator('[data-slot="overview-insight-line"]').first(),
    ).toBeVisible({ timeout: 30_000 });

    // Phone Hinweise live in the header … menu. The row is portaled.
    const sheet = page.locator(".overview-inbox-sheet");
    const bell = page.locator('[data-slot="overview-bell"]');
    await expect(async () => {
      if (await sheet.isVisible()) return;
      if (!(await bell.isVisible())) {
        await captainShell(page).locator(".captain-bar-more").click();
      }
      await expect(bell).toBeVisible({ timeout: 2_000 });
      await bell.click();
      await expect(sheet).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await expect(sheet.locator('[data-slot="overview-inbox"]')).toBeVisible();
  });
});
