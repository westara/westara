import { POSITION_QTY_EPSILON } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { logbookCountsTowardPositionQuantity } from "@/lib/captain/reports/logbook-shared";

export type CrossAccountHoldingRef = {
  accountId: string;
  quantity: number;
};

export type CrossAccountTransactionRef = {
  accountId: string;
  transactionType: string;
  /** SHA256 import identity — unique per depot when set. */
  importHash?: string | null;
  /** Vendor / broker order id — unique per depot when set. */
  externalRef?: string | null;
};

export type CrossAccountConsolidationPlan = {
  symbol: string;
  canonicalAccountId: string;
  moveFromAccountIds: string[];
};

function openingBalanceAccounts(
  transactions: CrossAccountTransactionRef[],
): string[] {
  const accounts = new Set<string>();
  for (const row of transactions) {
    if (row.transactionType === "opening_balance") {
      accounts.add(row.accountId);
    }
  }
  return [...accounts];
}

function positionEventCount(
  transactions: CrossAccountTransactionRef[],
  accountId: string,
): number {
  return transactions.filter(
    (row) =>
      row.accountId === accountId &&
      logbookCountsTowardPositionQuantity(row.transactionType),
  ).length;
}

/**
 * Per-depot unique indexes apply when identity is set (`IS NOT NULL`), including
 * empty strings. Those fills stay on their depot — never mix lots.
 */
function logbookRowHasVendorIdentity(
  row: Pick<CrossAccountTransactionRef, "importHash" | "externalRef">,
): boolean {
  return row.externalRef != null || row.importHash != null;
}

function accountHasOnlyLooseRows(
  transactions: CrossAccountTransactionRef[],
  accountId: string,
): boolean {
  const rows = transactions.filter((row) => row.accountId === accountId);
  if (rows.length === 0) return false;
  return rows.every((row) => !logbookRowHasVendorIdentity(row));
}

export type CrossAccountMoveCandidate = CrossAccountTransactionRef & {
  id: string;
};

/** Ids the heal may reassign — identity-less rows on the planned source depots. */
export function selectLooseLogbookIdsToMove(input: {
  moveFromAccountIds: readonly string[];
  transactions: readonly CrossAccountMoveCandidate[];
}): string[] {
  return input.transactions
    .filter(
      (row) =>
        input.moveFromAccountIds.includes(row.accountId) &&
        !logbookRowHasVendorIdentity(row),
    )
    .map((row) => row.id);
}

/** Pick one account when the same ticker is split across depot accounts. */
export function planCrossAccountSymbolConsolidation(input: {
  symbol: string;
  holdings: CrossAccountHoldingRef[];
  transactions: CrossAccountTransactionRef[];
}): CrossAccountConsolidationPlan | null {
  const symbol = input.symbol.trim().toUpperCase();
  if (!symbol) return null;

  const openHoldings = input.holdings.filter(
    (row) => row.quantity > POSITION_QTY_EPSILON,
  );
  const txAccountIds = [
    ...new Set(input.transactions.map((row) => row.accountId)),
  ];

  if (txAccountIds.length <= 1) return null;

  let canonicalAccountId: string | null = null;

  if (openHoldings.length === 1) {
    canonicalAccountId = openHoldings[0]?.accountId ?? null;
  } else if (openHoldings.length === 0) {
    const openingAccounts = openingBalanceAccounts(input.transactions);
    if (openingAccounts.length === 1) {
      canonicalAccountId = openingAccounts[0] ?? null;
    } else {
      const ranked = [...txAccountIds].sort((a, b) => {
        const countDiff =
          positionEventCount(input.transactions, b) -
          positionEventCount(input.transactions, a);
        if (countDiff !== 0) return countDiff;
        return a.localeCompare(b);
      });
      canonicalAccountId = ranked[0] ?? null;
    }
  } else {
    return null;
  }

  if (!canonicalAccountId) return null;

  const moveFromAccountIds = txAccountIds.filter(
    (accountId) =>
      accountId !== canonicalAccountId &&
      accountHasOnlyLooseRows(input.transactions, accountId),
  );
  if (moveFromAccountIds.length === 0) return null;

  return {
    symbol,
    canonicalAccountId,
    moveFromAccountIds,
  };
}
