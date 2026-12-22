import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0205_stripe_event_household";

describe("stripe event household migration", () => {
  const root = path.join(import.meta.dirname, "../..");
  const sql = readFileSync(
    path.join(root, "db/migrations", `${MIGRATION_TAG}.sql`),
    "utf8",
  );
  const down = readFileSync(
    path.join(root, "db/rollbacks", `${MIGRATION_TAG}.down.sql`),
    "utf8",
  );
  const journal = JSON.parse(
    readFileSync(path.join(root, "db/migrations/meta/_journal.json"), "utf8"),
  ) as {
    entries: { idx: number; tag: string; when: number }[];
  };

  it("adds a nullable household id and drops it on rollback", () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "household_id" uuid');
    expect(sql).not.toContain('"household_id" uuid NOT NULL');
    expect(sql).toContain('"billing_stripe_events_household_id_idx"');
    expect(down).toContain('DROP COLUMN IF EXISTS "household_id"');
    expect(down).toContain(
      'DROP INDEX IF EXISTS "billing_stripe_events_household_id_idx"',
    );
  });

  it("journals the migration after the tradingview window", () => {
    const entry = journal.entries.find((row) => row.tag === MIGRATION_TAG);
    const previous = journal.entries.find(
      (row) => row.tag === "0204_tradingview_token_window",
    );
    expect(entry?.idx).toBe(205);
    expect(entry && previous && entry.when > previous.when).toBe(true);
  });
});
