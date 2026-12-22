import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0154_receivable_accounts";
const MIGRATION_WHEN = 1791797900000;

describe("receivable accounts migration 0154", () => {
  const sql = readFileSync(
    path.join(
      import.meta.dirname,
      `../../../db/migrations/${MIGRATION_TAG}.sql`,
    ),
    "utf8",
  );
  const journal = JSON.parse(
    readFileSync(
      path.join(
        import.meta.dirname,
        "../../../db/migrations/meta/_journal.json",
      ),
      "utf8",
    ),
  ) as { entries: { idx: number; when: number; tag: string }[] };

  it("adds the enum value before commit and does not use it in the same transaction", () => {
    const commitAt = sql.indexOf("COMMIT;");
    expect(commitAt).toBeGreaterThan(-1);
    expect(sql.indexOf("ADD VALUE IF NOT EXISTS 'receivable'")).toBeLessThan(
      commitAt,
    );
    expect(sql.indexOf("CREATE TABLE")).toBeGreaterThan(commitAt);
    expect(sql.slice(commitAt)).not.toContain("'receivable'");
  });

  it("creates the three tables with owner RLS, force, and account deletion coverage", () => {
    for (const table of [
      "receivable_terms",
      "receivable_events",
      "receivable_match_rejects",
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS "${table}"`);
      expect(sql).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
      expect(sql).toContain(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
      expect(sql).toContain(`"${table}_select"`);
      expect(sql).toContain(`"${table}_insert"`);
      expect(sql).toContain(`"${table}_update"`);
      expect(sql).toContain(`"${table}_delete"`);
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "${table}" TO captain_app`,
      );
    }
    expect(sql).toContain('"user_id" = (SELECT captain.uid())');
    expect(sql).toContain(
      '"account_id" uuid NOT NULL UNIQUE REFERENCES "accounts"("id") ON DELETE CASCADE',
    );
    expect(sql).toContain('REFERENCES "accounts"("id") ON DELETE CASCADE');
    expect(sql).toContain('REFERENCES "profiles"("id") ON DELETE CASCADE');
    expect(sql).toContain(
      '"budget_transaction_id" uuid REFERENCES "budget_transactions"("id") ON DELETE SET NULL',
    );
    expect(sql).toContain(
      '"budget_transaction_id" uuid NOT NULL REFERENCES "budget_transactions"("id") ON DELETE CASCADE',
    );
  });

  it("journal idx 154 is sequential and when is above 0153", () => {
    const previous = journal.entries.find(
      (entry) => entry.tag === "0153_account_merge_batches",
    );
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(current?.idx).toBe(154);
    expect(current?.when).toBe(MIGRATION_WHEN);
    expect(current && previous && current.when > previous.when).toBe(true);
    expect(MIGRATION_WHEN).toBeGreaterThanOrEqual(1791797900000);
    expect(journal.entries.at(-1)?.idx).toBe(journal.entries.length - 1);
    const times = journal.entries.map((entry) => entry.when);
    const sorted = [...times].sort((a, b) => (a < b ? -1 : 1));
    expect(times).toEqual(sorted);
  });
});
