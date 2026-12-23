import { describe, expect, it } from "vitest";
import { SHOWCASE_WRITTEN_COUNT_TABLES } from "./showcase-count-tables";
import { buildShowcasePlan } from "./showcase-tenant-plan";

describe("SHOWCASE_WRITTEN_COUNT_TABLES", () => {
  it("only names keys that exist in plan.counts with a positive count", () => {
    const counts: Record<string, number> = buildShowcasePlan().counts;
    for (const [table, key] of SHOWCASE_WRITTEN_COUNT_TABLES) {
      expect(Object.hasOwn(counts, key), `${table} -> ${key}`).toBe(true);
      expect(counts[key], `${table} -> ${key}`).toBeGreaterThan(0);
    }
  });
});
