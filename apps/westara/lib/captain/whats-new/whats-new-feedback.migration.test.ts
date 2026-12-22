import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  WHATS_NEW_RELEASE_ID_SOURCE,
  WHATS_NEW_UPDATE_ID_SOURCE,
} from "@/lib/captain/whats-new/whats-new-shared";

const MIGRATION_TAG = "0202_whats_new_feedback";

describe("whats new feedback migration", () => {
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

  it("upserts one vote per captain, release, and bullet", () => {
    expect(sql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "whats_new_votes_user_release_update_uidx"',
    );
    expect(sql).toContain(
      'ON "whats_new_votes" ("user_id", "release_id", "update_id")',
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "whats_new_dismissals_user_release_uidx"',
    );
    expect(sql).toContain(WHATS_NEW_RELEASE_ID_SOURCE);
    expect(sql).toContain(WHATS_NEW_UPDATE_ID_SOURCE);
    expect(sql).toContain('char_length("comment") BETWEEN 1 AND 500');
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "whats_new_votes" TO captain_app',
    );
  });

  it("rolls back both tables", () => {
    expect(down).toContain('DROP TABLE IF EXISTS "whats_new_votes"');
    expect(down).toContain('DROP TABLE IF EXISTS "whats_new_dismissals"');
  });

  it("is journaled after 0201 with a later when", () => {
    const previous = journal.entries.find((entry) => entry.idx === 201);
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(previous?.tag).toBe("0201_holding_logo_ticker");
    expect(current).toMatchObject({ idx: 202, tag: MIGRATION_TAG });
    expect(current?.when).toBeGreaterThan(previous?.when ?? 0);
  });
});
