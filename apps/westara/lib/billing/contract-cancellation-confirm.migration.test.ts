import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0161_cancellation_confirm_tokens";
const MIGRATION_WHEN = 1791798600000;
const PROD_MAX_WHEN = 1791798500000;

describe("cancellation confirm tokens migration 0161", () => {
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

  it("stores only a hash and the app role cannot read it", () => {
    expect(sql).toContain(
      'CREATE TABLE IF NOT EXISTS "cancellation_confirm_tokens"',
    );
    expect(sql).toContain('char_length("token_hash") = 64');
    expect(sql).toContain(
      'ALTER TABLE "cancellation_confirm_tokens" ENABLE ROW LEVEL SECURITY',
    );
    expect(sql).toContain(
      'ALTER TABLE "cancellation_confirm_tokens" FORCE ROW LEVEL SECURITY',
    );
    expect(sql).toContain(
      'REVOKE ALL ON TABLE "cancellation_confirm_tokens" FROM captain_app',
    );
    expect(sql).not.toContain("CREATE POLICY");
    expect(sql).toContain("ON DELETE cascade");
    expect(sql).not.toContain("confirmation_email");
    expect(sql).not.toContain("account_email");
  });

  it("journal when is above the production max", () => {
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    const prodMax = journal.entries.find(
      (entry) => entry.tag === "0160_force_rls_service_tables",
    );
    expect(current?.idx).toBe(161);
    expect(current?.when).toBe(MIGRATION_WHEN);
    expect(prodMax?.when).toBe(PROD_MAX_WHEN);
    expect(current && current.when > PROD_MAX_WHEN).toBe(true);
    expect(journal.entries.at(-1)?.idx).toBe(journal.entries.length - 1);
    const times = journal.entries.map((entry) => entry.when);
    const sorted = [...times].sort((a, b) => (a < b ? -1 : 1));
    expect(times).toEqual(sorted);
  });
});
