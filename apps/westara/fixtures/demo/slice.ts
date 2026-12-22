import type { DemoDataset, DemoHouseholdId } from "./types";

/** Keep one or more households. Rows for every other household are dropped. */
export function sliceDemoDataset(
  dataset: DemoDataset,
  householdIds: readonly DemoHouseholdId[],
): DemoDataset {
  const allow = new Set(householdIds);
  const keep = <T extends { householdId: DemoHouseholdId }>(
    rows: readonly T[],
  ) => rows.filter((row) => allow.has(row.householdId));

  return {
    ...dataset,
    households: dataset.households.filter((row) => allow.has(row.id)),
    users: keep(dataset.users),
    invites: keep(dataset.invites),
    accounts: keep(dataset.accounts),
    holdings: keep(dataset.holdings),
    transactions: keep(dataset.transactions),
    budgetEntries: keep(dataset.budgetEntries),
    actuals: keep(dataset.actuals),
    contracts: keep(dataset.contracts),
    rules: keep(dataset.rules),
    statements: keep(dataset.statements),
    receipts: keep(dataset.receipts),
    ais: keep(dataset.ais),
    brokers: keep(dataset.brokers),
    credits: keep(dataset.credits),
    aumSnapshots: keep(dataset.aumSnapshots),
    yearEnd: keep(dataset.yearEnd),
    watchlist: keep(dataset.watchlist),
    alerts: keep(dataset.alerts),
    momentum: keep(dataset.momentum),
    gates: keep(dataset.gates),
  };
}
