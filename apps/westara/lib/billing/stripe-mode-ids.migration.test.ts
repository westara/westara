import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0199_stripe_mode_ids";

describe("stripe mode ids migration", () => {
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

  it("adds nullable sandbox columns and does not rewrite live ids", () => {
    expect(sql).toContain('"stripe_customer_id_sandbox" text');
    expect(sql).toContain('"stripe_subscription_id_sandbox" text');
    expect(sql).not.toMatch(/UPDATE\s+"household_billing"/i);
    expect(sql).not.toContain("DROP COLUMN");
  });

  it("rolls back by dropping only the sandbox columns", () => {
    expect(down).toContain(
      'DROP COLUMN IF EXISTS "stripe_customer_id_sandbox"',
    );
    expect(down).toContain(
      'DROP COLUMN IF EXISTS "stripe_subscription_id_sandbox"',
    );
    expect(down).not.toContain('DROP COLUMN IF EXISTS "stripe_customer_id"');
    expect(down).not.toContain(
      'DROP COLUMN IF EXISTS "stripe_subscription_id"',
    );
  });

  it("is journaled after 0198 with a later when", () => {
    const previous = journal.entries.find((entry) => entry.idx === 198);
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(previous?.tag).toBe("0198_btc_watch_balance_resume");
    expect(current).toMatchObject({ idx: 199, tag: MIGRATION_TAG });
    expect(current?.when).toBeGreaterThan(previous?.when ?? 0);
  });
});
