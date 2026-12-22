import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0208_referral_reward_stripe_credited";

describe("referral stripe credited migration", () => {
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

  it("adds the nullable credit, reservation, and intent markers and drops only those on rollback", () => {
    expect(sql).toContain(
      'ADD COLUMN IF NOT EXISTS "referrer_stripe_credited_at" timestamptz',
    );
    expect(sql).toContain(
      'ADD COLUMN IF NOT EXISTS "referred_stripe_credited_at" timestamptz',
    );
    expect(sql).toContain(
      'ADD COLUMN IF NOT EXISTS "referrer_ledger_reserved_at" timestamptz',
    );
    expect(sql).toContain(
      'ADD COLUMN IF NOT EXISTS "referred_ledger_reserved_at" timestamptz',
    );
    expect(sql).toContain(
      'ADD COLUMN IF NOT EXISTS "referrer_stripe_intent_at" timestamptz',
    );
    expect(sql).toContain(
      'ADD COLUMN IF NOT EXISTS "referred_stripe_intent_at" timestamptz',
    );
    expect(sql).not.toContain("NOT NULL");
    expect(down).toContain(
      'DROP COLUMN IF EXISTS "referrer_stripe_credited_at"',
    );
    expect(down).toContain(
      'DROP COLUMN IF EXISTS "referred_stripe_credited_at"',
    );
    expect(down).toContain(
      'DROP COLUMN IF EXISTS "referrer_ledger_reserved_at"',
    );
    expect(down).toContain(
      'DROP COLUMN IF EXISTS "referred_ledger_reserved_at"',
    );
    expect(down).toContain('DROP COLUMN IF EXISTS "referrer_stripe_intent_at"');
    expect(down).toContain('DROP COLUMN IF EXISTS "referred_stripe_intent_at"');
    expect(down).toMatch(/do not run this after the first settle/i);
    expect(down).not.toContain("referrer_granted_at");
  });

  it("journals idx 208 strictly after the settle columns", () => {
    const entry = journal.entries.find((row) => row.tag === MIGRATION_TAG);
    const previous = journal.entries.find(
      (row) => row.tag === "0207_referral_reward_settle",
    );
    expect(entry).toMatchObject({
      idx: 208,
      when: 1793887200000,
    });
    expect(previous?.when).toBe(1793800800000);
    expect(entry && previous && entry.when > previous.when).toBe(true);
  });
});
