import type {
  AumTapePoint,
  FamilyWealthTrendDirection,
} from "@/lib/captain/bridge/family-wealth-scope-shared";
import {
  adjustAumTapeForCompositionJumps,
  repairBridgeAumTape,
} from "@/lib/captain/bridge/family-wealth-tape-shared";
import type { BudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import {
  buildSparklinePolyline,
  sparklineTrend,
} from "@/lib/captain/fleet/sparkline-shared";

export type FamilyWealthOverview = {
  year: number;
  month: number;
  monthLabel: string;
  hasPortfolio: boolean;
  hasHousehold: boolean;
  baseCurrency: string;
  totalAum: number;
  dayChange: number | null;
  dayChangePct: number | null;
  cashOnHand: number | null;
  envelope: BudgetEnvelopeSnapshot | null;
  trendValues: number[];
  trendPct: number | null;
  trendDirection: FamilyWealthTrendDirection;
  encouragementLine: string;
};

export type FamilyWealthEncouragementInput = {
  hasPortfolio: boolean;
  hasHousehold: boolean;
  dayChangePct: number | null;
  envelopeAvailable: number | null;
  envelopeOverspendCount: number;
  trendDirection: FamilyWealthTrendDirection;
};

/** Whether the overview has enough data to show meaningful KPIs. */
export function familyWealthHasSignal(
  overview: Pick<FamilyWealthOverview, "hasPortfolio" | "hasHousehold">,
): boolean {
  return overview.hasPortfolio || overview.hasHousehold;
}

export function computeFamilyWealthTrendPct(values: number[]): number | null {
  const valid = values.filter((value) => Number.isFinite(value));
  if (valid.length < 2) return null;
  const first = valid[0];
  const last = valid[valid.length - 1];
  if (first == null || last == null || first === 0) return null;
  return ((last - first) / first) * 100;
}

export function familyWealthTrendFromTape(points: readonly AumTapePoint[]): {
  trendPct: number | null;
  trendDirection: FamilyWealthTrendDirection;
  sparklinePoints: string | null;
  /** Flow-adjusted market AUM — same series the % and spark use. */
  values: number[];
  /** Marked AUM after untrusted nights are removed — plot + hover. */
  levels: number[];
  /** YYYY-MM-DD aligned with `values` (empty string when the tape had no date). */
  dates: string[];
} {
  const trusted = repairBridgeAumTape(points);
  const adjusted = adjustAumTapeForCompositionJumps(trusted);
  const trendPct = computeFamilyWealthTrendPct(adjusted);
  const trendDirection = sparklineTrend(adjusted);
  const sparklinePoints = buildSparklinePolyline(adjusted, 120, 32);
  const dates = trusted.map((point) => point.date ?? "");
  const levels = trusted.map((point) => point.totalAum);
  return {
    trendPct,
    trendDirection,
    sparklinePoints,
    values: adjusted,
    levels,
    dates,
  };
}

export function familyWealthTrendFromValues(
  values: number[],
): ReturnType<typeof familyWealthTrendFromTape> {
  return familyWealthTrendFromTape(values.map((totalAum) => ({ totalAum })));
}

/** Arithmetic mean of finite visible points — dashed reference, not a zero line. */
export function meanBridgeNetWorthValues(
  values: readonly number[],
): number | null {
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    sum += value;
    count += 1;
  }
  if (count < 1) return null;
  return sum / count;
}

export function bridgeNetWorthPointDelta(
  values: readonly number[],
  index: number,
): number | null {
  if (index < 1) return null;
  const prev = values[index - 1];
  const curr = values[index];
  if (
    prev == null ||
    curr == null ||
    !Number.isFinite(prev) ||
    !Number.isFinite(curr)
  ) {
    return null;
  }
  return curr - prev;
}

/**
 * Context-aware encouragement — local fallback before Grok insights.
 * Household focus never mentions investments, markets, or portfolio.
 */
export function buildFamilyWealthEncouragementLine(
  input: FamilyWealthEncouragementInput,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): string {
  const householdOnly = focus === "household";

  if (!input.hasPortfolio && !input.hasHousehold) {
    return householdOnly ? copy.encourageEmptyHousehold : copy.encourageEmpty;
  }

  if (!input.hasPortfolio && input.hasHousehold) {
    return householdOnly
      ? copy.monthlyRecapEncourageHousehold
      : copy.encourageHouseholdReadyForInvest;
  }

  if (householdOnly) {
    if (input.envelopeOverspendCount > 0) return copy.encourageOverspend;
    if (input.envelopeAvailable != null && input.envelopeAvailable < 0) {
      return copy.monthlyRecapEncourageBehind;
    }
    if (input.envelopeAvailable != null && input.envelopeAvailable > 0) {
      return copy.encourageEnvelopeReady;
    }
    return copy.encourageDefaultHousehold;
  }

  if (input.envelopeOverspendCount > 0) {
    return copy.encourageOverspend;
  }
  if (input.envelopeAvailable != null && input.envelopeAvailable < 0) {
    return copy.monthlyRecapEncourageBehind;
  }
  if (
    input.dayChangePct != null &&
    input.dayChangePct > 0.3 &&
    input.trendDirection === "up"
  ) {
    return copy.encourageOnTrack;
  }
  if (input.dayChangePct != null && input.dayChangePct < -0.5) {
    return copy.encourageDip;
  }
  if (input.envelopeAvailable != null && input.envelopeAvailable > 0) {
    return copy.encourageEnvelopeReady;
  }
  return copy.encourageDefault;
}
