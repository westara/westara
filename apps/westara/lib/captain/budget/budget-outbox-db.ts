import Dexie, { type Table } from "dexie";

import type { BudgetOutboxEntry } from "@/lib/captain/budget/budget-outbox-shared";

class BudgetOutboxDatabase extends Dexie {
  queue!: Table<BudgetOutboxEntry, number>;

  constructor() {
    super("captain-budget-outbox");
    this.version(1).stores({
      queue: "++id, createdAt",
    });
    this.version(2).stores({
      queue: "++id, createdAt, ownerUserId",
    });
  }
}

let db: BudgetOutboxDatabase | null = null;

export function getBudgetOutboxDb(): BudgetOutboxDatabase {
  if (!db) db = new BudgetOutboxDatabase();
  return db;
}
