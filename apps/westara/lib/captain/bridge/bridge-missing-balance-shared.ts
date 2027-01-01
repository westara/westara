/**
 * Bank accounts with bookings but no balance, for the Übersicht: a total never
 * counts them as 0 in silence, it names them.
 */

import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { isCashOnHandAccountName } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { daysBetweenDates } from "@/lib/captain/budget/budget-reconcile-shared";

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

/** A typed balance is asked about again once it is this old. */
export const BRIDGE_BALANCE_CHECK_DAYS = 30;

export type BridgeDueBalance = {
  accountId: string;
  name: string;
  balanceEur: number;
  /** The day this balance holds for. */
  asOfDate: string;
};

type DueBalanceRow = BalanceRow &
  Pick<
    AccountSettingsRow,
    | "nativeCashBalance"
    | "nativeCurrency"
    | "cashOpeningAsOf"
    | "transactionCount"
    | "isPortemonnaie"
  >;

/**
 * The viewer's own bank balances nobody has looked at for a month, oldest
 * first. Bank links and depots keep themselves up to date. Euro accounts only:
 * the answer is saved in euros.
 *
 * Only where the typed balance is the one entry in the logbook: a new one is
 * added to any transfers beside it, so confirming "1.500" would change the
 * total there.
 */
export function bridgeDueBalances(
  rows: readonly DueBalanceRow[],
  viewerUserId: string,
  todayYmd: string,
): BridgeDueBalance[] {
  return rows
    .flatMap((row) => {
      const asOfDate = row.balanceAsOf;
      const balanceEur = row.nativeCashBalance;
      if (
        !row.isActive ||
        row.balanceMissing ||
        !asOfDate ||
        row.nativeCurrency.trim().toUpperCase() !== "EUR" ||
        balanceEur == null ||
        !Number.isFinite(balanceEur) ||
        !row.cashOpeningAsOf ||
        row.transactionCount !== 1 ||
        row.isPortemonnaie ||
        isCashOnHandAccountName(row.name) ||
        (row.userId != null && row.userId !== viewerUserId)
      ) {
        return [];
      }
      const age = daysBetweenDates(asOfDate, todayYmd);
      return age != null &&
        asOfDate < todayYmd &&
        age >= BRIDGE_BALANCE_CHECK_DAYS
        ? [{ accountId: row.id, name: row.name, balanceEur, asOfDate }]
        : [];
    })
    .sort((a, b) => a.asOfDate.localeCompare(b.asOfDate));
}
