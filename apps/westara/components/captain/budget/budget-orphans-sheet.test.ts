import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/budget/budget-orphans-sheet.tsx",
  ),
  "utf8",
);

describe("Ohne Konto sheet assign", () => {
  it("lets captains pick a cash account and assign selected lines", () => {
    expect(source).toContain('data-testid="budget-orphans-account"');
    expect(source).toContain('data-testid="budget-orphans-assign"');
    expect(source).toContain("bulkAssignBudgetTransactionsInChunks");
    expect(source).toContain("accountsForActualsPicker");
    expect(source).toContain('variant="gold"');
    expect(source).toContain("CaptainDecisionRow");
    expect(source).toContain("captain-quiet-outline");
    expect(source).toContain("FormattedDate");
    expect(source).not.toContain('variant="ghost"');
  });
});
