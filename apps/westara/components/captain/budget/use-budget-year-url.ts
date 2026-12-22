"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import {
  type BudgetForecastView,
  resolveBudgetForecastView,
} from "@/lib/captain/budget/budget-forecast-view-shared";
import { budgetPeriodHref } from "@/lib/captain/budget/budget-period-shared";

type UseBudgetYearUrlOptions = {
  fallbackYear: number;
  years: number[];
  isMobile?: boolean;
};

export function useBudgetYearUrl({
  fallbackYear,
  years,
  isMobile = false,
}: UseBudgetYearUrlOptions) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const year = useMemo(() => {
    const raw = searchParams.get("year");
    const parsed = raw ? Number(raw) : fallbackYear;
    if (!Number.isInteger(parsed) || parsed < 1990 || parsed > 2100) {
      return fallbackYear;
    }
    if (years.length > 0 && !years.includes(parsed)) {
      return years[0] ?? fallbackYear;
    }
    return parsed;
  }, [searchParams, fallbackYear, years]);

  const editEntryId = searchParams.get("edit");

  const view = useMemo(
    () => resolveBudgetForecastView(searchParams.get("view"), isMobile),
    [searchParams, isMobile],
  );

  const replaceParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const query = params.toString();
      router.replace(query ? `/budget?${query}` : "/budget", { scroll: false });
    },
    [router, searchParams],
  );

  const setYear = useCallback(
    (nextYear: number) => {
      replaceParams((params) => {
        params.set("year", String(nextYear));
        params.delete("edit");
      });
    },
    [replaceParams],
  );

  const setEditEntryId = useCallback(
    (entryId: string | null) => {
      replaceParams((params) => {
        if (entryId) {
          params.set("edit", entryId);
        } else {
          params.delete("edit");
        }
      });
    },
    [replaceParams],
  );

  const setView = useCallback(
    (nextView: BudgetForecastView) => {
      replaceParams((params) => {
        // Default is focus (near-term) — omit from URL when focused.
        if (nextView === "focus") {
          params.delete("view");
          return;
        }
        params.set("view", "year");
      });
    },
    [replaceParams],
  );

  const spendHref = (month = 1) =>
    budgetPeriodHref("/budget/spend", year, month);

  return {
    year,
    setYear,
    view,
    setView,
    spendHref,
    editEntryId,
    setEditEntryId,
  };
}
