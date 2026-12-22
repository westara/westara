"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import {
  type BudgetPeriod,
  type BudgetPeriodPath,
  budgetPeriodHref,
  clampBudgetPeriodToData,
  parseBudgetPeriodFromParams,
} from "@/lib/captain/budget/budget-period-shared";

type UseBudgetPeriodUrlOptions = {
  basePath: BudgetPeriodPath;
  fallback: BudgetPeriod;
  rows: Array<{ year: number; month: number }>;
};

export function useBudgetPeriodUrl({
  basePath,
  fallback,
  rows,
}: UseBudgetPeriodUrlOptions) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const period = useMemo(() => {
    const parsed = parseBudgetPeriodFromParams(
      {
        year: searchParams.get("year"),
        month: searchParams.get("month"),
      },
      fallback,
    );
    return clampBudgetPeriodToData(parsed, rows);
  }, [searchParams, fallback, rows]);

  const replacePeriod = useCallback(
    (next: BudgetPeriod) => {
      const href = budgetPeriodHref(basePath, next.year, next.month);
      router.replace(href, { scroll: false });
    },
    [router, basePath],
  );

  const setYear = useCallback(
    (year: number) => {
      replacePeriod({ year, month: period.month });
    },
    [replacePeriod, period.month],
  );

  const setMonth = useCallback(
    (month: number) => {
      replacePeriod({ year: period.year, month });
    },
    [replacePeriod, period.year],
  );

  const setPeriod = useCallback(
    (year: number, month: number) => {
      replacePeriod({ year, month });
    },
    [replacePeriod],
  );

  return {
    year: period.year,
    month: period.month,
    setYear,
    setMonth,
    setPeriod,
    spendHref: budgetPeriodHref("/budget/spend", period.year, period.month),
  };
}
