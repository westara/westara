import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0206_savings_goal_kind";

describe("savings goal kind migration", () => {
  const root = path.join(import.meta.dirname, "../../..");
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

  it("adds a nullable kind and drops it on rollback", () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "kind" text');
    expect(sql).not.toContain('"kind" text NOT NULL');
    expect(sql).toContain("savings_goals_kind");
    expect(sql).toContain("'holiday'");
    expect(down).toContain('DROP COLUMN IF EXISTS "kind"');
    expect(down).toContain('DROP CONSTRAINT IF EXISTS "savings_goals_kind"');
  });

  it("journals the migration after the stripe household link", () => {
    const entry = journal.entries.find((row) => row.tag === MIGRATION_TAG);
    const previous = journal.entries.find(
      (row) => row.tag === "0205_stripe_event_household",
    );
    expect(entry?.idx).toBe(206);
    expect(entry && previous && entry.when > previous.when).toBe(true);
  });
});
