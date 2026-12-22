import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const priceRows = vi.fn();
const tenantCalls: string[] = [];
const inserts: { values: Record<string, unknown> }[] = [];
let demoHousehold = true;

vi.mock("@/lib/db/with-user", () => ({
  withOwnerDb: async (fn: (db: unknown) => unknown) =>
    fn({
      select: () => ({
        from: () => ({ where: () => Promise.resolve(priceRows()) }),
      }),
    }),
  withCronTenantDb: async (userId: string, fn: (db: unknown) => unknown) => {
    tenantCalls.push(userId);
    const db = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () =>
              Promise.resolve(demoHousehold ? [{ id: "household" }] : []),
          }),
        }),
      }),
      insert: () => ({
        values: (values: Record<string, unknown>) => {
          inserts.push({ values });
          return { onConflictDoUpdate: () => Promise.resolve() };
        },
      }),
      update: () => ({
        set: () => ({
          where: () => ({ returning: () => Promise.resolve([{ id: "x" }]) }),
        }),
      }),
    };
    return fn(db);
  },
}));

import { runShowcaseDailyReplay } from "./showcase-daily-replay";
import { showcasePriceInstruments } from "./showcase-price-plan";
import { buildShowcasePlan } from "./showcase-tenant-plan";

const NOW = new Date("2026-12-18T09:00:00.000Z");

function rowsFor() {
  const plan = buildShowcasePlan(NOW);
  return showcasePriceInstruments(plan.holdings).map((row) => ({
    symbol: row.storageSymbol,
    asset_class: row.assetClass,
    price_date: "2026-12-17",
    close: "10",
  }));
}

describe("runShowcaseDailyReplay", () => {
  beforeEach(() => {
    priceRows.mockReset();
    tenantCalls.length = 0;
    inserts.length = 0;
    demoHousehold = true;
  });

  it("writes only today's row for each Showcase person", async () => {
    priceRows.mockReturnValue(rowsFor());
    const result = await runShowcaseDailyReplay(NOW);
    expect(result).toMatchObject({
      ok: true,
      skipped: false,
      date: "2026-12-18",
      snapshotsWritten: 4,
    });
    const snaps = inserts.filter((row) => row.values.snapshotDate);
    expect(snaps).toHaveLength(4);
    expect(new Set(snaps.map((row) => row.values.snapshotDate))).toEqual(
      new Set(["2026-12-18"]),
    );
    expect(new Set(tenantCalls).size).toBe(4);
  });

  it("skips quietly when there are no stored prices", async () => {
    priceRows.mockReturnValue([]);
    await expect(runShowcaseDailyReplay(NOW)).resolves.toEqual({
      ok: true,
      skipped: true,
      reason: "no_prices",
      date: "2026-12-18",
    });
    expect(tenantCalls).toHaveLength(0);
    expect(inserts).toHaveLength(0);
  });

  it("writes nothing when the household is not the demo household", async () => {
    priceRows.mockReturnValue(rowsFor());
    demoHousehold = false;
    await expect(runShowcaseDailyReplay(NOW)).resolves.toMatchObject({
      skipped: true,
      reason: "no_tenant",
    });
    expect(inserts).toHaveLength(0);
  });
});
