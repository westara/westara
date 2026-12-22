/**
 * Referral reward ledger. Counts the free months a household was credited
 * per calendar year so the copy's "Bis zu 12 Monate pro Kalenderjahr" is a
 * rule the server holds, not only a promise in the UI.
 *
 * Owner writes. The captain's reward is granted by ops, so the read is what
 * the captain sees and the write is what ops uses.
 */

import "server-only";

import { and, eq, sql } from "drizzle-orm";

import {
  REFERRAL_REWARD_MONTHS_PER_YEAR,
  referralRewardCalendarYear,
  referralRewardMonthsRemaining,
} from "@/lib/captain/referral/referral-reward-cap-shared";
import { withOwnerDb } from "@/lib/db";
import { referralRewardMonths } from "@/lib/db/referral-schema";

export type ReferralRewardLedgerRow = {
  householdId: string;
  calendarYear: number;
  monthsGranted: number;
  remaining: number;
};

/** What the household was credited this calendar year, and what is left. */
export async function readReferralRewardLedger(
  householdId: string,
  now: Date = new Date(),
): Promise<ReferralRewardLedgerRow> {
  const calendarYear = referralRewardCalendarYear(now);
  const row = await withOwnerDb(async (db) => {
    const [found] = await db
      .select({ monthsGranted: referralRewardMonths.monthsGranted })
      .from(referralRewardMonths)
      .where(
        and(
          eq(referralRewardMonths.householdId, householdId),
          eq(referralRewardMonths.calendarYear, calendarYear),
        ),
      )
      .limit(1);
    return found;
  });
  const monthsGranted = Number(row?.monthsGranted ?? 0);
  return {
    householdId,
    calendarYear,
    monthsGranted,
    remaining: referralRewardMonthsRemaining({
      monthsGranted,
      year: calendarYear,
      now,
    }),
  };
}

/**
 * Credit one month. Refuses above the cap: the counter is bumped in the
 * same statement and the cap sits in its WHERE clause, so two concurrent
 * credits cannot both slip past it. Returns the ledger row, or null when the
 * cap is reached.
 */
export async function grantReferralRewardMonth(
  householdId: string,
  now: Date = new Date(),
): Promise<ReferralRewardLedgerRow | null> {
  const calendarYear = referralRewardCalendarYear(now);
  const row = await withOwnerDb(
    async (db): Promise<{ monthsGranted: number } | null> => {
      // One statement: bump the counter only while the year is under the cap.
      const [updated] = await db
        .update(referralRewardMonths)
        .set({
          monthsGranted: sql`${referralRewardMonths.monthsGranted} + 1`,
          updatedAt: now,
        })
        .where(
          and(
            eq(referralRewardMonths.householdId, householdId),
            eq(referralRewardMonths.calendarYear, calendarYear),
            sql`${referralRewardMonths.monthsGranted} < ${REFERRAL_REWARD_MONTHS_PER_YEAR}`,
          ),
        )
        .returning({ monthsGranted: referralRewardMonths.monthsGranted });
      if (updated) {
        return { monthsGranted: Number(updated.monthsGranted) };
      }
      // No row yet, or the year is already at the cap. Insert one month when
      // there is no row for this year; a row already at the cap stays.
      const [created] = await db
        .insert(referralRewardMonths)
        .values({
          householdId,
          calendarYear,
          monthsGranted: 1,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({
          target: [
            referralRewardMonths.householdId,
            referralRewardMonths.calendarYear,
          ],
        })
        .returning({ monthsGranted: referralRewardMonths.monthsGranted });
      // A concurrent insert won the row: that credit counted, this one does not.
      if (!created) return null;
      return { monthsGranted: Number(created.monthsGranted) };
    },
  );
  if (!row) return null;
  // The UPDATE already enforces months_granted < 12 before incrementing, so
  // a successful bump to 12 is the legitimate last month of the year. The
  // pre-increment helper referralRewardMonthAllowed would reject 12.
  if (row.monthsGranted > REFERRAL_REWARD_MONTHS_PER_YEAR) {
    return null;
  }
  return {
    householdId,
    calendarYear,
    monthsGranted: row.monthsGranted,
    remaining: referralRewardMonthsRemaining({
      monthsGranted: row.monthsGranted,
      year: calendarYear,
      now,
    }),
  };
}
