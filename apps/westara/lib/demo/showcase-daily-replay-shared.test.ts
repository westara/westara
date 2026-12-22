import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { newestOverviewDate } from "@/lib/captain/bridge/overview-insights-payload-shared";
import { priceHistoryStorageSymbol } from "@/lib/captain/pricing/price-lookup-shared";

import {
  planShowcaseDailySnapshots,
  showcaseActivityPair,
  showcaseBerlinToday,
} from "./showcase-daily-replay-shared";
import type { ShowcaseClose } from "./showcase-live-marks";
import { showcaseSalaryCategory } from "./showcase-tenant-config";
import { buildShowcasePlan } from "./showcase-tenant-plan";
import { showcaseReplayDates } from "./showcase-tenant-replay";

const NOW = new Date("2026-12-18T09:00:00.000Z");
const TODAY = "2026-12-18";
const appRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function closesFor(plan: ReturnType<typeof buildShowcasePlan>) {
  const out = new Map<string, ShowcaseClose[]>();
  for (const holding of plan.holdings) {
    if (holding.quoteMode === "statement") continue;
    out.set(
      priceHistoryStorageSymbol(holding),
      showcaseReplayDates("2025-10-31", TODAY).map((date) => ({
        date,
        close: holding.price,
      })),
    );
  }
  return out;
}

describe("showcase daily replay plan", () => {
  const plan = buildShowcasePlan(NOW);

  it("writes today's Berlin snapshot for each Showcase person, nothing older", () => {
    const result = planShowcaseDailySnapshots({
      plan,
      closes: closesFor(plan),
      today: TODAY,
    });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.snapshots).toHaveLength(4);
    expect(new Set(result.snapshots.map((row) => row.date))).toEqual(
      new Set([TODAY]),
    );
    expect(result.snapshots.some((row) => row.date < TODAY)).toBe(false);
    expect(
      result.snapshots.some((row) => row.date.startsWith("2026-11-")),
    ).toBe(false);
  });

  it("is idempotent: a rerun yields the same rows, one per person and date", () => {
    const a = planShowcaseDailySnapshots({
      plan,
      closes: closesFor(plan),
      today: TODAY,
    });
    const b = planShowcaseDailySnapshots({
      plan,
      closes: closesFor(plan),
      today: TODAY,
    });
    expect(b).toEqual(a);
    if (a.status !== "ready") throw new Error("expected ready");
    const keys = a.snapshots.map((row) => `${row.owner}:${row.date}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("skips a day with no stored prices without an error", () => {
    expect(
      planShowcaseDailySnapshots({ plan, closes: new Map(), today: TODAY }),
    ).toEqual({ status: "skipped", reason: "no_prices" });
  });

  it("skips on or before the fixed clock", () => {
    expect(
      planShowcaseDailySnapshots({
        plan,
        closes: closesFor(plan),
        today: "2026-10-31",
      }),
    ).toEqual({ status: "skipped", reason: "not_after_clock" });
  });

  it("formats the Berlin day, not the UTC day", () => {
    expect(showcaseBerlinToday(new Date("2026-12-17T23:30:00.000Z"))).toBe(
      "2026-12-18",
    );
  });
});

describe("showcase Insights Stand date", () => {
  const salary = showcaseSalaryCategory("full");

  it("moves the newest Showcase activity date to today", () => {
    const stuck = "2026-12-08";
    expect(newestOverviewDate([stuck, "2026-11-30"])).toBe(stuck);
    const pair = showcaseActivityPair(TODAY, salary);
    expect(pair.date).toBe(TODAY);
    expect(pair.monthStart).toBe("2026-12-01");
    expect(pair.monthEnd).toBe("2026-12-31");
    expect(newestOverviewDate([pair.date, "2026-11-30"])).toBe(TODAY);
  });

  it("keeps other tenants activity-based (newest row wins, no clock)", () => {
    expect(newestOverviewDate(["2026-06-02", "2026-06-10", null])).toBe(
      "2026-06-10",
    );
    expect(newestOverviewDate([])).toBeNull();
  });

  it("does not change the shared Insights loader", () => {
    const loader = readFileSync(
      resolve(appRoot, "lib/captain/bridge/overview-insights-loader.ts"),
      "utf8",
    );
    expect(loader).toContain("newestOverviewDate(input.activityDates)");
  });
});

describe("live price cron keeps demo users out", () => {
  it("listFleetUserIds filters demo tenants and Showcase never feeds it", () => {
    const queries = readFileSync(
      resolve(appRoot, "lib/db/cron-queries.ts"),
      "utf8",
    );
    const start = queries.indexOf("export async function listFleetUserIds");
    expect(queries.slice(start, start + 400)).toContain("notDemoUserSql");
    for (const file of [
      "lib/demo/showcase-daily-replay.ts",
      "lib/demo/showcase-daily-replay-shared.ts",
      "app/api/demo/showcase-replay-cron/route.ts",
    ]) {
      expect(readFileSync(resolve(appRoot, file), "utf8")).not.toContain(
        "listFleetUserIds",
      );
    }
  });
});
