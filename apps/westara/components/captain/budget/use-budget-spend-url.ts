"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo } from "react";

import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { parseBudgetSpendAccountId } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  type BudgetFlow,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  actualsFlowBesideTransferCategory,
  nextActualsCategoryFlowFilter,
  nextSpendFilterOnFlowChange,
} from "@/lib/captain/budget/budget-category-summary-shared";
import { BUDGET_INBOX_SEARCH_QUERY } from "@/lib/captain/budget/budget-inbox-search-shared";
import {
  type BudgetSpendMonth,
  budgetSpendHref,
  budgetSpendHrefWithInboxSearch,
  budgetSpendMissingPeriodHref,
  resolveBudgetCategoryFilter,
  resolveBudgetSpendFlowFilter,
  resolveBudgetSpendPeriod,
} from "@/lib/captain/budget/budget-period-shared";
import {
  type BudgetSpendView,
  resolveBudgetSpendView,
  withBudgetSpendView,
} from "@/lib/captain/budget/budget-spend-view-shared";
import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";

type BudgetSpendRow = {
  year: number;
  month: number;
  category: string;
};

type UseBudgetSpendUrlOptions = {
  rows: BudgetSpendRow[];
};

export function useBudgetSpendUrl({ rows }: UseBudgetSpendUrlOptions) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { categories: customCategories } = useBudgetCustomCategories();

  const period = useMemo(
    () =>
      resolveBudgetSpendPeriod(
        {
          year: searchParams.get("year"),
          month: searchParams.get("month"),
        },
        rows,
      ),
    [searchParams, rows],
  );

  const category = useMemo(
    () =>
      resolveBudgetCategoryFilter(
        searchParams.get("category"),
        rows,
        customCategories,
      ),
    [customCategories, searchParams, rows],
  );

  const flow = useMemo(
    () =>
      actualsFlowBesideTransferCategory(
        category,
        resolveBudgetSpendFlowFilter(searchParams.get("flow")),
      ),
    [category, searchParams],
  );

  const view = resolveBudgetSpendView(searchParams);
  const person = searchParams.get(HOUSEHOLD_PERSON_QUERY);
  const accountId = parseBudgetSpendAccountId(searchParams.get("accountId"));

  // Fill a missing year or month from the address bar. The server leaves the
  // bare path searchless so a later month=all replace can commit. Reading
  // useSearchParams here is wrong: they can be empty during that replace, and
  // writing the calendar month aborts it.
  useEffect(() => {
    const href = budgetSpendMissingPeriodHref(window.location.search, period);
    if (!href) return;
    router.replace(href, { scroll: false });
  }, [period, router]);

  const replaceSpend = useCallback(
    (next: {
      year: number;
      month: BudgetSpendMonth;
      category: string | null;
      flow: BudgetFlow | "all";
      accountId?: string | null;
      view?: BudgetSpendView;
    }) => {
      const href = budgetSpendHref(
        next.year,
        next.month,
        next.category,
        next.flow,
        person,
        next.accountId === undefined ? accountId : next.accountId,
      );
      const live = new URLSearchParams(window.location.search);
      // Clearing a category keeps the reader in the bookings they came from.
      const nextView =
        next.view ??
        (next.category ? "bookings" : resolveBudgetSpendView(live));
      router.replace(
        withBudgetSpendView(
          budgetSpendHrefWithInboxSearch(
            href,
            live.get(BUDGET_INBOX_SEARCH_QUERY),
          ),
          nextView,
        ),
        { scroll: false },
      );
    },
    [accountId, person, router],
  );

  /** Switch the list. Only a picked category needs the server for that. */
  const setView = useCallback(
    (nextView: BudgetSpendView) => {
      if (nextView === "categories" && category) {
        replaceSpend({
          year: period.year,
          month: period.month,
          category: null,
          flow: "all",
          view: nextView,
        });
        return;
      }
      const { pathname, search, hash } = window.location;
      // A link to the bookings names them in its hash. Leaving them drops it.
      const anchor = nextView === "bookings" ? hash : "";
      window.history.replaceState(
        null,
        "",
        withBudgetSpendView(`${pathname}${search}${anchor}`, nextView),
      );
    },
    [category, period.month, period.year, replaceSpend],
  );

  const setMonth = useCallback(
    (month: BudgetSpendMonth) => {
      replaceSpend({ year: period.year, month, category, flow });
    },
    [replaceSpend, period.year, category, flow],
  );

  const setPeriod = useCallback(
    (year: number, month: BudgetSpendMonth) => {
      replaceSpend({ year, month, category, flow });
    },
    [replaceSpend, category, flow],
  );

  const setCategoryFilter = useCallback(
    (nextCategory: string | null) => {
      replaceSpend({
        year: period.year,
        month: period.month,
        category: nextCategory,
        flow,
      });
    },
    [replaceSpend, period.year, period.month, flow],
  );

  const setFlowFilter = useCallback(
    (nextFlow: BudgetFlow | "all") => {
      const next = nextSpendFilterOnFlowChange({ category, flow }, nextFlow);
      if (next.flow === flow && next.category === category) return;
      replaceSpend({
        year: period.year,
        month: period.month,
        category: next.category,
        flow: next.flow,
      });
    },
    [replaceSpend, period.year, period.month, category, flow],
  );

  const clearCategoryAndFlow = useCallback(() => {
    replaceSpend({
      year: period.year,
      month: period.month,
      category: null,
      flow: "all",
    });
  }, [period.month, period.year, replaceSpend]);

  const clearAccountFilter = useCallback(() => {
    replaceSpend({
      year: period.year,
      month: period.month,
      category,
      flow,
      accountId: null,
    });
  }, [category, flow, period.month, period.year, replaceSpend]);

  const toggleTransferCategory = useCallback(() => {
    const selected = isBudgetAccountTransferCategory(category ?? "");
    replaceSpend({
      year: period.year,
      month: period.month,
      category: selected ? null : BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      flow: "all",
    });
  }, [category, period.month, period.year, replaceSpend]);

  const toggleCategoryFilter = useCallback(
    (picked: string, pickedFlow: BudgetFlow) => {
      const next = nextActualsCategoryFlowFilter(
        { category, flow },
        { category: picked, flow: pickedFlow },
      );
      replaceSpend({
        year: period.year,
        month: period.month,
        category: next.category,
        flow: next.flow,
      });
    },
    [category, flow, period.month, period.year, replaceSpend],
  );

  return {
    year: period.year,
    month: period.month,
    category,
    flow,
    accountId,
    view,
    setView,
    setMonth,
    setPeriod,
    setCategoryFilter,
    setFlowFilter,
    clearCategoryAndFlow,
    clearAccountFilter,
    toggleCategoryFilter,
    toggleTransferCategory,
  };
}
