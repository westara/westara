import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_TAG = "0152_budget_rules_unique_exact";
const MIGRATION_WHEN = 1791797800000;

type Row = {
  id: string;
  user_id: string;
  flow: string;
  normalized_pattern: string | null;
  category: string;
  amount_min: string | null;
  amount_max: string | null;
  superseded: boolean;
  created_at: string;
};

function simulateUnsupersede(rows: readonly Row[]): Row[] {
  const out: Row[] = [...rows];
  const groups = new Map<string, number[]>();
  for (let i = 0; i < out.length; i += 1) {
    const r = out[i];
    if (!r.normalized_pattern || r.normalized_pattern.length === 0) continue;
    const key = [
      r.user_id,
      r.flow,
      r.normalized_pattern,
      r.category,
      r.amount_min ?? "",
      r.amount_max ?? "",
    ].join("\u0000");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)?.push(i);
  }
  for (const idxs of groups.values()) {
    const sorted = [...idxs].sort((a, b) => {
      const ra = out[a];
      const rb = out[b];
      if (ra.superseded !== rb.superseded) return ra.superseded ? 1 : -1;
      if (ra.created_at !== rb.created_at)
        return ra.created_at < rb.created_at ? -1 : 1;
      return ra.id < rb.id ? -1 : 1;
    });
    const first = sorted[0];
    if (out[first].superseded) {
      out[first] = { ...out[first], superseded: false };
    }
  }
  return out;
}

describe("budget_rules exact unique migration 0152", () => {
  const sql = readFileSync(
    path.join(
      import.meta.dirname,
      `../../../db/migrations/${MIGRATION_TAG}.sql`,
    ),
    "utf8",
  );

  it("static checks: no delete, drops old index, creates new widened index with NULLS NOT DISTINCT", () => {
    expect(sql.toLowerCase()).not.toMatch(/\bdelete\s+from\b/);
    expect(sql).not.toMatch(/ROW LEVEL SECURITY|CREATE POLICY/i);
    expect(sql).toContain(
      'DROP INDEX IF EXISTS "budget_rules_user_flow_normalized_pattern_uidx"',
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "budget_rules_user_flow_pattern_exact_uidx"',
    );
    expect(sql).toContain(
      '"user_id", "flow", "normalized_pattern", "category", "amount_min", "amount_max"',
    );
    expect(sql).toContain("NULLS NOT DISTINCT");
    expect(sql).toContain('"superseded" = false');
    const dropAt = sql.indexOf("DROP INDEX IF EXISTS");
    const createAt = sql.indexOf("CREATE UNIQUE INDEX IF NOT EXISTS");
    const updateAt = sql.indexOf('UPDATE "budget_rules"');
    // The old narrow index must be gone before siblings are restored,
    // otherwise the restore itself violates it.
    expect(dropAt).toBeGreaterThan(-1);
    expect(updateAt).toBeGreaterThan(dropAt);
    expect(createAt).toBeGreaterThan(updateAt);
  });

  it("journal has idx 152, tag matches, when > 0151 and strictly increasing", () => {
    const journal = JSON.parse(
      readFileSync(
        path.join(
          import.meta.dirname,
          "../../../db/migrations/meta/_journal.json",
        ),
        "utf8",
      ),
    ) as { entries: { idx: number; when: number; tag: string }[] };
    const e151 = journal.entries.find(
      (e) => e.tag === "0151_budget_rules_source_unique",
    );
    const e152 = journal.entries.find((e) => e.tag === MIGRATION_TAG);
    expect(e152?.idx).toBe(152);
    expect(e152?.when).toBe(MIGRATION_WHEN);
    expect(e152 && e151 && e152.when > e151.when).toBe(true);
    const times = journal.entries.map((e) => e.when);
    const sorted = [...times].sort((a, b) => (a < b ? -1 : 1));
    expect(times).toEqual(sorted);
  });

  describe("pure TS simulation of un-supersede (step 1)", () => {
    const base: Row[] = [
      {
        id: "r1",
        user_id: "u1",
        flow: "expense",
        normalized_pattern: "paypal",
        category: "leisure",
        amount_min: null,
        amount_max: "20.00",
        superseded: false,
        created_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "r2",
        user_id: "u1",
        flow: "expense",
        normalized_pattern: "paypal",
        category: "shopping",
        amount_min: "20.01",
        amount_max: null,
        superseded: true,
        created_at: "2026-01-02T00:00:00.000Z",
      },
    ];

    it("(1) restores a hidden sibling when no active row exists in exact group", () => {
      const after = simulateUnsupersede(base);
      const r2 = after.find((r) => r.id === "r2") as Row;
      expect(r2.superseded).toBe(false);
      const active = after.filter((r) => !r.superseded);
      expect(active).toHaveLength(2);
    });

    it("(2) keeps later superseded when an active twin exists", () => {
      const rows: Row[] = [
        {
          id: "a1",
          user_id: "u1",
          flow: "expense",
          normalized_pattern: "amazon",
          category: "shopping",
          amount_min: null,
          amount_max: null,
          superseded: false,
          created_at: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "a2",
          user_id: "u1",
          flow: "expense",
          normalized_pattern: "amazon",
          category: "shopping",
          amount_min: null,
          amount_max: null,
          superseded: true,
          created_at: "2026-01-03T00:00:00.000Z",
        },
      ];
      const after = simulateUnsupersede(rows);
      expect(after.find((r) => r.id === "a1")?.superseded).toBe(false);
      expect(after.find((r) => r.id === "a2")?.superseded).toBe(true);
    });

    it("(3) restores only the oldest in a fully-superseded exact group", () => {
      const rows: Row[] = [
        {
          id: "s2",
          user_id: "u1",
          flow: "expense",
          normalized_pattern: "spotify",
          category: "entertainment",
          amount_min: null,
          amount_max: null,
          superseded: true,
          created_at: "2026-02-01T00:00:00.000Z",
        },
        {
          id: "s1",
          user_id: "u1",
          flow: "expense",
          normalized_pattern: "spotify",
          category: "entertainment",
          amount_min: null,
          amount_max: null,
          superseded: true,
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ];
      const after = simulateUnsupersede(rows);
      expect(after.find((r) => r.id === "s1")?.superseded).toBe(false);
      expect(after.find((r) => r.id === "s2")?.superseded).toBe(true);
    });

    it("(4) idempotent — running twice yields same active set", () => {
      const rows: Row[] = [
        {
          id: "x1",
          user_id: "u1",
          flow: "expense",
          normalized_pattern: "x",
          category: "c",
          amount_min: "1.00",
          amount_max: null,
          superseded: true,
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ];
      const a1 = simulateUnsupersede(rows);
      const a2 = simulateUnsupersede(a1);
      expect(a2.filter((r) => !r.superseded).map((r) => r.id)).toEqual(
        a1.filter((r) => !r.superseded).map((r) => r.id),
      );
    });

    it("(5) after simulation no two active rows share the exact 6-tuple", () => {
      const rows: Row[] = [
        {
          id: "k1",
          user_id: "u1",
          flow: "expense",
          normalized_pattern: "k",
          category: "c",
          amount_min: null,
          amount_max: null,
          superseded: false,
          created_at: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "k2",
          user_id: "u1",
          flow: "expense",
          normalized_pattern: "k",
          category: "c",
          amount_min: null,
          amount_max: null,
          superseded: true,
          created_at: "2026-01-02T00:00:00.000Z",
        },
        {
          id: "k3",
          user_id: "u1",
          flow: "expense",
          normalized_pattern: "k",
          category: "c",
          amount_min: "0.01",
          amount_max: null,
          superseded: true,
          created_at: "2026-01-03T00:00:00.000Z",
        },
      ];
      const after = simulateUnsupersede(rows);
      const active = after.filter((r) => !r.superseded);
      const seen = new Set<string>();
      for (const r of active) {
        const key = [
          r.user_id,
          r.flow,
          r.normalized_pattern,
          r.category,
          r.amount_min ?? "",
          r.amount_max ?? "",
        ].join("\u0000");
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    });
  });
});
