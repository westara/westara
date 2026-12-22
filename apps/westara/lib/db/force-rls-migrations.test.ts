import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const migrationsDir = resolve(process.cwd(), "db/migrations");

function quotedTables(sql: string, verb: "ENABLE" | "FORCE"): string[] {
  const pattern = new RegExp(
    `ALTER TABLE "([^"]+)" ${verb} ROW LEVEL SECURITY`,
    "g",
  );
  return [...sql.matchAll(pattern)].map((match) => match[1] ?? "");
}

describe("FORCE RLS in the migration journal", () => {
  it("forces every table whose migration enables row-level security", () => {
    const files = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const enabled = new Set<string>();
    const forced = new Set<string>();
    for (const file of files) {
      const sql = readFileSync(resolve(migrationsDir, file), "utf8");
      for (const table of quotedTables(sql, "ENABLE")) enabled.add(table);
      for (const table of quotedTables(sql, "FORCE")) forced.add(table);
    }

    const missing = [...enabled].filter((table) => !forced.has(table)).sort();
    expect(missing).toEqual([]);
    expect(enabled.size).toBeGreaterThan(30);
    expect(forced.has("budget_transactions")).toBe(true);
    expect(forced.has("household_billing")).toBe(true);
    expect(forced.has("user_feedback")).toBe(true);
  });
});
