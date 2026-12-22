import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0200_holding_logo_cache";

describe("holding logo cache migration", () => {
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

  it("stores an ISIN or crypto symbol and lets the app role only read", () => {
    expect(sql).toContain('"holding_logo_cache"');
    expect(sql).toContain("isin:[A-Z]{2}[A-Z0-9]{9}[0-9]");
    expect(sql).toContain("crypto:[A-Z0-9]{2,15}");
    expect(sql).toContain('GRANT SELECT ON TABLE "holding_logo_cache"');
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).not.toContain("user_id");
    expect(sql).not.toContain("ticker");
  });

  it("rolls back by dropping the cache", () => {
    expect(down).toContain('DROP TABLE IF EXISTS "holding_logo_cache"');
  });

  it("is journaled after 0199 with a later when", () => {
    const previous = journal.entries.find((entry) => entry.idx === 199);
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(previous?.tag).toBe("0199_stripe_mode_ids");
    expect(current).toMatchObject({ idx: 200, tag: MIGRATION_TAG });
    expect(current?.when).toBeGreaterThan(previous?.when ?? 0);
  });
});
