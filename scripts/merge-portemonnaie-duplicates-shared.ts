/**
 * Plan for duplicate EUR Portemonnaies. Pure.
 * A Giro, a savings book, a card, and an open-banking account are not merged
 * and are not promoted. Only flagged EUR Portemonnaies of one user collapse.
 * Every transaction stays: the caller moves rows, it does not drop lookalikes.
 */

import { isBankBookAccountName } from "../apps/westara/lib/captain/budget/budget-cash-withdrawal-shared";

export type PortemonnaieMergeRow = {
  id: string;
  userId: string;
  displayName: string;
  ownerLabel: string | null;
  name: string;
  currency: string;
  isPortemonnaie: boolean;
  linkedWallet: boolean;
  openBanking: boolean;
  createdAt: string;
  txCount: number;
  bookingCount: number;
};

export type PortemonnaieOwnerCount = {
  displayName: string;
  ownerLabel: string | null;
  oldWidgetCards: number;
  bankBooks: number;
  openBanking: number;
  bargeldUnflagged: number;
  flagged: number;
};

export type PortemonnaieMergeGroup = {
  userId: string;
  survivorId: string;
  dropIds: string[];
  transactionsToMove: number;
  bookingsToMove: number;
};

export type PortemonnaieMergePlan = {
  flaggedEur: number;
  openBankingExcluded: number;
  bankBooksExcluded: number;
  unflaggedBargeldNotPromoted: number;
  linkedUnflaggedWallets: number;
  mergeGroups: PortemonnaieMergeGroup[];
  duplicateWallets: number;
  transactionsToMove: number;
  bookingsToMove: number;
  owners: PortemonnaieOwnerCount[];
};

function isEur(row: PortemonnaieMergeRow): boolean {
  return row.currency.trim().toUpperCase() === "EUR";
}

/** What the old card treated as a wallet: manual EUR cash, not open banking. */
function wasOldWidgetCard(row: PortemonnaieMergeRow): boolean {
  return isEur(row) && !row.openBanking;
}

function isTruePortemonnaie(row: PortemonnaieMergeRow): boolean {
  return (
    row.isPortemonnaie &&
    isEur(row) &&
    !row.openBanking &&
    !isBankBookAccountName(row.name)
  );
}

function survivorRank(row: PortemonnaieMergeRow): string {
  const flagged = row.isPortemonnaie ? "0" : "1";
  const linked = row.linkedWallet ? "0" : "1";
  return `${flagged}|${linked}|${row.createdAt}|${row.id}`;
}

export function planPortemonnaieMerge(
  rows: readonly PortemonnaieMergeRow[],
): PortemonnaieMergePlan {
  const byUser = new Map<string, PortemonnaieMergeRow[]>();
  for (const row of rows) {
    const list = byUser.get(row.userId) ?? [];
    list.push(row);
    byUser.set(row.userId, list);
  }

  const mergeGroups: PortemonnaieMergeGroup[] = [];
  for (const [userId, list] of byUser) {
    const tins = list.filter(isTruePortemonnaie);
    if (tins.length < 2) continue;
    const ordered = [...tins].sort((a, b) =>
      survivorRank(a).localeCompare(survivorRank(b)),
    );
    const survivor = ordered[0];
    if (!survivor) continue;
    const drops = ordered.slice(1);
    mergeGroups.push({
      userId,
      survivorId: survivor.id,
      dropIds: drops.map((row) => row.id),
      transactionsToMove: drops.reduce((sum, row) => sum + row.txCount, 0),
      bookingsToMove: drops.reduce((sum, row) => sum + row.bookingCount, 0),
    });
  }

  const owners: PortemonnaieOwnerCount[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.userId}|${row.ownerLabel ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const same = rows.filter(
      (other) =>
        other.userId === row.userId &&
        (other.ownerLabel ?? "") === (row.ownerLabel ?? ""),
    );
    const count: PortemonnaieOwnerCount = {
      displayName: row.displayName,
      ownerLabel: row.ownerLabel,
      oldWidgetCards: same.filter(wasOldWidgetCard).length,
      bankBooks: same.filter(
        (item) => wasOldWidgetCard(item) && isBankBookAccountName(item.name),
      ).length,
      openBanking: same.filter((item) => item.openBanking).length,
      bargeldUnflagged: same.filter(
        (item) =>
          wasOldWidgetCard(item) &&
          !item.isPortemonnaie &&
          !isBankBookAccountName(item.name),
      ).length,
      flagged: same.filter(isTruePortemonnaie).length,
    };
    if (count.oldWidgetCards > 1 || count.flagged > 1) owners.push(count);
  }

  return {
    flaggedEur: rows.filter(isTruePortemonnaie).length,
    openBankingExcluded: rows.filter((row) => row.openBanking && isEur(row))
      .length,
    bankBooksExcluded: rows.filter(
      (row) => wasOldWidgetCard(row) && isBankBookAccountName(row.name),
    ).length,
    unflaggedBargeldNotPromoted: rows.filter(
      (row) =>
        wasOldWidgetCard(row) &&
        !row.isPortemonnaie &&
        !isBankBookAccountName(row.name),
    ).length,
    linkedUnflaggedWallets: rows.filter(
      (row) =>
        row.linkedWallet &&
        !row.isPortemonnaie &&
        isEur(row) &&
        !row.openBanking &&
        !isBankBookAccountName(row.name),
    ).length,
    mergeGroups,
    duplicateWallets: mergeGroups.reduce(
      (sum, group) => sum + group.dropIds.length,
      0,
    ),
    transactionsToMove: mergeGroups.reduce(
      (sum, group) => sum + group.transactionsToMove,
      0,
    ),
    bookingsToMove: mergeGroups.reduce(
      (sum, group) => sum + group.bookingsToMove,
      0,
    ),
    owners,
  };
}
