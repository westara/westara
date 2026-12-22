"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { BankAisDepotTapeNote } from "@/components/captain/bank-ais/bank-ais-depot-tape-note";
import { LogbookInstrumentFeedSheet } from "@/components/captain/logbook-instrument-feed-sheet";
import { LogbookTable } from "@/components/captain/logbook-table";
import { LogbookTransactionFormSheet } from "@/components/captain/logbook-transaction-form-sheet";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import {
  getBankAisActualsSyncBusy,
  getBankAisActualsSyncBusyServer,
  subscribeBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import {
  buildLogbookInitialFilterUrlPatch,
  clearLogbookScopeUrlParams,
  encodeCommaSeparated,
  hasLogbookAccountsInUrl,
  hasLogbookTypesInUrl,
  hasLogbookYearsInUrl,
  parseLogbookAccountIdsFromParams,
  parseLogbookYearsFromParams,
} from "@/lib/captain/core/multi-filter-shared";
import { commitShallowSearch } from "@/lib/captain/core/search-draft-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import type { LogbookCreateDraft } from "@/lib/captain/logbook/logbook-create-shared";
import {
  parseLogbookCreateType,
  stripLogbookCreateConsumedParams,
} from "@/lib/captain/logbook/logbook-create-shared";
import {
  mergeUserInstrumentLists,
  resolveLogbookInstrumentForFeed,
  type UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import { fetchUserInstrumentsClient } from "@/lib/captain/pricing/instruments-client-shared";
import type {
  LogbookListPatch,
  LogbookListResult,
  LogbookRow,
  LogbookYearOption,
} from "@/lib/captain/reports/logbook-shared";
import {
  applyAccountTransactionCountsPatch,
  normalizeLogbookSearchQuery,
  parseLogbookYearFilter,
} from "@/lib/captain/reports/logbook-shared";
import {
  buildOptimisticReplayNetBySymbol,
  consumeLogbookEditIntent,
  parseLogbookTransactionId,
  parseLogbookTypesFromSearchParams,
  stashLogbookEditIntent,
  syncLogbookTransactionDeepLinkParams,
} from "@/lib/captain/reports/logbook-table-shared";

/** Survives App Router soft navigations that remount the logbook client tree. */
const LOGBOOK_CREATE_INTENT_KEY = "captain:logbook-create-pending";

function hasPendingLogbookCreateIntent(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(LOGBOOK_CREATE_INTENT_KEY) === "1";
}

type LogbookFilterAccount = {
  id: string;
  name: string;
  color: string | null;
  accountType?: string | null;
  ownerLabel?: string | null;
};

type LogbookPageClientProps = {
  initialList: LogbookListResult;
  filterAccounts: LogbookFilterAccount[];
  allAccounts: FleetAccount[];
  accountTransactionCounts: Record<string, number>;
  transactionYears: LogbookYearOption[];
  initialAccountIds?: string[];
  initialQuery?: string;
  initialYears?: number[];
  initialTypeFilters?: string[];
  initialOpenCreate?: boolean;
  initialCreateType?: TransactionType;
  initialCreateDraft?: LogbookCreateDraft;
  initialHighlightTransaction?: LogbookRow | null;
  knownInstruments: UserInstrumentRow[];
  baseCurrency: string;
};

export function LogbookPageClient({
  initialList,
  filterAccounts,
  allAccounts,
  accountTransactionCounts,
  transactionYears,
  initialAccountIds = [],
  initialQuery = "",
  initialYears = [],
  initialTypeFilters = [],
  initialOpenCreate = false,
  initialCreateType,
  initialCreateDraft,
  initialHighlightTransaction = null,
  knownInstruments,
  baseCurrency,
}: LogbookPageClientProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const logbookCopy = useLogbookCopy();
  const transactionIdFromUrl = parseLogbookTransactionId(
    searchParams.get("transaction"),
  );
  const [liveAccountCounts, setLiveAccountCounts] = useState(
    accountTransactionCounts,
  );
  const [listVersion, setListVersion] = useState(0);
  const [optimisticVersion, setOptimisticVersion] = useState(0);
  const [optimisticPatch, setOptimisticPatch] =
    useState<LogbookListPatch | null>(null);
  // SSR-safe: server prop on first paint; sessionStorage intent via external store.
  const intentOpen = useSyncExternalStore(
    () => () => {},
    hasPendingLogbookCreateIntent,
    () => false,
  );
  const aisHolenBusy = useSyncExternalStore(
    subscribeBankAisActualsSync,
    getBankAisActualsSyncBusy,
    getBankAisActualsSyncBusyServer,
  );
  const wasAisHolenBusyRef = useRef(aisHolenBusy);
  const [sheetOpen, setSheetOpen] = useState(initialOpenCreate);
  const knownRowsRef = useRef(new Map<string, LogbookRow>());
  const [sheetMode, setSheetMode] = useState<"create" | "edit">(
    initialOpenCreate ? "create" : "edit",
  );
  const createSheetOpen = sheetOpen || (!initialOpenCreate && intentOpen);
  const [createTransactionType, setCreateTransactionType] = useState<
    TransactionType | undefined
  >(initialCreateType);
  const [editingTransaction, setEditingTransaction] =
    useState<LogbookRow | null>(null);
  const [liveInstruments, setLiveInstruments] = useState(knownInstruments);
  const [feedSheetOpen, setFeedSheetOpen] = useState(false);
  const [feedInstrument, setFeedInstrument] =
    useState<UserInstrumentRow | null>(null);
  const [highlightTransactionId, setHighlightTransactionId] = useState<
    string | null
  >(initialHighlightTransaction?.id ?? null);
  const highlightHandled = useRef(false);
  const searchParamsRef = useRef(searchParams);
  const createIntentHandled = useRef(false);
  /** Prevents ?feed= deep-link effect from reopening the sheet right after dismiss/save. */
  const feedUrlAutoOpenConsumed = useRef(false);

  const accountOptions = allAccounts.length > 0 ? allAccounts : filterAccounts;

  const validAccountIds = useMemo(
    () => new Set(accountOptions.map((account) => account.id)),
    [accountOptions],
  );

  const validYears = useMemo(
    () => new Set(transactionYears.map((entry) => entry.year)),
    [transactionYears],
  );

  const accountFilters = useMemo(
    () =>
      parseLogbookAccountIdsFromParams(
        {
          accounts: searchParams.get("accounts"),
          accountId: searchParams.get("accountId"),
        },
        validAccountIds,
      ),
    [searchParams, validAccountIds],
  );

  const yearFilters = useMemo(
    () =>
      parseLogbookYearsFromParams(
        {
          years: searchParams.get("years"),
          year: searchParams.get("year"),
        },
        validYears,
        parseLogbookYearFilter,
      ),
    [searchParams, validYears],
  );

  const typeFilters = useMemo(
    () =>
      parseLogbookTypesFromSearchParams({
        types: searchParams.get("types"),
        transactionType: searchParams.get("transactionType"),
      }),
    [searchParams],
  );

  const syncLogbookUrl = useCallback(
    (patch: {
      accountFilters?: string[];
      query?: string;
      yearFilters?: number[];
      typeFilters?: string[];
    }) => {
      const queryOnly =
        patch.query !== undefined &&
        patch.accountFilters === undefined &&
        patch.yearFilters === undefined &&
        patch.typeFilters === undefined;

      const applyPatch = (params: URLSearchParams) => {
        if (patch.accountFilters !== undefined) {
          params.delete("accountId");
          const accounts = encodeCommaSeparated(patch.accountFilters);
          if (accounts) params.set("accounts", accounts);
          else params.delete("accounts");
        }

        if (patch.query !== undefined) {
          const normalized = normalizeLogbookSearchQuery(patch.query);
          if (normalized) {
            params.set("query", normalized);
          } else {
            params.delete("query");
          }
        }

        if (patch.yearFilters !== undefined) {
          params.delete("year");
          const years = encodeCommaSeparated(patch.yearFilters);
          if (years) params.set("years", years);
          else params.delete("years");
        }

        if (patch.typeFilters !== undefined) {
          params.delete("transactionType");
          const types = encodeCommaSeparated(patch.typeFilters);
          if (types) params.set("types", types);
          else params.delete("types");
        }
      };

      // Typing updates the shareable query without re-running the server page.
      if (queryOnly) {
        commitShallowSearch(applyPatch);
        return;
      }

      const params = new URLSearchParams(
        typeof window !== "undefined"
          ? window.location.search
          : searchParams.toString(),
      );
      applyPatch(params);
      const next = params.toString();
      router.replace(next ? `/log?${next}` : "/log", { scroll: false });
    },
    [router, searchParams],
  );

  const syncAccountFilters = useCallback(
    (accountIds: string[]) => syncLogbookUrl({ accountFilters: accountIds }),
    [syncLogbookUrl],
  );

  const syncSearchQuery = useCallback(
    (query: string) => syncLogbookUrl({ query }),
    [syncLogbookUrl],
  );

  const syncYearFilters = useCallback(
    (years: number[]) => syncLogbookUrl({ yearFilters: years }),
    [syncLogbookUrl],
  );

  const syncTypeFilters = useCallback(
    (types: string[]) => syncLogbookUrl({ typeFilters: types }),
    [syncLogbookUrl],
  );

  const urlQuery = useMemo(
    () => normalizeLogbookSearchQuery(searchParams.get("query") ?? "") ?? "",
    [searchParams],
  );

  const clearScopeFilters = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    clearLogbookScopeUrlParams(params);
    const next = params.toString();
    router.replace(next ? `/log?${next}` : "/log", { scroll: false });
  }, [router, searchParams]);

  const initialFiltersHydrated = useRef(false);

  useEffect(() => {
    if (initialFiltersHydrated.current) return;
    initialFiltersHydrated.current = true;

    const patch = buildLogbookInitialFilterUrlPatch({
      searchParams: {
        accounts: searchParams.get("accounts"),
        accountId: searchParams.get("accountId"),
        years: searchParams.get("years"),
        year: searchParams.get("year"),
        types: searchParams.get("types"),
        transactionType: searchParams.get("transactionType"),
        query: searchParams.get("query"),
      },
      initialAccountIds,
      initialYears,
      initialTypeFilters,
      initialQuery,
      validAccountIds,
      validYears,
      normalizeQuery: normalizeLogbookSearchQuery,
    });
    if (patch) syncLogbookUrl(patch);
  }, [
    initialAccountIds,
    initialYears,
    initialTypeFilters,
    initialQuery,
    searchParams,
    syncLogbookUrl,
    validAccountIds,
    validYears,
  ]);

  const hasPanelFiltersOnLoad =
    initialAccountIds.length > 0 ||
    initialYears.length > 0 ||
    initialTypeFilters.length > 0 ||
    hasLogbookAccountsInUrl({
      accounts: searchParams.get("accounts"),
      accountId: searchParams.get("accountId"),
    }) ||
    hasLogbookYearsInUrl({
      years: searchParams.get("years"),
      year: searchParams.get("year"),
    }) ||
    hasLogbookTypesInUrl({
      types: searchParams.get("types"),
      transactionType: searchParams.get("transactionType"),
    });

  const refreshLiveInstruments = useCallback(async () => {
    try {
      const instruments = await fetchUserInstrumentsClient();
      setLiveInstruments((prev) => mergeUserInstrumentLists(instruments, prev));
    } catch {
      // Non-blocking — router.refresh() still reconciles server props.
    }
  }, []);

  useEffect(() => {
    if (wasAisHolenBusyRef.current && !aisHolenBusy) {
      setListVersion((version) => version + 1);
      void refreshLiveInstruments();
      invalidateCaptainBarStats(queryClient);
      router.refresh();
    }
    wasAisHolenBusyRef.current = aisHolenBusy;
  }, [aisHolenBusy, queryClient, router, refreshLiveInstruments]);

  // Merge server instrument props into optimistic client list (adjust during render).
  const [prevKnownInstruments, setPrevKnownInstruments] =
    useState(knownInstruments);
  if (knownInstruments !== prevKnownInstruments) {
    setPrevKnownInstruments(knownInstruments);
    setLiveInstruments((prev) =>
      mergeUserInstrumentLists(knownInstruments, prev),
    );
  }

  const syncFeedUrl = useCallback(
    (symbol: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (symbol) params.set("feed", symbol);
      else params.delete("feed");
      const next = params.toString();
      router.replace(next ? `/log?${next}` : "/log", { scroll: false });
    },
    [router, searchParams],
  );

  function openConfigureFeed(instrument: UserInstrumentRow) {
    feedUrlAutoOpenConsumed.current = false;
    setFeedInstrument(instrument);
    setFeedSheetOpen(true);
    syncFeedUrl(instrument.symbol);
  }

  function handleFeedOpenChange(nextOpen: boolean) {
    setFeedSheetOpen(nextOpen);
    if (!nextOpen) {
      feedUrlAutoOpenConsumed.current = true;
      setFeedInstrument(null);
      syncFeedUrl(null);
    }
  }

  function handleFeedSaved(instrument: UserInstrumentRow) {
    setLiveInstruments((prev) => mergeUserInstrumentLists([instrument], prev));
    invalidateCaptainBarStats(queryClient);
    void refreshLiveInstruments();
    router.refresh();
  }

  function openEditSheet(row: LogbookRow) {
    setSheetMode("edit");
    setEditingTransaction(row);
    setSheetOpen(true);
  }

  function openCreateSheet() {
    setSheetMode("create");
    setEditingTransaction(null);
    setSheetOpen(true);
  }

  useEffect(() => {
    searchParamsRef.current = searchParams;
  });

  // Deep links need effects: one-shot refs + router.replace (cannot do during render).
  useEffect(() => {
    if (highlightHandled.current) return;

    const row =
      initialHighlightTransaction ?? consumeLogbookEditIntent() ?? null;
    if (!row) return;

    highlightHandled.current = true;
    /* eslint-disable react-hooks/set-state-in-effect -- open sheet from ?transaction= deep link (one-shot; pairs with router.replace) */
    setHighlightTransactionId(row.id);
    setSheetMode("edit");
    setEditingTransaction(row);
    setSheetOpen(true);
    /* eslint-enable react-hooks/set-state-in-effect */

    if (!transactionIdFromUrl) return;

    stashLogbookEditIntent(row);
    const params = new URLSearchParams(searchParamsRef.current.toString());
    syncLogbookTransactionDeepLinkParams(params, row);
    const next = params.toString();
    router.replace(next ? `/log?${next}` : "/log", { scroll: false });
  }, [initialHighlightTransaction, router, transactionIdFromUrl]);

  useEffect(() => {
    if (searchParams.get("create") !== "1") return;
    if (accountOptions.length === 0) return;
    if (createIntentHandled.current) return;
    createIntentHandled.current = true;

    const typeFromUrl = parseLogbookCreateType(searchParams.get("type"));
    /* eslint-disable react-hooks/set-state-in-effect -- open sheet from ?create=1 deep link (one-shot; pairs with router.replace) */
    setSheetMode("create");
    setEditingTransaction(null);
    setSheetOpen(true);
    if (typeFromUrl) {
      setCreateTransactionType(typeFromUrl);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    sessionStorage.setItem(LOGBOOK_CREATE_INTENT_KEY, "1");

    const params = new URLSearchParams(searchParams.toString());
    stripLogbookCreateConsumedParams(params);
    const next = params.toString();
    router.replace(next ? `/log?${next}` : "/log", { scroll: false });
  }, [searchParams, router, accountOptions.length]);

  useEffect(() => {
    for (const row of initialList.rows) {
      knownRowsRef.current.set(row.id, row);
    }
  }, [initialList.rows]);

  const feedFromUrl = searchParams.get("feed")?.trim().toUpperCase() ?? "";

  useEffect(() => {
    if (!feedFromUrl) {
      feedUrlAutoOpenConsumed.current = false;
      return;
    }
    if (feedUrlAutoOpenConsumed.current) return;
    if (feedSheetOpen && feedInstrument?.symbol === feedFromUrl) return;

    const instrumentBySymbol = new Map(
      liveInstruments.map((row) => [row.symbol, row]),
    );
    const instrument = resolveLogbookInstrumentForFeed(
      feedFromUrl,
      instrumentBySymbol,
    );
    if (!instrument) return;

    feedUrlAutoOpenConsumed.current = true;
    /* eslint-disable react-hooks/set-state-in-effect -- open feed sheet from ?feed= deep link (one-shot) */
    setFeedInstrument(instrument);
    setFeedSheetOpen(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [feedFromUrl, feedSheetOpen, feedInstrument?.symbol, liveInstruments]);

  const listFiltersForReplay = useMemo(
    () => ({
      query: normalizeLogbookSearchQuery(searchParams.get("query") ?? ""),
      accountIds: accountFilters.length > 0 ? accountFilters : undefined,
      transactionTypes: typeFilters.length > 0 ? typeFilters : undefined,
      years: yearFilters.length > 0 ? yearFilters : undefined,
    }),
    [searchParams, accountFilters, typeFilters, yearFilters],
  );

  function handleMutation(
    patch?: LogbookListPatch,
    options?: { refresh?: boolean },
  ) {
    if (patch) {
      if (patch.op === "upsert") {
        knownRowsRef.current.set(patch.row.id, patch.row);
      } else if (patch.row) {
        knownRowsRef.current.set(patch.row.id, patch.row);
      }
      const knownRows = [...knownRowsRef.current.values()];
      const replayNetBySymbol = buildOptimisticReplayNetBySymbol(
        knownRows,
        patch,
        listFiltersForReplay,
      );
      const optimisticPatch: LogbookListPatch = replayNetBySymbol
        ? { ...patch, replayNetBySymbol }
        : patch;
      setOptimisticPatch(optimisticPatch);
      setOptimisticVersion((version) => version + 1);
      setLiveAccountCounts((prev) =>
        applyAccountTransactionCountsPatch(prev, patch, knownRows),
      );
    }
    setListVersion((version) => version + 1);
    void refreshLiveInstruments();
    invalidateCaptainBarStats(queryClient);
    if (options?.refresh !== false) {
      router.refresh();
    }
  }

  // Reset account counts when server props refresh (adjust during render).
  const [prevAccountTransactionCounts, setPrevAccountTransactionCounts] =
    useState(accountTransactionCounts);
  if (accountTransactionCounts !== prevAccountTransactionCounts) {
    setPrevAccountTransactionCounts(accountTransactionCounts);
    setLiveAccountCounts(accountTransactionCounts);
  }

  const defaultCreateAccountId =
    initialCreateDraft?.accountId ?? accountFilters[0] ?? accountOptions[0]?.id;

  return (
    <>
      <BankAisDepotTapeNote />
      <div className="fleet-stagger">
        <LogbookTable
          initialList={initialList}
          filterAccounts={filterAccounts}
          accountTransactionCounts={liveAccountCounts}
          transactionYears={transactionYears}
          accountFilters={accountFilters}
          onAccountFiltersChange={syncAccountFilters}
          yearFilters={yearFilters}
          onYearFiltersChange={syncYearFilters}
          typeFilters={typeFilters}
          onTypeFiltersChange={syncTypeFilters}
          initialQuery={urlQuery}
          onQueryChange={syncSearchQuery}
          onClearScopeFilters={clearScopeFilters}
          listVersion={listVersion}
          optimisticPatch={optimisticPatch}
          optimisticVersion={optimisticVersion}
          onEditRow={openEditSheet}
          onAddTransaction={openCreateSheet}
          onMutation={handleMutation}
          knownInstruments={liveInstruments}
          onConfigureFeed={openConfigureFeed}
          highlightTransactionId={highlightTransactionId}
          hasPanelFiltersOnLoad={hasPanelFiltersOnLoad}
          baseCurrency={baseCurrency}
        />
      </div>

      <LogbookInstrumentFeedSheet
        open={feedSheetOpen}
        instrument={feedInstrument}
        onOpenChange={handleFeedOpenChange}
        onSaved={handleFeedSaved}
      />

      {createSheetOpen ? (
        <LogbookTransactionFormSheet
          key={
            sheetMode === "create" || intentOpen
              ? `create:${defaultCreateAccountId ?? ""}:${createTransactionType ?? "buy"}`
              : (editingTransaction?.id ?? "edit")
          }
          open={createSheetOpen}
          mode={intentOpen && !sheetOpen ? "create" : sheetMode}
          transaction={
            sheetMode === "edit" && !intentOpen ? editingTransaction : null
          }
          accounts={accountOptions}
          knownInstruments={liveInstruments}
          defaultAccountId={defaultCreateAccountId}
          defaultTransactionType={createTransactionType}
          defaultSymbol={initialCreateDraft?.symbol}
          defaultQuantity={initialCreateDraft?.quantity}
          defaultAmountEur={initialCreateDraft?.amountEur}
          defaultNotes={initialCreateDraft?.notes}
          onOpenChange={(nextOpen) => {
            setSheetOpen(nextOpen);
            if (!nextOpen) {
              setEditingTransaction(null);
              try {
                sessionStorage.removeItem(LOGBOOK_CREATE_INTENT_KEY);
              } catch {
                /* ignore */
              }
            }
          }}
          onUpdated={(transaction) =>
            handleMutation({ op: "upsert", row: transaction })
          }
          onConfigureFeed={openConfigureFeed}
          onCreated={(transaction) =>
            handleMutation({ op: "upsert", row: transaction })
          }
          baseCurrency={baseCurrency}
          onDeleted={(transactionId) =>
            handleMutation({
              op: "remove",
              rowId: transactionId,
              row: editingTransaction ?? undefined,
            })
          }
        />
      ) : accountOptions.length === 0 ? (
        <div className="sr-only" aria-live="polite">
          {logbookCopy.empty.addAccountBeforeLoggingLead}{" "}
          <Link href="/accounts" className="underline">
            {logbookCopy.empty.accountsLink}
          </Link>{" "}
          {logbookCopy.empty.addAccountBeforeLoggingTail}
        </div>
      ) : null}
    </>
  );
}
