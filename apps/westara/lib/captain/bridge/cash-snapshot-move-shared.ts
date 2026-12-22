/**
 * Quiet Übersicht note when an eToro Giro snapshot changes the booked quantity.
 * Tag stays quote day P&L. Cash is not folded into that figure.
 * The note is only for the Berlin calendar day of the snapshot write.
 */

import { BRIDGE_DAY_DRIVERS_MIN_ABS } from "@/lib/captain/bridge/bridge-shared";
import { parseEtoroCashSnapshotNote } from "@/lib/captain/etoro-connect/etoro-cash-snapshot-note-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import { calendarDayYmdInTimeZone } from "@/lib/captain/profile/timezone-shared";

/** Market-day clock for this note. Not the profile timezone and not UTC. */
export const CASH_SNAPSHOT_MOVE_TIME_ZONE = "Europe/Berlin";

const QTY_EPSILON = 1e-6;

export type CashSnapshotMoveRow = {
  accountName: string;
  symbol: string;
  quantity: number;
  fxRate: number;
  notes: string | null;
  updatedAt: Date | string;
};

export type CashSnapshotMove = {
  accountName: string;
  /** Signed profile-base change of the booked Giro. */
  deltaEur: number;
  /**
   * Profile-base reserved cash that explains a rise.
   * Null when the clause stays off.
   */
  reservedEur: number | null;
};

function asDate(value: Date | string): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function reservedEurForRise(input: {
  nativeDelta: number;
  reserved: number;
  wasReserved: number | null;
  fxRate: number;
}): number | null {
  if (!(input.nativeDelta > 0)) return null;
  const half = input.nativeDelta / 2;
  const explains =
    input.wasReserved != null
      ? input.reserved - input.wasReserved
      : input.reserved;
  if (!(explains > 0) || explains + QTY_EPSILON < half) return null;
  return explains * input.fxRate;
}

/** One Giro. Null when the move is FX-only, small, old, or not auditable. */
export function cashSnapshotMoveFromRow(
  row: CashSnapshotMoveRow,
  now: Date = new Date(),
): CashSnapshotMove | null {
  const symbol = row.symbol.trim();
  if (!isLogbookCashSymbol(symbol)) return null;
  const accountName = row.accountName.trim();
  if (!accountName) return null;
  const parsed = parseEtoroCashSnapshotNote(row.notes);
  if (!parsed || parsed.was == null) return null;
  const updatedAt = asDate(row.updatedAt);
  if (!updatedAt) return null;
  const today = calendarDayYmdInTimeZone(CASH_SNAPSHOT_MOVE_TIME_ZONE, now);
  const written = calendarDayYmdInTimeZone(
    CASH_SNAPSHOT_MOVE_TIME_ZONE,
    updatedAt,
  );
  if (written !== today) return null;
  if (
    !Number.isFinite(row.quantity) ||
    !Number.isFinite(row.fxRate) ||
    row.fxRate <= 0
  ) {
    return null;
  }
  const nativeDelta = row.quantity - parsed.was;
  if (Math.abs(nativeDelta) < QTY_EPSILON) return null;
  const deltaEur = nativeDelta * row.fxRate;
  if (Math.abs(deltaEur) < BRIDGE_DAY_DRIVERS_MIN_ABS) return null;
  return {
    accountName,
    deltaEur,
    reservedEur: reservedEurForRise({
      nativeDelta,
      reserved: parsed.reserved,
      wasReserved: parsed.wasReserved,
      fxRate: row.fxRate,
    }),
  };
}

/** Largest |€| move. Ties keep the first row. */
export function pickCashSnapshotMove(
  rows: readonly CashSnapshotMoveRow[],
  now: Date = new Date(),
): CashSnapshotMove | null {
  let best: CashSnapshotMove | null = null;
  for (const row of rows) {
    const move = cashSnapshotMoveFromRow(row, now);
    if (!move) continue;
    if (!best || Math.abs(move.deltaEur) > Math.abs(best.deltaEur)) {
      best = move;
    }
  }
  return best;
}
