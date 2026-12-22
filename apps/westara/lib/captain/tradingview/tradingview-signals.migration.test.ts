import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0203_tradingview_signals";

describe("tradingview signals migration", () => {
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

  it("stores a hash, forces RLS, and caps the raw alert", () => {
    expect(sql).toContain('"tradingview_webhook_tokens"');
    expect(sql).toContain('"tradingview_signals"');
    expect(sql).toContain('"token_hash"');
    expect(sql).not.toContain("raw_token");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain(
      'ALTER TABLE "tradingview_webhook_tokens" FORCE ROW LEVEL SECURITY',
    );
    expect(sql).toContain(
      'ALTER TABLE "tradingview_signals" FORCE ROW LEVEL SECURITY',
    );
    expect(sql).toContain('char_length("raw_payload") <= 49152');
    expect(sql).toContain("interval '90 days'");
  });

  it("drops signals before the token table", () => {
    expect(down.indexOf('"tradingview_signals"')).toBeLessThan(
      down.indexOf('"tradingview_webhook_tokens"'),
    );
  });

  it("is journaled after 0202 with a later when", () => {
    const previous = journal.entries.find((entry) => entry.idx === 202);
    const current = journal.entries.find(
      (entry) => entry.tag === MIGRATION_TAG,
    );
    expect(previous?.tag).toBe("0202_whats_new_feedback");
    expect(current).toMatchObject({ idx: 203, tag: MIGRATION_TAG });
    expect(current?.when).toBeGreaterThan(previous?.when ?? 0);
  });
});

describe("tradingview token window migration", () => {
  const root = path.join(import.meta.dirname, "../../..");
  const sql = readFileSync(
    path.join(root, "db/migrations/0204_tradingview_token_window.sql"),
    "utf8",
  );
  const journal = JSON.parse(
    readFileSync(path.join(root, "db/migrations/meta/_journal.json"), "utf8"),
  ) as {
    entries: { idx: number; tag: string; when: number }[];
  };

  it("adds the shared window columns after 0203", () => {
    expect(sql).toContain('"rate_window_started_at"');
    expect(sql).toContain('"rate_window_count"');
    const previous = journal.entries.find((entry) => entry.idx === 203);
    const current = journal.entries.find(
      (entry) => entry.tag === "0204_tradingview_token_window",
    );
    expect(previous?.tag).toBe("0203_tradingview_signals");
    expect(current).toMatchObject({ idx: 204 });
    expect(current?.when).toBeGreaterThan(previous?.when ?? 0);
  });
});
