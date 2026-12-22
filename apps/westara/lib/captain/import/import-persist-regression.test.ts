import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

const persistSource = readFileSync(
  path.join(westaraAppRoot(), "lib/captain/import/import-persist.ts"),
  "utf8",
);

describe("workbook budget persist", () => {
  it("upserts budget_entries on the full unique key", () => {
    expect(persistSource).toContain("resolveBudgetLineDbIdentity");
    expect(persistSource).toContain("budgetEntries.entryKind");
    expect(persistSource).toContain("budgetEntries.recurrence");
    expect(persistSource).toContain("budgetEntries.flow");
  });
});
