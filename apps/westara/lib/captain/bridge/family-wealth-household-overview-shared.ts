/** Client-safe household-only Bridge overview — calm command center without fleet. */

import type {
  BridgeMonthlyRecapHighlight,
  BridgeMonthlyRecapSnapshot,
} from "@/lib/captain/bridge/bridge-monthly-recap-shared";
import { buildFamilyWealthEncouragementLine } from "@/lib/captain/bridge/family-wealth-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";

export type FamilyWealthHouseholdOverviewSnapshot = {
  year: number;
  month: number;
  monthLabel: string;
  encouragementLine: string;
  monthOverMonthChip: string | null;
  highlights: BridgeMonthlyRecapHighlight[];
  cashOnHand: number | null;
  envelopeAvailable: number | null;
  hasCashLinked: boolean;
};

export function shouldShowFamilyWealthHouseholdOverview(input: {
  hasHousehold: boolean;
  hasPortfolio: boolean;
}): boolean {
  return input.hasHousehold && !input.hasPortfolio;
}

export function buildFamilyWealthHouseholdOverviewSnapshot(input: {
  recap: BridgeMonthlyRecapSnapshot;
  cashOnHand: number | null;
  envelopeAvailable: number | null;
  hasCashLinked: boolean;
  copy?: FamilyWealthCopy;
  focus?: CaptainFocus;
}): FamilyWealthHouseholdOverviewSnapshot {
  const copy = input.copy ?? EN_FAMILY_WEALTH_COPY_EXPORT;
  const focus = input.focus ?? DEFAULT_CAPTAIN_FOCUS;
  const envelopeOverspendCount = 0;
  const encouragementLine =
    input.recap.encouragementLine ||
    buildFamilyWealthEncouragementLine(
      {
        hasPortfolio: false,
        hasHousehold: true,
        dayChangePct: 0,
        envelopeAvailable: input.envelopeAvailable,
        envelopeOverspendCount,
        trendDirection: "flat",
      },
      copy,
      focus,
    );

  return {
    year: input.recap.year,
    month: input.recap.month,
    monthLabel: input.recap.monthLabel,
    encouragementLine,
    monthOverMonthChip: input.recap.monthOverMonthChip,
    highlights: input.recap.highlights,
    cashOnHand: input.cashOnHand,
    envelopeAvailable: input.envelopeAvailable,
    hasCashLinked: input.hasCashLinked,
  };
}
