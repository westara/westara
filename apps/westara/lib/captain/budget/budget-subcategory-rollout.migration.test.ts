import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0164_budget_subcategory_rollout";
const MIGRATION_WHEN = 1791832900000;

describe("budget subcategory rollout migration", () => {
  const sql = readFileSync(
    path.join(
      import.meta.dirname,
      `../../../db/migrations/${MIGRATION_TAG}.sql`,
    ),
    "utf8",
  );

  it("adds a default-off column and checks the three modes", () => {
    expect(sql).toContain(
      "ADD COLUMN IF NOT EXISTS \"subcategory_rollout\" text DEFAULT 'off' NOT NULL",
    );
    expect(sql).toContain("platform_budget_settings_subcategory_rollout_check");
    expect(sql).toContain("'householdOptIn'");
    expect(sql).toContain("'all'");
    expect(sql.toLowerCase()).not.toMatch(/\bdelete\s+from\b/);
  });

  it("is journaled after 0163", () => {
    const journal = JSON.parse(
      readFileSync(
        path.join(
          import.meta.dirname,
          "../../../db/migrations/meta/_journal.json",
        ),
        "utf8",
      ),
    ) as { entries: { idx: number; when: number; tag: string }[] };
    const entry = journal.entries.find((row) => row.tag === MIGRATION_TAG);
    const previous = journal.entries.find((row) => row.idx === 163);
    expect(entry?.idx).toBe(164);
    expect(entry?.when).toBe(MIGRATION_WHEN);
    expect(entry && previous && entry.when > previous.when).toBe(true);
  });
});
