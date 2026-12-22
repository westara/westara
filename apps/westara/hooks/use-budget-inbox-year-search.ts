"use client";

import { useEffect, useRef, useState } from "react";

import {
  BUDGET_INBOX_SEARCH_QUERY,
  normalizeBudgetInboxSearchQuery,
} from "@/lib/captain/budget/budget-inbox-search-shared";
import { fetchBudgetTransactionsPage } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { commitShallowSearch } from "@/lib/captain/core/search-draft-shared";

const EMPTY_ROWS: BudgetTransactionRow[] = [];

type YearSearchState = {
  key: string;
  rows: BudgetTransactionRow[];
  hasMore: boolean;
  nextCursor: string | null;
  loading: boolean;
};

export type BudgetInboxYearSearchLoad = {
  rowCount: number;
  hasMore: boolean;
  nextCursor: string | null;
};

type UseBudgetInboxYearSearchArgs = {
  /** Year-All only. Month view keeps the client filter. */
  enabled: boolean;
  year: number;
  accountId?: string | null;
  category?: string | null;
  personKey: string;
  /** Debounced query from `useCaptainSearchQuery`. */
  remoteQuery: string;
  /** Bump after a local edit so the scan sees the new payee. */
  reloadToken?: number;
  onError?: (message: string) => void;
};

function searchKey(input: {
  year: number;
  accountId?: string | null;
  category?: string | null;
  personKey: string;
  query: string;
}): string {
  return [
    input.year,
    input.accountId ?? "",
    input.category ?? "",
    input.personKey,
    input.query,
  ].join("\t");
}

/**
 * Year-All matches live in their own list, keyed by period + query.
 * Clearing the query drops back to the normal page. The draft is mirrored
 * to `?search` without a server navigation.
 */
export function useBudgetInboxYearSearch({
  enabled,
  year,
  accountId,
  category,
  personKey,
  remoteQuery,
  reloadToken = 0,
  onError,
}: UseBudgetInboxYearSearchArgs) {
  const normalized = normalizeBudgetInboxSearchQuery(remoteQuery);
  const active = enabled && normalized.length > 0;
  const key = searchKey({
    year,
    accountId,
    category,
    personKey,
    query: normalized,
  });
  const [state, setState] = useState<YearSearchState | null>(null);
  const onErrorRef = useRef(onError);
  const [tracked, setTracked] = useState({ key, reloadToken });
  if (active && (tracked.key !== key || tracked.reloadToken !== reloadToken)) {
    setTracked({ key, reloadToken });
    setState((prev) =>
      prev?.key === key && tracked.key === key
        ? { ...prev, loading: true }
        : {
            key,
            rows: [],
            hasMore: false,
            nextCursor: null,
            loading: true,
          },
    );
  }

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    const published = normalizeBudgetInboxSearchQuery(remoteQuery);
    commitShallowSearch((params) => {
      if (published) params.set(BUDGET_INBOX_SEARCH_QUERY, published);
      else params.delete(BUDGET_INBOX_SEARCH_QUERY);
    });
  }, [remoteQuery]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const requestKey = key;
    const generation = reloadToken;
    void fetchBudgetTransactionsPage({
      year,
      category: category || undefined,
      accountId,
      search: normalized,
      person: personKey === "me" ? null : personKey,
    })
      .then((page) => {
        if (cancelled || generation !== reloadToken) return;
        setState({
          key: requestKey,
          rows: page.rows,
          hasMore: page.hasMore,
          nextCursor: page.nextCursor,
          loading: false,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState((prev) =>
          prev?.key === requestKey ? { ...prev, loading: false } : prev,
        );
        onErrorRef.current?.(
          error instanceof Error
            ? error.message
            : "Could not load transactions.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [
    accountId,
    active,
    category,
    key,
    normalized,
    personKey,
    reloadToken,
    year,
  ]);

  const keyMatches = state?.key === key;
  const blocking =
    active &&
    (!keyMatches ||
      (Boolean(state?.loading) && (state?.rows.length ?? 0) === 0));

  async function loadMore(): Promise<BudgetInboxYearSearchLoad | null> {
    if (
      !active ||
      !state ||
      state.key !== key ||
      !state.hasMore ||
      !state.nextCursor
    ) {
      return null;
    }
    const page = await fetchBudgetTransactionsPage({
      year,
      category: category || undefined,
      accountId,
      cursor: state.nextCursor,
      search: normalized,
      person: personKey === "me" ? null : personKey,
    });
    const seen = new Set(state.rows.map((row) => row.id));
    const appended = [
      ...state.rows,
      ...page.rows.filter((row) => !seen.has(row.id)),
    ];
    const next = {
      key,
      rows: appended,
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
      loading: false,
    };
    setState(next);
    return {
      rowCount: appended.length,
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
    };
  }

  return {
    active,
    blocking,
    rows: keyMatches ? state.rows : EMPTY_ROWS,
    hasMore: keyMatches ? state.hasMore : false,
    nextCursor: keyMatches ? state.nextCursor : null,
    loadMore,
  };
}
