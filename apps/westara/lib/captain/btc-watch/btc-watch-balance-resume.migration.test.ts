import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0198_btc_watch_balance_resume";

describe("btc watch balance resume migration", () => {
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

  it("adds the in-progress UTXO sum without touching the published balance", () => {
    expect(sql).toContain('"balance_scan_receive_cursor" integer NOT NULL');
    expect(sql).toContain('"balance_scan_change_cursor" integer NOT NULL');
    expect(sql).toContain('"balance_scan_sats" bigint NOT NULL');
    expect(sql).not.toContain('"balance_sats"');
  });

  it("rolls back by dropping only the scan columns", () => {
    expect(down).toContain('DROP COLUMN IF EXISTS "balance_scan_sats"');
    expect(down).toContain(
      'DROP COLUMN IF EXISTS "balance_scan_receive_cursor"',
    );
    expect(down).not.toContain('DROP COLUMN IF EXISTS "balance_sats"');
    expect(down).not.toContain('DROP TABLE IF EXISTS "btc_watch_connections"');
  });

  it("is journaled after 0197 with a later when", () => {
    const previous = journal.entries.find((entry) => entry.idx === 197);
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(previous?.tag).toBe("0197_drop_braiins");
    expect(current).toMatchObject({ idx: 198, tag: MIGRATION_TAG });
    expect(current?.when).toBeGreaterThan(previous?.when ?? 0);
    expect(journal.entries.at(-1)?.idx).toBe(journal.entries.length - 1);
    const times = journal.entries.map((entry) => entry.when);
    const sorted = [...times].sort((a, b) => a - b);
    expect(times).toEqual(sorted);
    expect(new Set(times).size).toBe(times.length);
  });
});
