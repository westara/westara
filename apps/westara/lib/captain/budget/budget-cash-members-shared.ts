/** Bargeld per household member: one Portemonnaie per member, summed. */

import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type CashMemberWallet = {
  id: string;
  userId: string;
  ownerLabel: string | null;
  balance: number;
  /** The one EUR tin. A linked Bargeld book without this flag is not the face. */
  isPortemonnaie?: boolean;
};

export type CashMemberTotal = {
  userId: string;
  /** Owner label of the member's first wallet (display fallback). */
  label: string | null;
  total: number;
  walletIds: string[];
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Books that make up the Portemonnaie stand.
 * A member with a flag contributes only that tin. A member with no flag
 * keeps a legacy link target.
 */
export function cashBooksForPortemonnaieStand<
  T extends { userId: string; isPortemonnaie?: boolean },
>(wallets: readonly T[]): T[] {
  const flaggedUsers = new Set(
    wallets
      .filter((wallet) => wallet.isPortemonnaie === true)
      .map((wallet) => wallet.userId),
  );
  if (flaggedUsers.size === 0) return [...wallets];
  return wallets.filter(
    (wallet) =>
      !flaggedUsers.has(wallet.userId) || wallet.isPortemonnaie === true,
  );
}

/** Group wallets by member, keep first-seen order, round per member. */
export function cashMemberTotals(
  wallets: readonly CashMemberWallet[],
): CashMemberTotal[] {
  const byUser = new Map<string, CashMemberTotal>();
  for (const wallet of cashBooksForPortemonnaieStand(wallets)) {
    const row = byUser.get(wallet.userId) ?? {
      userId: wallet.userId,
      label: wallet.ownerLabel?.trim() || null,
      total: 0,
      walletIds: [],
    };
    row.total = round2(row.total + wallet.balance);
    row.walletIds.push(wallet.id);
    if (!row.label && wallet.ownerLabel?.trim()) {
      row.label = wallet.ownerLabel.trim();
    }
    byUser.set(wallet.userId, row);
  }
  return [...byUser.values()];
}

/** Household total over all members (equals the sum of member totals). */
export function cashHouseholdTotal(
  members: readonly CashMemberTotal[],
): number {
  return round2(members.reduce((sum, row) => sum + row.total, 0));
}

/**
 * Wallets behind the face, the negative hint and the Verlauf.
 * Alle (no member): the actor's own wallets. A picked member: all of that
 * member's wallets, not only the first id.
 */
export function cashFaceWallets(
  wallets: readonly CashMemberWallet[],
  memberUserId: string | null,
  actorUserId: string,
): CashMemberWallet[] {
  const target = memberUserId ?? actorUserId;
  return cashBooksForPortemonnaieStand(wallets).filter(
    (wallet) => wallet.userId === target,
  );
}

/** Sum of one member's face wallets. */
export function cashFaceBalance(wallets: readonly CashMemberWallet[]): number {
  return round2(wallets.reduce((sum, wallet) => sum + wallet.balance, 0));
}

/**
 * Owner name for the wallet face. A one-person household stays "Portemonnaie".
 * Two or more: the face's member (the picked person, else the signed-in user).
 */
export function cashFaceOwnerName(
  members: readonly Pick<CashMemberTotal, "userId" | "label">[],
  memberUserId: string | null,
  actorUserId: string,
): string | null {
  if (members.length < 2) return null;
  const target = memberUserId ?? actorUserId;
  const name = members.find((row) => row.userId === target)?.label?.trim();
  return name || null;
}

/**
 * The wallet the page acts on: the picked member's own wallet, else (Ich /
 * Alle) the signed-in user's own wallet. Never another member's wallet: no
 * own wallet means null (empty state).
 */
export function cashActiveWalletId(
  wallets: readonly CashMemberWallet[],
  memberUserId: string | null,
  actorUserId: string,
): string | null {
  const target = memberUserId ?? actorUserId;
  const own = wallets.filter((wallet) => wallet.userId === target);
  const flagged = own.find((wallet) => wallet.isPortemonnaie === true);
  return (flagged ?? own[0])?.id ?? null;
}

/**
 * Accounts the Abhebungen control can name. The flag is first. A linked
 * Bargeld book and any other eligible manual book stay in the list so the
 * flag can move.
 */
export function cashTinChoices(
  wallets: readonly {
    id: string;
    userId: string;
    name: string;
    isPortemonnaie?: boolean;
  }[],
  promotable: readonly { id: string; userId: string; name: string }[],
  userId: string,
): { id: string; name: string }[] {
  const own = wallets.filter((wallet) => wallet.userId === userId);
  const ordered = [
    ...own.filter((wallet) => wallet.isPortemonnaie === true),
    ...own.filter((wallet) => wallet.isPortemonnaie !== true),
    ...promotable.filter((wallet) => wallet.userId === userId),
  ];
  const seen = new Set<string>();
  const out: { id: string; name: string }[] = [];
  for (const row of ordered) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    out.push({ id: row.id, name: row.name });
  }
  return out;
}

/**
 * Portemonnaie writes:
 * - Default (me / all): own wallet only.
 * - Partner wallet: same household and explicit ?person=<partner>.
 * - Outside the household: never.
 * Non-wallet accounts keep the normal household write model.
 */
export function canWriteCashWalletAccount(input: {
  actorUserId: string;
  accountUserId: string;
  isPortemonnaie: boolean;
  personFilter: HouseholdPersonFilter;
  householdMemberUserIds: readonly string[];
}): boolean {
  if (!input.isPortemonnaie) return true;
  if (input.accountUserId === input.actorUserId) return true;
  const members = input.householdMemberUserIds;
  if (!members.includes(input.actorUserId)) return false;
  if (!members.includes(input.accountUserId)) return false;
  return (
    input.personFilter.kind === "person" &&
    input.personFilter.userId === input.accountUserId
  );
}
