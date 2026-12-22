/**
 * In-memory apply of an account-merge plan. The database writer follows
 * the same steps. Undo restores the snapshot, including rollup cents.
 */

import {
  type AccountMergeAccount,
  type AccountMergeBooking,
  type AccountMergePlan,
  type AccountMergeResolution,
  type AccountMergeStatement,
  accountMergeUnresolvedAmbiguous,
  planAccountMerge,
} from "@/lib/captain/accounts/account-merge-shared";

export type AccountMergeLedger = {
  accounts: AccountMergeAccount[];
  bookings: AccountMergeBooking[];
  statements: AccountMergeStatement[];
  rules: { id: string; destinationAccountId: string | null }[];
  contracts: { id: string; paymentAccountId: string | null }[];
  connections: {
    id: string;
    accountId: string | null;
    status?: string | null;
    live?: boolean;
  }[];
  linkedLoans: { accountId: string; linkedLoanAccountId: string | null }[];
};

export type AccountMergeBatchSnapshot = {
  keepAccountId: string;
  dropAccountId: string;
  bookings: AccountMergeBooking[];
  accountsActive: Record<string, boolean | undefined>;
  statements: AccountMergeStatement[];
  rules: { id: string; destinationAccountId: string | null }[];
  contracts: { id: string; paymentAccountId: string | null }[];
  connections: AccountMergeLedger["connections"];
  linkedLoans: AccountMergeLedger["linkedLoans"];
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function rollupSignedCents(bookings: readonly AccountMergeBooking[]): number {
  return bookings.reduce((sum, row) => {
    if (row.splitRole === "identity") return sum;
    if (row.cleared && row.importHash) return sum;
    return sum + row.amountCents;
  }, 0);
}

export function applyAccountMergePlan(
  ledger: AccountMergeLedger,
  keepAccountId: string,
  dropAccountId: string,
  resolutions: Readonly<Record<string, AccountMergeResolution>> = {},
): {
  ledger: AccountMergeLedger;
  plan: AccountMergePlan;
  snapshot: AccountMergeBatchSnapshot;
  tombstoneIds: string[];
} {
  const keep = ledger.accounts.find((row) => row.id === keepAccountId);
  const drop = ledger.accounts.find((row) => row.id === dropAccountId);
  if (!keep || !drop) {
    throw new Error("CAPTAIN_ACCOUNT_NOT_FOUND");
  }
  const plan = planAccountMerge(keep, drop, ledger.bookings, {
    statements: ledger.statements,
    rules: ledger.rules,
    contracts: ledger.contracts,
    connections: ledger.connections,
    linkedLoans: ledger.linkedLoans,
  });
  if (!plan.ok) throw new Error(`ACCOUNT_MERGE_${plan.reason?.toUpperCase()}`);
  const unresolved = accountMergeUnresolvedAmbiguous(
    plan,
    dropAccountId,
    ledger.bookings,
    resolutions,
  );
  if (unresolved.length > 0) throw new Error("ACCOUNT_MERGE_AMBIGUOUS");

  const snapshot: AccountMergeBatchSnapshot = {
    keepAccountId,
    dropAccountId,
    bookings: clone(ledger.bookings),
    accountsActive: Object.fromEntries(
      ledger.accounts.map((row) => [row.id, row.hasLiveLink]),
    ),
    statements: clone(ledger.statements),
    rules: clone(ledger.rules),
    contracts: clone(ledger.contracts),
    connections: clone(ledger.connections),
    linkedLoans: clone(ledger.linkedLoans),
  };

  const next = clone(ledger);
  const byId = new Map(next.bookings.map((row) => [row.id, row]));
  const dropIds = new Set<string>();

  for (const pair of plan.pairs) {
    const survivor = byId.get(pair.survivorId);
    const loser = byId.get(pair.loserId);
    if (!survivor || !loser) continue;
    if (pair.carry.category) survivor.category = pair.carry.category;
    if (pair.carry.notes) survivor.notes = pair.carry.notes;
    if (pair.carry.contractId) survivor.contractId = pair.carry.contractId;
    if (pair.carry.receiptMatchIds.length > 0) {
      survivor.receiptMatchIds = [
        ...(survivor.receiptMatchIds ?? []),
        ...pair.carry.receiptMatchIds,
      ];
      loser.receiptMatchIds = [];
    }
    for (const legId of pair.carry.splitLegIds) {
      const leg = byId.get(legId);
      if (!leg) continue;
      leg.splitParentId = survivor.id;
      leg.accountId = keepAccountId;
    }
    for (const row of next.bookings) {
      if (row.transferPairId === loser.id) row.transferPairId = survivor.id;
    }
    if (survivor.accountId === dropAccountId) {
      survivor.accountId = keepAccountId;
    }
    dropIds.add(loser.id);
  }

  for (const group of plan.ambiguous) {
    for (const id of group.rowIds) {
      const row = byId.get(id);
      if (!row || row.accountId !== dropAccountId) continue;
      const choice = resolutions[id];
      if (choice === "keep_both") row.accountId = keepAccountId;
      if (choice === "drop_incoming") dropIds.add(row.id);
    }
  }

  for (const id of plan.moves) {
    const row = byId.get(id);
    if (!row || dropIds.has(id)) continue;
    row.accountId = keepAccountId;
  }

  const tombstoneIds: string[] = [];
  const keptBookings: AccountMergeBooking[] = [];
  for (const row of next.bookings) {
    if (!dropIds.has(row.id)) {
      keptBookings.push(row);
      continue;
    }
    if (!row.importHash?.trim()) continue;
    const tombstoneId = `tombstone:${row.id}`;
    tombstoneIds.push(tombstoneId);
    keptBookings.push({
      ...row,
      id: tombstoneId,
      accountId: keepAccountId,
      amountCents: 0,
      payee: "",
      bankPayee: null,
      notes: null,
      category: "Other",
      categoryUserSet: false,
      contractId: null,
      receiptMatchIds: [],
      splitRole: null,
      splitParentId: null,
      cleared: true,
      transferPairId: null,
      merken: false,
    });
  }
  next.bookings = keptBookings;

  for (const statement of next.statements) {
    if (statement.accountId === dropAccountId) {
      statement.accountId = keepAccountId;
    }
  }
  for (const rule of next.rules) {
    if (rule.destinationAccountId === dropAccountId) {
      rule.destinationAccountId = keepAccountId;
    }
  }
  for (const contract of next.contracts) {
    if (contract.paymentAccountId === dropAccountId) {
      contract.paymentAccountId = keepAccountId;
    }
  }
  let liveKept = false;
  for (const connection of next.connections) {
    if (connection.accountId !== dropAccountId) continue;
    connection.accountId = keepAccountId;
    if (connection.live && !liveKept) {
      liveKept = true;
      continue;
    }
    if (connection.status !== "revoked") connection.status = "revoked";
  }
  for (const loan of next.linkedLoans) {
    if (loan.linkedLoanAccountId === dropAccountId) {
      loan.linkedLoanAccountId = keepAccountId;
    }
  }
  const dropAccount = next.accounts.find((row) => row.id === dropAccountId);
  if (dropAccount) dropAccount.hasLiveLink = false;

  return { ledger: next, plan, snapshot, tombstoneIds };
}

export function undoAccountMergePlan(
  ledger: AccountMergeLedger,
  snapshot: AccountMergeBatchSnapshot,
): AccountMergeLedger {
  return {
    ...ledger,
    bookings: clone(snapshot.bookings),
    statements: clone(snapshot.statements),
    rules: clone(snapshot.rules),
    contracts: clone(snapshot.contracts),
    connections: clone(snapshot.connections),
    linkedLoans: clone(snapshot.linkedLoans),
    accounts: ledger.accounts.map((row) => {
      if (
        row.id !== snapshot.dropAccountId &&
        row.id !== snapshot.keepAccountId
      ) {
        return row;
      }
      const previous = snapshot.accountsActive[row.id];
      return previous === undefined ? row : { ...row, hasLiveLink: previous };
    }),
  };
}

export function accountMergeRollupCents(
  bookings: readonly AccountMergeBooking[],
): number {
  return rollupSignedCents(bookings);
}
