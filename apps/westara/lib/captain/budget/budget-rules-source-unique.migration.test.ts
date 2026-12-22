import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0151_budget_rules_source_unique";
const MIGRATION_WHEN = 1791797750000;

describe("budget_rules source + unique pattern migration", () => {
  const sql = readFileSync(
    path.join(
      import.meta.dirname,
      `../../../db/migrations/${MIGRATION_TAG}.sql`,
    ),
    "utf8",
  );

  it("adds source, normalized_pattern, superseded without deleting rows", () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "source" text');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "normalized_pattern" text');
    expect(sql).toContain(
      'ADD COLUMN IF NOT EXISTS "superseded" boolean DEFAULT false NOT NULL',
    );
    expect(sql).toContain("budget_rules_source_check");
    expect(sql).toMatch(/'user'/);
    expect(sql).toMatch(/'starter'/);
    expect(sql).toMatch(/'ai_ask'/);
    expect(sql).toMatch(/'suggestion'/);
    expect(sql).toMatch(/'import'/);
    expect(sql).toMatch(/'merken'/);
    expect(sql.toLowerCase()).not.toMatch(/\bdelete\s+from\b/);
    expect(sql).toContain('"superseded" = true');
  });

  it("creates a partial unique index after marking later twins superseded", () => {
    const supersededAt = sql.indexOf('"superseded" = true');
    const indexAt = sql.indexOf(
      "budget_rules_user_flow_normalized_pattern_uidx",
    );
    expect(supersededAt).toBeGreaterThan(0);
    expect(indexAt).toBeGreaterThan(supersededAt);
    expect(sql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "budget_rules_user_flow_normalized_pattern_uidx"',
    );
    expect(sql).toContain('"user_id", "flow", "normalized_pattern"');
    expect(sql).toContain('"superseded" = false');
  });

  it("is journaled after 0150 with a greater when", () => {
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
    const previous = journal.entries.find((row) => row.idx === 150);
    expect(entry?.idx).toBe(151);
    expect(entry?.when).toBe(MIGRATION_WHEN);
    expect(entry && previous && entry.when > previous.when).toBe(true);
    expect(
      Math.max(...journal.entries.map((row) => row.idx)),
    ).toBeGreaterThanOrEqual(151);
  });
});
