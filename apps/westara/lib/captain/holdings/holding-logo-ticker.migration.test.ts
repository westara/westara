import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0201_holding_logo_ticker";

describe("holding logo ticker cache migration", () => {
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

  it("allows a listing ticker key and keeps ISIN and crypto keys", () => {
    expect(sql).toContain("ticker:[A-Z0-9]{1,12}");
    expect(sql).toContain("isin:[A-Z]{2}[A-Z0-9]{9}[0-9]");
    expect(sql).toContain("crypto:[A-Z0-9]{2,15}");
  });

  it("rolls back by dropping ticker rows and restoring the old check", () => {
    expect(down).toContain(
      'DELETE FROM "holding_logo_cache" WHERE "lookup_key" LIKE \'ticker:%\'',
    );
    expect(down).not.toContain("ticker:[A-Z0-9]");
  });

  it("is journaled after 0200 with a later when", () => {
    const previous = journal.entries.find((entry) => entry.idx === 200);
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(previous?.tag).toBe("0200_holding_logo_cache");
    expect(current).toMatchObject({ idx: 201, tag: MIGRATION_TAG });
    expect(current?.when).toBeGreaterThan(previous?.when ?? 0);
  });
});
