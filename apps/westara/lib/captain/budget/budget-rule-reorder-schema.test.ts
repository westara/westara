import { describe, expect, it } from "vitest";

import {
  BUDGET_RULE_PRIORITY_STEP,
  BUDGET_RULE_REORDER_MAX,
  prioritiesForReorder,
} from "@/lib/captain/budget/budget-rules-shared";
import { budgetRuleReorderSchema } from "@/lib/validations";

/** Version-4 UUIDs so Zod 4 accepts the fixture list. */
function reorderIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const tail = index.toString(16).padStart(12, "0");
    return `00000000-0000-4000-8000-${tail}`;
  });
}

describe("budget rule reorder schema", () => {
  it("accepts a list longer than 200 rules", () => {
    const parsed = budgetRuleReorderSchema.safeParse({
      orderedIds: reorderIds(201),
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects a list past the reorder cap", () => {
    const parsed = budgetRuleReorderSchema.safeParse({
      orderedIds: reorderIds(BUDGET_RULE_REORDER_MAX + 1),
    });
    expect(parsed.success).toBe(false);
  });

  it("keeps a full-list priority inside a 32-bit integer", () => {
    const ids = reorderIds(BUDGET_RULE_REORDER_MAX);
    const map = prioritiesForReorder(ids);
    const top = map.get(ids[0]);
    expect(top).toBe(BUDGET_RULE_REORDER_MAX * BUDGET_RULE_PRIORITY_STEP);
    expect(top).toBeLessThanOrEqual(2_147_483_647);
    expect(map.size).toBe(BUDGET_RULE_REORDER_MAX);
  });
});
