import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = path.join(process.cwd(), "../..");

function readRepo(rel: string): string {
  return readFileSync(path.join(repoRoot, rel), "utf8");
}

describe("captain function search_path", () => {
  it("pins an empty search_path on tenant helpers", () => {
    const sql = readRepo(
      "apps/westara/db/migrations/0105_secure_function_search_path.sql",
    );
    const provision = readRepo("scripts/provision-captain-app-role.mts");

    for (const source of [sql, provision]) {
      expect(source).toMatch(
        /FUNCTION captain\.uid\(\)[\s\S]*?SECURITY DEFINER\s+SET search_path = ''/,
      );
      expect(source).toMatch(
        /FUNCTION captain\.household_ids_for_user\(\)[\s\S]*?SET search_path = ''/,
      );
      expect(source).toMatch(
        /FUNCTION captain\.household_admin_ids\(\)[\s\S]*?SET search_path = ''/,
      );
      expect(source).toContain("FROM public.households");
      expect(source).toContain("FROM public.household_members");
    }
  });
});
