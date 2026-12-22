import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0196_household_membership_history";

describe("household membership history migration", () => {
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

  it("creates the closed-window table, forces RLS, and grants captain_app", () => {
    expect(sql).toContain(
      'CREATE TABLE IF NOT EXISTS "household_membership_history"',
    );
    expect(sql).toContain(
      'ALTER TABLE "household_membership_history" ENABLE ROW LEVEL SECURITY',
    );
    expect(sql).toContain(
      'ALTER TABLE "household_membership_history" FORCE ROW LEVEL SECURITY',
    );
    expect(sql).toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "household_membership_history" TO captain_app',
    );
    expect(sql).toContain('CHECK ("left_at" >= "joined_at")');
  });

  it("rolls back by dropping only the history table", () => {
    expect(down).toContain(
      'DROP TABLE IF EXISTS "household_membership_history"',
    );
    expect(down).not.toContain('DROP TABLE IF EXISTS "household_members"');
  });

  it("is journaled after 0195 with a later when", () => {
    const previous = journal.entries.find((entry) => entry.idx === 195);
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(previous?.tag).toBe("0195_savings_goals_writer");
    expect(current).toMatchObject({ idx: 196, tag: MIGRATION_TAG });
    expect(current?.when).toBeGreaterThan(previous?.when ?? 0);
    expect(journal.entries.at(-1)?.idx).toBe(journal.entries.length - 1);
    const times = journal.entries.map((entry) => entry.when);
    const sorted = [...times].sort((a, b) => a - b);
    expect(times).toEqual(sorted);
    expect(new Set(times).size).toBe(times.length);
  });
});
