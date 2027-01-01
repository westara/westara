/**
 * Does a contract's rhythm fit its bookings? Either the debits come in
 * another rhythm than the one set, or the next one did not come. Pure.
 */

import {
  amountsWithinBand,
  isUtilityContractCategory,
} from "@/lib/captain/contracts/contracts-scan-shared";
import type {
  ContractCadence,
  HouseholdContractRow,
} from "@/lib/captain/contracts/contracts-shared";
import {
  addCalendarDays,
  contractNextDebitIso,
} from "@/lib/captain/contracts/contracts-table-shared";

export type ContractRhythmRow = Pick<
  HouseholdContractRow,
  | "status"
  | "cadence"
  | "category"
  | "kind"
  | "lastAmount"
  | "accountBookedUntil"
  | "laterPayeeDebitIso"
> & { evidenceBookings: readonly { date: string; amount: number }[] };

type SeenCadence = Extract<ContractCadence, "monthly" | "quarterly" | "yearly">;

export type ContractRhythmFlag =
  /** `debits`: the days that show it, newest first. */
  | { kind: "cadence"; cadence: SeenCadence; debits: string[] }
  | { kind: "missing"; lastIso: string; dueIso: string };

/** Weekends and holidays move a debit by days, so each rhythm has a range. */
const GAP_DAYS: Record<SeenCadence, readonly [number, number]> = {
  monthly: [26, 36],
  quarterly: [82, 100],
  yearly: [350, 380],
};
/** The newest debits decide, so an earlier rhythm does not. */
const NEWEST_DEBITS = 6;

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;

function seenCadence(
  debits: readonly string[],
): { cadence: SeenCadence; debits: string[] } | null {
  const newest = debits.slice(0, NEWEST_DEBITS);
  const gaps = newest
    .slice(1)
    .map((day, index) => dayNumber(newest[index] ?? day) - dayNumber(day));
  for (const cadence of ["monthly", "quarterly", "yearly"] as const) {
    const [min, max] = GAP_DAYS[cadence];
    const fits = gaps.filter((gap) => gap >= min && gap <= max).length;
    // Two years for a second yearly gap is too long to wait.
    const enough = cadence === "yearly" ? 1 : 2;
    if (fits >= enough && fits * 3 >= gaps.length * 2) {
      return { cadence, debits: newest };
    }
  }
  return null;
}

/** Null: the rhythm fits, or the bookings cannot tell. */
export function contractRhythmFlag(
  row: ContractRhythmRow,
  todayIso: string,
): ContractRhythmFlag | null {
  if (row.status !== "active" || row.cadence === "irregular") return null;
  const days = (bookings: ContractRhythmRow["evidenceBookings"]) =>
    [...new Set(bookings.map((booking) => booking.date.slice(0, 10)))]
      .sort()
      .reverse();
  const amount = row.lastAmount;
  const utility = isUtilityContractCategory(row.category, row.kind);
  // Other charges of the same payee say nothing about this price's rhythm.
  const seen =
    amount == null
      ? null
      : seenCadence(
          days(
            row.evidenceBookings.filter((booking) =>
              amountsWithinBand(booking.amount, amount, utility),
            ),
          ),
        );
  if (seen && seen.cadence !== row.cadence) return { kind: "cadence", ...seen };

  const linkedIso = days(row.evidenceBookings)[0];
  if (!linkedIso || !row.accountBookedUntil) return null;
  const laterIso = row.laterPayeeDebitIso ?? linkedIso;
  const lastIso = laterIso > linkedIso ? laterIso : linkedIso;
  const dueIso = contractNextDebitIso(
    {
      cadence: row.cadence,
      nextRenewal: null,
      evidenceBookings: [{ date: lastIso, amount: 0 }],
    },
    addCalendarDays(lastIso, 1) ?? lastIso,
  );
  const lateIso = dueIso
    ? addCalendarDays(dueIso, row.cadence === "yearly" ? 30 : 10)
    : null;
  if (!dueIso || !lateIso) return null;
  // An account without newer bookings cannot show that a debit is missing.
  const known =
    row.accountBookedUntil < todayIso ? row.accountBookedUntil : todayIso;
  return known >= lateIso ? { kind: "missing", lastIso, dueIso } : null;
}
