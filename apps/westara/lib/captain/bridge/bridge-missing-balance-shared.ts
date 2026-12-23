/**
 * Bank accounts with bookings but no balance, for the Übersicht: a total never
 * counts them as 0 in silence, it names them.
 */

import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";

export type BridgeMissingBalance = {
  accountId: string;
  name: string;
  bookingCount: number;
  lastBookingDate: string | null;
  /** Only the owner of the account can enter its balance. */
  mine: boolean;
};

export type BridgeBalancesAsOf = { count: number; asOfDate: string };

type BalanceRow = Pick<
  AccountSettingsRow,
  "id" | "userId" | "name" | "isActive" | "balanceMissing" | "balanceAsOf"
>;

export function bridgeMissingBalances(
  rows: readonly BalanceRow[],
  viewerUserId: string,
): BridgeMissingBalance[] {
  return rows.flatMap((row) =>
    row.isActive && row.balanceMissing
      ? [
          {
            accountId: row.id,
            name: row.name,
            bookingCount: row.balanceMissing.bookingCount,
            lastBookingDate: row.balanceMissing.lastBookingDate,
            mine: row.userId == null || row.userId === viewerUserId,
          },
        ]
      : [],
  );
}

/**
 * "2 accounts, as of 21 December" under the total. Only when typed or imported
 * bank balances are all there is: live prices and bank links are newer than
 * any such day. The oldest balance counts.
 */
export function bridgeBalancesAsOf(
  rows: readonly BalanceRow[],
): BridgeBalancesAsOf | null {
  const active = rows.filter((row) => row.isActive && !row.balanceMissing);
  const days = active.flatMap((row) => row.balanceAsOf ?? []);
  const asOfDate = days.toSorted()[0];
  if (!asOfDate || days.length !== active.length) return null;
  return { count: active.length, asOfDate };
}
