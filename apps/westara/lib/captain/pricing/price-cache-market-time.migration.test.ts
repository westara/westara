import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { vendorMarketTime } from "@/lib/captain/pricing/market-session-shared";

const TAG = "0211_price_cache_market_time";
const root = path.join(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("price_cache.market_time", () => {
  it("adds one nullable column and drops only that on rollback", () => {
    const sql = read(`db/migrations/${TAG}.sql`);
    expect(sql).toContain(
      'ADD COLUMN IF NOT EXISTS "market_time" timestamp with time zone;',
    );
    expect(sql).not.toMatch(/NOT NULL|DEFAULT |UPDATE |DELETE /);
    expect(read(`db/rollbacks/${TAG}.down.sql`)).toContain(
      'ALTER TABLE "price_cache" DROP COLUMN IF EXISTS "market_time";',
    );
  });

  it("is in the journal", () => {
    const journal = JSON.parse(read("db/migrations/meta/_journal.json")) as {
      entries: { idx: number; tag: string }[];
    };
    expect(journal.entries.find((entry) => entry.tag === TAG)?.idx).toBe(211);
  });
});

describe("vendorMarketTime", () => {
  const now = new Date("2026-12-26T08:00:00Z");

  it("reads Unix seconds", () => {
    expect(vendorMarketTime(1_798_135_200, now)?.toISOString()).toBe(
      "2026-12-24T18:00:00.000Z",
    );
  });

  it("refuses what no trade can be", () => {
    for (const value of [
      undefined,
      null,
      0,
      -5,
      Number.NaN,
      "1798135200",
      now.getTime() / 1000 + 3_600,
      now.getTime(),
    ]) {
      expect(vendorMarketTime(value, now)).toBeNull();
    }
  });
});
