import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0153_account_merge_batches";
const MIGRATION_WHEN = 1791797850000;

describe("account_merge_batches migration 0153", () => {
  const sql = readFileSync(
    path.join(
      import.meta.dirname,
      `../../../db/migrations/${MIGRATION_TAG}.sql`,
    ),
    "utf8",
  );

  it("creates the undo table with owner RLS, force, and no secret columns", () => {
    expect(sql.toLowerCase()).not.toMatch(/\bdelete\s+from\b/);
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "account_merge_batches"');
    expect(sql).toContain(
      '"user_id" uuid NOT NULL REFERENCES "profiles"("id")',
    );
    expect(sql).toContain('"keep_account_id" uuid NOT NULL');
    expect(sql).toContain('"drop_account_snapshot" jsonb NOT NULL');
    expect(sql).toContain('"moved_ids" uuid[] NOT NULL');
    expect(sql).toContain('"dropped_rows" jsonb NOT NULL');
    expect(sql).toContain('"carried_fields" jsonb NOT NULL');
    expect(sql).toContain('"repointed_refs" jsonb NOT NULL');
    expect(sql).toContain('"restore_until" timestamptz NOT NULL');
    expect(sql).toContain('"restored_at" timestamptz');
    expect(sql).toContain('"purged_at" timestamptz');
    expect(sql).not.toMatch(/iban|secret|token|password/i);
    expect(sql).toContain(
      'ALTER TABLE "account_merge_batches" ENABLE ROW LEVEL SECURITY',
    );
    expect(sql).toContain(
      'ALTER TABLE "account_merge_batches" FORCE ROW LEVEL SECURITY',
    );
    expect(sql).toContain('"user_id" = (SELECT captain.uid())');
    expect(sql).toContain("account_merge_batches_select");
    expect(sql).toContain("account_merge_batches_insert");
    expect(sql).toContain("account_merge_batches_update");
    expect(sql).toContain("account_merge_batches_delete");
    expect(sql).toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "account_merge_batches" TO captain_app',
    );
  });

  it("journal has idx 153, tag matches, when > 0152 and strictly increasing", () => {
    const journal = JSON.parse(
      readFileSync(
        path.join(
          import.meta.dirname,
          "../../../db/migrations/meta/_journal.json",
        ),
        "utf8",
      ),
    ) as { entries: { idx: number; when: number; tag: string }[] };
    const previous = journal.entries.find(
      (entry) => entry.tag === "0152_budget_rules_unique_exact",
    );
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(current?.idx).toBe(153);
    expect(current?.when).toBe(MIGRATION_WHEN);
    expect(current && previous && current.when > previous.when).toBe(true);
    expect(journal.entries.at(-1)?.idx).toBe(journal.entries.length - 1);
    const times = journal.entries.map((entry) => entry.when);
    const sorted = [...times].sort((a, b) => (a < b ? -1 : 1));
    expect(times).toEqual(sorted);
  });
});
