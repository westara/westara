/** Portable budget_entries snapshot — export/restore scripts and fixtures. */

export const BUDGET_SNAPSHOT_VERSION = 1 as const;

export type BudgetSnapshotRow = {
  year: number;
  month: number;
  category: string;
  flow: "expense" | "income";
  entryKind: "fixed" | "variable" | "one_time";
  recurrence: string;
  planned: number;
  actual: number;
  notes: string | null;
};

export type BudgetSnapshot = {
  version: typeof BUDGET_SNAPSHOT_VERSION;
  exportedAt: string;
  sourceUserId: string;
  label: string;
  rows: BudgetSnapshotRow[];
};

export function isBudgetSnapshot(value: unknown): value is BudgetSnapshot {
  if (!value || typeof value !== "object") return false;
  const snap = value as BudgetSnapshot;
  return (
    snap.version === BUDGET_SNAPSHOT_VERSION &&
    typeof snap.exportedAt === "string" &&
    typeof snap.sourceUserId === "string" &&
    typeof snap.label === "string" &&
    Array.isArray(snap.rows) &&
    snap.rows.every(
      (r) =>
        typeof r.year === "number" &&
        typeof r.month === "number" &&
        typeof r.category === "string" &&
        (r.flow === "expense" || r.flow === "income") &&
        typeof r.planned === "number" &&
        typeof r.actual === "number",
    )
  );
}

export function parseBudgetSnapshotJson(raw: string): BudgetSnapshot {
  const parsed: unknown = JSON.parse(raw);
  if (!isBudgetSnapshot(parsed)) {
    throw new Error("Invalid budget snapshot JSON");
  }
  return parsed;
}
