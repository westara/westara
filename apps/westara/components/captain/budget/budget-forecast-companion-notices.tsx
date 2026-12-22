"use client";

import { useMemo } from "react";
import { BudgetCompanionNotices } from "@/components/captain/notices/notice-surfaces";
import { cfoPackReferenceAsOf } from "@/lib/captain/ai/cfo-pack-shared";
import { overviewScopeKey } from "@/lib/captain/ai/overview-insights-shared";
import { buildBudgetCompanionNudgeDrafts } from "@/lib/captain/budget/budget-companion-nudges-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import {
  type HouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

type BudgetForecastCompanionNoticesProps = {
  rows: BudgetEntryRow[];
  year: number;
  personFilter: HouseholdPersonFilter;
  highlightMonth?: number;
  anchorMonth: number | undefined;
  defaultMonth: number;
};

export function BudgetForecastCompanionNotices({
  rows,
  year,
  personFilter,
  highlightMonth,
  anchorMonth,
  defaultMonth,
}: BudgetForecastCompanionNoticesProps) {
  const viewedMonth = highlightMonth ?? anchorMonth ?? defaultMonth;
  const budgetAsOf = cfoPackReferenceAsOf(year, viewedMonth);
  const drafts = useMemo(
    () =>
      buildBudgetCompanionNudgeDrafts({
        surface: "budget",
        scopeKey: overviewScopeKey(personFilter),
        asOf: budgetAsOf,
        today: new Date(),
        viewYear: year,
        viewMonth: viewedMonth,
        personQuery:
          personFilter.kind === "all"
            ? null
            : serializeHouseholdPersonFilter(personFilter),
        budgetRows: rows,
      }),
    [budgetAsOf, personFilter, rows, viewedMonth, year],
  );

  if (drafts.length === 0) return null;

  return <BudgetCompanionNotices surface="budget" drafts={drafts} />;
}
