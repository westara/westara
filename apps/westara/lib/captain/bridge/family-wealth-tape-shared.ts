import type {
  AumTapePoint,
  BridgeLiveAumTapeSplit,
  BridgeNetWorthTrend,
} from "@/lib/captain/bridge/family-wealth-scope-shared";
import { bridgeLiveBookAum } from "@/lib/captain/bridge/family-wealth-scope-shared";
import type { StatementSleeveHistoryInput } from "@/lib/captain/statements/statement-shared";

function copyAumTapePoint(point: AumTapePoint): AumTapePoint {
  return {
    date: point.date,
    totalAum: point.totalAum,
    cashAum: point.cashAum ?? null,
    investedAum: point.investedAum ?? null,
    ...(point.statementAum !== undefined
      ? { statementAum: point.statementAum }
      : {}),
    ...(point.totalCost != null ? { totalCost: point.totalCost } : {}),
    ...(point.cashHistory ? { cashHistory: true } : {}),
  };
}

function roundMoney2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Latest mark value on or before `date` (carry-forward step); 0 before the first mark. */
function statementMarkAtDate(
  sortedAsc: readonly { asOf: string; valueBase: number }[],
  date: string,
): number {
  let latest = 0;
  for (const mark of sortedAsc) {
    if (mark.asOf > date) break;
    latest = mark.valueBase;
  }
  return latest;
}

/**
 * Reconcile stored AUM snapshots against carry-forward Fonds (`statement_marks`).
 * - Snapshots with `breakdown.statementAum` replace their baked-in Fonds total
 *   with the exact marks effective on that date (self-healing on add/edit/delete).
 * - Legacy snapshots without `statementAum` only add sleeves created *after* that
 *   snapshot date (`point.date < sleeve.createdAtDate`), so backfilled reports
 *   shape the curve with zero risk of double-counting older snapshots.
 */
export function reconcileStatementMarksOnTape(
  points: readonly AumTapePoint[],
  sleeves: readonly StatementSleeveHistoryInput[],
): AumTapePoint[] {
  const hasRecordedStatementAum = points.some(
    (point) =>
      point.statementAum != null &&
      Number.isFinite(point.statementAum) &&
      point.statementAum > 0,
  );
  if (sleeves.length === 0 && !hasRecordedStatementAum) {
    return points.map(copyAumTapePoint);
  }

  const normalizedSleeves = sleeves
    .map((sleeve) => ({
      createdAtDate: sleeve.createdAtDate,
      marks: sleeve.marks
        .filter(
          (mark) => Number.isFinite(mark.valueBase) && mark.valueBase >= 0,
        )
        .slice()
        .sort((a, b) => a.asOf.localeCompare(b.asOf)),
    }))
    .filter((sleeve) => sleeve.marks.length > 0);

  return points.map((point) => {
    const copy = copyAumTapePoint(point);
    if (!point.date || point.cashHistory) return copy;

    if (point.statementAum != null && Number.isFinite(point.statementAum)) {
      let desired = 0;
      for (const sleeve of normalizedSleeves) {
        desired += statementMarkAtDate(sleeve.marks, point.date);
      }
      const nextTotal = Math.max(
        0,
        roundMoney2(point.totalAum - point.statementAum + desired),
      );
      return {
        ...copy,
        totalAum: nextTotal,
        statementAum: roundMoney2(desired),
      };
    }

    let added = 0;
    for (const sleeve of normalizedSleeves) {
      if (point.date < sleeve.createdAtDate) {
        added += statementMarkAtDate(sleeve.marks, point.date);
      }
    }
    if (added === 0) return copy;
    return {
      ...copy,
      totalAum: roundMoney2(point.totalAum + added),
    };
  });
}

/**
 * Pin today's tape point to the live book (append when today's snapshot
 * is missing). Historical rows stay as stored: they already carry statement
 * marks and Bitcoin XBT, so nothing is lifted twice. Does not add illiquid.
 */
export function overlayLiveBridgeAumTape(
  series: readonly AumTapePoint[],
  live: BridgeLiveAumTapeSplit | undefined,
  todayYmd: string,
): AumTapePoint[] {
  const tape: AumTapePoint[] = [];
  for (const point of series) {
    if (!(point.totalAum > 0)) continue;
    tape.push(copyAumTapePoint(point));
  }
  if (!live) return tape;
  if (!Number.isFinite(live.cashAum) || !Number.isFinite(live.investedAum)) {
    return tape;
  }
  const liveTotal = bridgeLiveBookAum(live);
  const livePoint: AumTapePoint = {
    date: todayYmd,
    totalAum: liveTotal,
    cashAum: live.cashAum,
    investedAum: live.investedAum,
    // Strategien sit beside invested, as on a stored night (2026-12-21).
    ...(typeof live.statementAum === "number" &&
    Number.isFinite(live.statementAum) &&
    live.statementAum !== 0
      ? { statementAum: live.statementAum }
      : {}),
  };
  const last = tape[tape.length - 1];
  if (last?.date === todayYmd) {
    tape[tape.length - 1] = livePoint;
    return tape;
  }
  if (!last || (last.date ?? "") < todayYmd) tape.push(livePoint);
  return tape;
}

/** Constant offset on an already built trend. Zero leaves the object as-is. */
export function offsetBridgeNetWorthTrend<
  T extends { trendValues: readonly number[]; trendLevels?: readonly number[] },
>(trend: T, offset: number): T {
  if (!Number.isFinite(offset) || offset === 0) return trend;
  const levels = trend.trendLevels ?? trend.trendValues;
  return {
    ...trend,
    trendLevels: shiftBridgeNetWorthLevels(levels, offset),
  };
}

/** Lift raw market levels by a constant offset (illiquid nets, or loan Restschuld). */
export function shiftBridgeNetWorthLevels(
  levels: readonly number[],
  illiquidNet: number,
): number[] {
  if (!Number.isFinite(illiquidNet) || illiquidNet === 0) {
    return levels.slice();
  }
  return levels.map((value) => value + illiquidNet);
}

export function bridgeNetWorthPlotValues(
  trend: Pick<BridgeNetWorthTrend, "trendValues" | "trendLevels">,
): number[] {
  return trend.trendLevels ?? trend.trendValues;
}

/**
 * Day-to-day AUM moves larger than this are treated as composition (cash AIS,
 * missing marks, new lots) — not market return. A diversified book rarely
 * clears 8% in a day; BTC at ~25% weight would need a ~32% coin move.
 * Used when a day has no cash/invested snapshot split.
 */
export const BRIDGE_NET_WORTH_FLOW_JUMP_PCT = 8;

/**
 * A night is unmarked when market value is this far below cost and a priced
 * night sits within {@link BRIDGE_AUM_HOLE_DAYS}. A real drawdown that stays
 * below cost is kept.
 */
export const BRIDGE_AUM_UNMARKED_COST_RATIO = 0.8;
/** Neighbor that proves the book was priced, so the hole is not a crash. */
export const BRIDGE_AUM_PRICED_COST_RATIO = 0.9;
/** How close cost and value must be to count as the book coming back. */
export const BRIDGE_AUM_RETURN_PCT = 4;
/**
 * A same-direction move below the hole threshold can be the first day of
 * a dropout. A quiet market day is not one of those.
 */
export const BRIDGE_AUM_LEAD_IN_PCT = 2;
/** Lockstep move large enough to be a missing book, not a purchase. */
export const BRIDGE_AUM_DROPOUT_MOVE_PCT = BRIDGE_NET_WORTH_FLOW_JUMP_PCT;
/** How long a hole may last before it is treated as the new book. */
export const BRIDGE_AUM_HOLE_DAYS = 21;

/**
 * With cash vs invested on both days, a smaller move can still be composition
 * (Giro/AIS clone, imported lots) if one sleeve dominates.
 */
export const BRIDGE_NET_WORTH_SLEEVE_JUMP_PCT = 2;
export const BRIDGE_NET_WORTH_SLEEVE_DOMINANCE = 0.7;

function tapeHasSplit(point: AumTapePoint): boolean {
  return (
    point.cashAum != null &&
    Number.isFinite(point.cashAum) &&
    point.investedAum != null &&
    Number.isFinite(point.investedAum)
  );
}

/** True when the day should not count as market/wealth return. */
export function isBridgeNetWorthCompositionJump(
  prev: AumTapePoint,
  curr: AumTapePoint,
  maxAbsDayPct: number = BRIDGE_NET_WORTH_FLOW_JUMP_PCT,
): boolean {
  const prevTotal = prev.totalAum;
  const currTotal = curr.totalAum;
  if (
    !Number.isFinite(prevTotal) ||
    !Number.isFinite(currTotal) ||
    prevTotal <= 0 ||
    currTotal <= 0
  ) {
    return true;
  }
  const dayPct = ((currTotal - prevTotal) / prevTotal) * 100;
  if (Math.abs(dayPct) > maxAbsDayPct) return true;

  if (!tapeHasSplit(prev) || !tapeHasSplit(curr)) return false;

  const cashDelta = (curr.cashAum ?? 0) - (prev.cashAum ?? 0);
  const totalDelta = currTotal - prevTotal;
  const absTotal = Math.abs(totalDelta);
  const floor = Math.max(25, prevTotal * 0.002);
  if (absTotal < floor) return false;
  if (Math.abs(dayPct) <= BRIDGE_NET_WORTH_SLEEVE_JUMP_PCT) return false;

  const cashShare = Math.abs(cashDelta) / absTotal;
  // Cash does not mark-to-market. An invested-only day is a normal market
  // move; the 8% cap still catches huge imported lots.
  return cashShare >= BRIDGE_NET_WORTH_SLEEVE_DOMINANCE;
}

/**
 * Rebuild an AUM tape so composition (cash AIS, new lots) does not count as
 * performance. Quiet days keep their return; a +33% cash day stays flat.
 */
export function adjustAumTapeForCompositionJumps(
  points: readonly AumTapePoint[],
  maxAbsDayPct: number = BRIDGE_NET_WORTH_FLOW_JUMP_PCT,
): number[] {
  if (points.length === 0) return [];
  const first = points[0]?.totalAum;
  if (!Number.isFinite(first) || first <= 0) return [];

  const out: number[] = [first];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const prevOut = out[i - 1] ?? first;
    if (!prev || !curr) {
      out.push(prevOut);
      continue;
    }
    const prevRaw = prev.totalAum;
    const currRaw = curr.totalAum;
    if (
      !Number.isFinite(prevRaw) ||
      !Number.isFinite(currRaw) ||
      prevRaw <= 0 ||
      currRaw <= 0
    ) {
      out.push(prevOut);
      continue;
    }
    if (isBridgeNetWorthCompositionJump(prev, curr, maxAbsDayPct)) {
      out.push(prevOut);
      continue;
    }
    out.push(prevOut * (currRaw / prevRaw));
  }
  return out;
}

/**
 * Rebuild an AUM tape so implausible jumps do not count as performance.
 * Quiet days keep their return; a +33% cash/AIS day stays flat.
 */
export function adjustAumSeriesForCompositionJumps(
  values: readonly number[],
  maxAbsDayPct: number = BRIDGE_NET_WORTH_FLOW_JUMP_PCT,
): number[] {
  return adjustAumTapeForCompositionJumps(
    values.map((totalAum) => ({ totalAum })),
    maxAbsDayPct,
  );
}

function aumCostRatio(point: AumTapePoint): number | null {
  const cost = point.totalCost;
  if (typeof cost !== "number" || !Number.isFinite(cost) || cost <= 0) {
    return null;
  }
  if (!Number.isFinite(point.totalAum) || point.totalAum <= 0) return null;
  return point.totalAum / cost;
}

function isoDayDistance(earlier: string, later: string): number | null {
  const a = Date.parse(`${earlier}T12:00:00Z`);
  const b = Date.parse(`${later}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

function marksWithinHole(
  a: AumTapePoint,
  b: AumTapePoint,
  indexGap: number,
): boolean {
  if (a.date && b.date) {
    const days = isoDayDistance(a.date, b.date);
    return days != null && Math.abs(days) <= BRIDGE_AUM_HOLE_DAYS;
  }
  return indexGap <= BRIDGE_AUM_HOLE_DAYS;
}

function isUnmarkedAumMark(point: AumTapePoint): boolean {
  const ratio = aumCostRatio(point);
  return ratio != null && ratio < BRIDGE_AUM_UNMARKED_COST_RATIO;
}

function isPricedAumMark(point: AumTapePoint): boolean {
  const ratio = aumCostRatio(point);
  return ratio != null && ratio >= BRIDGE_AUM_PRICED_COST_RATIO;
}

/** Cost and market value left together — holdings missing from the mark. */
function costAumMovePct(
  prev: AumTapePoint,
  curr: AumTapePoint,
): { aumPct: number; costPct: number } | null {
  const prevCost = prev.totalCost;
  const currCost = curr.totalCost;
  if (
    typeof prevCost !== "number" ||
    typeof currCost !== "number" ||
    !(prevCost > 0) ||
    !(prev.totalAum > 0)
  ) {
    return null;
  }
  return {
    aumPct: ((curr.totalAum - prev.totalAum) / prev.totalAum) * 100,
    costPct: ((currCost - prevCost) / prevCost) * 100,
  };
}

function sameDirectionMove(aumPct: number, costPct: number): boolean {
  if (aumPct === 0 || costPct === 0) return false;
  return Math.sign(aumPct) === Math.sign(costPct);
}

function isHoldingsDropoutMove(
  prev: AumTapePoint,
  curr: AumTapePoint,
): boolean {
  const move = costAumMovePct(prev, curr);
  if (!move || !sameDirectionMove(move.aumPct, move.costPct)) return false;
  return (
    Math.abs(move.aumPct) > BRIDGE_AUM_DROPOUT_MOVE_PCT &&
    Math.abs(move.costPct) > BRIDGE_AUM_DROPOUT_MOVE_PCT
  );
}

/** Opening day of a dropout, before the move itself clears 8%. */
function isDropoutLeadIn(prev: AumTapePoint, curr: AumTapePoint): boolean {
  const move = costAumMovePct(prev, curr);
  if (!move || !sameDirectionMove(move.aumPct, move.costPct)) return false;
  if (isHoldingsDropoutMove(prev, curr)) return false;
  return (
    Math.abs(move.aumPct) > BRIDGE_AUM_LEAD_IN_PCT &&
    Math.abs(move.costPct) > BRIDGE_AUM_LEAD_IN_PCT
  );
}

function holdingsReturned(
  baseline: AumTapePoint,
  point: AumTapePoint,
): boolean {
  const baseCost = baseline.totalCost;
  const cost = point.totalCost;
  if (
    typeof baseCost !== "number" ||
    typeof cost !== "number" ||
    !(baseCost > 0) ||
    !(baseline.totalAum > 0)
  ) {
    return false;
  }
  const aumPct =
    (Math.abs(point.totalAum - baseline.totalAum) / baseline.totalAum) * 100;
  const costPct = (Math.abs(cost - baseCost) / baseCost) * 100;
  return aumPct <= BRIDGE_AUM_RETURN_PCT && costPct <= BRIDGE_AUM_RETURN_PCT;
}

function holdTrustedMark(
  baseline: AumTapePoint,
  point: AumTapePoint,
): AumTapePoint {
  return { ...baseline, date: point.date };
}

/**
 * Drop a cash walk. Reject nights where the book was unpriced or the
 * holdings were absent, once a later night shows the book came back.
 * A drawdown that does not come back stays. Prefix holes are omitted
 * rather than painted backward from the first good mark.
 */
export function repairBridgeAumTape(
  points: readonly AumTapePoint[],
): AumTapePoint[] {
  const history = points.filter((point) => point.cashHistory);
  const marks = points
    .filter((point) => !point.cashHistory)
    .slice()
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  if (marks.length === 0) return history.slice();

  const unmarked = new Set<number>();
  for (let i = 0; i < marks.length; i += 1) {
    const point = marks[i];
    if (!point || !isUnmarkedAumMark(point)) continue;
    for (let j = i + 1; j < marks.length; j += 1) {
      const other = marks[j];
      if (!other || !isPricedAumMark(other)) continue;
      if (!marksWithinHole(point, other, j - i)) break;
      unmarked.add(i);
      break;
    }
  }

  const dropout = new Set<number>();
  let baseline = -1;
  let i = 0;
  while (i < marks.length) {
    if (unmarked.has(i)) {
      i += 1;
      continue;
    }
    if (baseline < 0) {
      baseline = i;
      i += 1;
      continue;
    }
    const base = marks[baseline];
    if (!base) {
      baseline = i;
      i += 1;
      continue;
    }
    let deepAt = -1;
    let returnAt = -1;
    for (let j = i; j < marks.length; j += 1) {
      const later = marks[j];
      if (!later || !marksWithinHole(base, later, j - baseline)) break;
      if (unmarked.has(j)) continue;
      if (isHoldingsDropoutMove(base, later)) deepAt = j;
      else if (deepAt >= 0 && holdingsReturned(base, later)) {
        returnAt = j;
        break;
      } else if (deepAt < 0 && !isDropoutLeadIn(base, later)) break;
    }
    if (returnAt < 0) {
      baseline = i;
      i += 1;
      continue;
    }
    for (let k = baseline + 1; k < returnAt; k += 1) dropout.add(k);
    baseline = returnAt;
    i = returnAt + 1;
  }

  const repaired: AumTapePoint[] = [];
  let trusted: AumTapePoint | null = null;
  for (let index = 0; index < marks.length; index += 1) {
    const point = marks[index];
    if (!point) continue;
    if (!unmarked.has(index) && !dropout.has(index)) {
      trusted = point;
      repaired.push(point);
      continue;
    }
    if (!trusted) continue;
    repaired.push(holdTrustedMark(trusted, point));
  }

  return [...history, ...repaired].sort((a, b) =>
    (a.date ?? "").localeCompare(b.date ?? ""),
  );
}
