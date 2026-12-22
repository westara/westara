import type { DemoCreditEntry, DemoDataset, DemoHouseholdId } from "./types";
import { demoInstant } from "./version";

export type DemoAuditCreditRow = {
  userEmail: string;
  action: "ai_chat";
  task: string;
  billedCredits: number;
  period: "current" | "previous";
  createdAt: string;
  datasetVersion: number;
};

export function creditInstant(period: DemoCreditEntry["period"]): string {
  return period === "current" ? demoInstant(0) : demoInstant(-32);
}

/** Expand compact ledger rows into audit_log shapes. The fixture file stays compact. */
export function expandDemoCredits(dataset: DemoDataset): DemoAuditCreditRow[] {
  const rows: DemoAuditCreditRow[] = [];
  for (const entry of dataset.credits) {
    const createdAt = creditInstant(entry.period);
    for (let index = 0; index < entry.count; index += 1) {
      rows.push({
        userEmail: entry.userEmail,
        action: "ai_chat",
        task: entry.task,
        billedCredits: entry.weight,
        period: entry.period,
        createdAt,
        datasetVersion: dataset.version,
      });
    }
  }
  return rows;
}

export function sumDemoCredits(
  dataset: DemoDataset,
  householdId: DemoHouseholdId,
  period: DemoCreditEntry["period"],
): number {
  return dataset.credits
    .filter((row) => row.householdId === householdId && row.period === period)
    .reduce((sum, row) => sum + row.weight * row.count, 0);
}
