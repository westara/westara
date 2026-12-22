import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0155_contract_cancellations";
const MIGRATION_WHEN = 1791798000000;

describe("contract cancellations migration 0155", () => {
  const sql = readFileSync(
    path.join(import.meta.dirname, `../../db/migrations/${MIGRATION_TAG}.sql`),
    "utf8",
  );
  const journal = JSON.parse(
    readFileSync(
      path.join(import.meta.dirname, "../../db/migrations/meta/_journal.json"),
      "utf8",
    ),
  ) as { entries: { idx: number; when: number; tag: string }[] };

  it("stores a public declaration the app role cannot read", () => {
    expect(sql).toContain(
      'CREATE TABLE IF NOT EXISTS "contract_cancellations"',
    );
    expect(sql).toContain(
      'ALTER TABLE "contract_cancellations" ENABLE ROW LEVEL SECURITY',
    );
    expect(sql).toContain(
      'ALTER TABLE "contract_cancellations" FORCE ROW LEVEL SECURITY',
    );
    expect(sql).toContain(
      'REVOKE ALL ON TABLE "contract_cancellations" FROM captain_app',
    );
    expect(sql).not.toContain("CREATE POLICY");
    expect(sql).toContain("ON DELETE set null");
    expect(sql).toContain('"household_id" uuid');
    expect(sql).not.toContain('"household_id" uuid NOT NULL');
    expect(sql).not.toContain('"user_id" uuid NOT NULL');
  });

  it("journal idx 155 is sequential and when is above 0154", () => {
    const previous = journal.entries.find(
      (entry) => entry.tag === "0154_receivable_accounts",
    );
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(current?.idx).toBe(155);
    expect(current?.when).toBe(MIGRATION_WHEN);
    expect(current && previous && current.when > previous.when).toBe(true);
    expect(journal.entries.at(-1)?.idx).toBe(journal.entries.length - 1);
    const times = journal.entries.map((entry) => entry.when);
    const sorted = [...times].sort((a, b) => (a < b ? -1 : 1));
    expect(times).toEqual(sorted);
  });
});
