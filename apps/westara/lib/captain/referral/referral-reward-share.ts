/**
 * The reward ledger as the referral share sees it: the months the household
 * was credited this calendar year and how many are left under the cap.
 */

import "server-only";

import { readReferralRewardLedger } from "@/lib/captain/referral/referral-reward-ledger";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";

export type ReferralRewardShare = {
  monthsGranted: number;
  monthsRemaining: number;
  calendarYear: number;
};

/** Null when the captain has no household to credit. */
export async function readReferralRewardLedgerForShare(
  userId: string,
  now: Date = new Date(),
): Promise<ReferralRewardShare | null> {
  const household = await getPrimaryHouseholdForUser(userId);
  if (!household) return null;
  const ledger = await readReferralRewardLedger(household.id, now);
  return {
    monthsGranted: ledger.monthsGranted,
    monthsRemaining: ledger.remaining,
    calendarYear: ledger.calendarYear,
  };
}
