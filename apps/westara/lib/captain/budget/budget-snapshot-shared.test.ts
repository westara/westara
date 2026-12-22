import { describe, expect, it } from "vitest";

import {
  BUDGET_SNAPSHOT_VERSION,
  isBudgetSnapshot,
  parseBudgetSnapshotJson,
} from "@/lib/captain/budget/budget-snapshot-shared";

describe("budget-snapshot-shared", () => {
  it("parses a valid snapshot", () => {
    const raw = JSON.stringify({
      version: BUDGET_SNAPSHOT_VERSION,
      exportedAt: "2026-07-06T12:00:00.000Z",
      sourceUserId: "user-1",
      label: "demo",
      rows: [
        {
          year: 2026,
          month: 3,
          category: "Groceries",
          flow: "expense",
          entryKind: "variable",
          recurrence: "monthly",
          planned: 400,
          actual: 420,
          notes: null,
        },
      ],
    });
    const snap = parseBudgetSnapshotJson(raw);
    expect(snap.rows).toHaveLength(1);
    expect(isBudgetSnapshot(snap)).toBe(true);
  });

  it("rejects invalid snapshot", () => {
    expect(() => parseBudgetSnapshotJson("{}")).toThrow(
      /Invalid budget snapshot/,
    );
  });
});
