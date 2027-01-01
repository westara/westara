"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ListChecks,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef } from "react";
import { BudgetBulkDeleteBar } from "@/components/captain/budget/budget-bulk-delete-bar";
import { BudgetBulkDateRangeFields } from "@/components/captain/budget/budget-bulk-delete-date-range";
import { BudgetBulkDeleteDialog } from "@/components/captain/budget/budget-bulk-delete-dialog";
import { BudgetBulkMoveDialog } from "@/components/captain/budget/budget-bulk-move-dialog";
import { BudgetCategorySelect } from "@/components/captain/budget/budget-category-select";
import { BudgetDeleteLinePreview } from "@/components/captain/budget/budget-delete-line-preview";
import { BudgetInboxDesktopTable } from "@/components/captain/budget/budget-inbox-desktop-table";
import { BudgetSpendMatchEmpty } from "@/components/captain/budget/budget-spend-match-empty";
import { BudgetTransactionMiniSheet } from "@/components/captain/budget/budget-transaction-mini-sheet";
import { BudgetTransactionRowMobile } from "@/components/captain/budget/budget-transaction-row-mobile";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import {
  type CaptainActiveFilter,
  CaptainActiveFilterChips,
  CaptainFilterBar,
  CaptainFilterSearch,
} from "@/components/captain/captain-filter-bar";
import { Illustration } from "@/components/captain/illustration";
import { useIntroSceneCopy } from "@/components/captain/intro-scene/intro-scene";
import { LogbookTableFooter } from "@/components/captain/logbook-table-footer";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useBudgetBulkCategory } from "@/hooks/use-budget-bulk-category";
import { useBudgetBulkMove } from "@/hooks/use-budget-bulk-move";
import { useBudgetBulkSelect } from "@/hooks/use-budget-bulk-select";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetInboxReviewChoice } from "@/hooks/use-budget-inbox-review";
import { useBudgetRowCategory } from "@/hooks/use-budget-row-category";
import {
  type UseBudgetTransactionInboxArgs,
  useBudgetTransactionInbox,
} from "@/hooks/use-budget-transaction-inbox";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import { dispatchBankAisConnect } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import type { BudgetBulkT } from "@/lib/captain/budget/budget-bulk-delete-copy-shared";
import { formatBudgetInboxDayHeading } from "@/lib/captain/budget/budget-inbox-list-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { resolveBudgetInboxSwipeLeft } from "@/lib/captain/budget/budget-inbox-swipe-shared";
import { BUDGET_SPEND_TX_QUERY } from "@/lib/captain/budget/budget-period-shared";
import { withBudgetSpendView } from "@/lib/captain/budget/budget-spend-view-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import {
  BUDGET_ACTUALS_CARD_HEADLINE_CLASS,
  BUDGET_PANEL_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { listHouseholdContractsClient } from "@/lib/captain/contracts/contracts-api-client";
import { flagActualsAsContract } from "@/lib/captain/contracts/contracts-flag-from-actuals-client";
import { CONTRACT_NAV_HREF } from "@/lib/captain/contracts/contracts-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
  CAPTAIN_HEADER_ACTION_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { openBankStatementImport } from "@/lib/captain/import/quick-import-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { numberFormatLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";
import { useCaptainContracts } from "@/providers/captain-contracts-provider";

function inboxSwipeLeftAction(
  row: BudgetTransactionRow,
  input: {
    contractsEnabled: boolean;
    markLabel: string;
    openLabel: string;
    onMark: (row: BudgetTransactionRow) => void;
    onOpen: (row: BudgetTransactionRow) => void;
  },
) {
  const kind = resolveBudgetInboxSwipeLeft({
    contractsEnabled: input.contractsEnabled,
    transactionId: row.id,
    contractId: row.contractId,
  });
  if (kind === "mark-contract") {
    return { label: input.markLabel, onCommit: input.onMark };
  }
  if (kind === "open-contract") {
    return { label: input.openLabel, onCommit: input.onOpen };
  }
  return null;
}

export type BudgetInboxCategoryBrowse = {
  prevLabel: string | null;
  nextLabel: string | null;
  onPrev?: () => void;
  onNext?: () => void;
};

export type BudgetTransactionInboxProps = UseBudgetTransactionInboxArgs & {
  onClearCategoryFilter?: () => void;
  categoryBrowse?: BudgetInboxCategoryBrowse | null;
  /** SSR AIS flag. When the bank path is off, import stays the gold action. */
  openBankingConfigured?: boolean;
};

export function BudgetTransactionInbox({
  onClearCategoryFilter,
  categoryBrowse = null,
  openBankingConfigured = false,
  ...inboxArgs
}: BudgetTransactionInboxProps) {
  const { year, budgetEntries } = inboxArgs;
  const inbox = useBudgetTransactionInbox(inboxArgs);
  const { flowActual, signed, formatLocale } = useFormatBaseMoney();
  const budgetCopy = useBudgetCopy();
  const scene = useIntroSceneCopy();
  const bankAisCopy = useBankAisCopy();
  const contractsCopy = useTranslations("pages.budgetContracts");
  const { toastCaptainError } = useCaptainErrorToast();
  const isMobile = useIsMobile();
  const { contractsEnabled } = useCaptainContracts();
  const router = useRouter();
  const searchParams = useSearchParams();
  const person = searchParams.get("person");
  const openTxHandled = useRef(false);
  const { data: suggestedContractIds } = useQuery({
    queryKey: ["contracts-suggested-ids", person],
    enabled: contractsEnabled,
    queryFn: async () => {
      const rows = await listHouseholdContractsClient(person);
      return rows
        .filter((row) => row.status === "suggested")
        .map((row) => row.id);
    },
    staleTime: 30_000,
  });
  const suggestedSet = new Set(suggestedContractIds ?? []);
  const {
    spend,
    inbox: inboxCopy,
    summaryCopy,
    categoryLabel,
    yearAll,
    sheetMonth,
    inboxTitle,
    scopedLoading,
    searchLoading,
    hasMore,
    nextCursor,
    loadingMore,
    rows,
    sheetOpen,
    setSheetOpen,
    sheetMode,
    activeRow,
    confirmDelete,
    setConfirmDelete,
    setPageIndex,
    pageSize,
    setPageSize,
    searchQuery,
    setSearchQuery,
    searchComposition,
    sortColumn,
    setSortColumn,
    sortDesc,
    setSortDesc,
    toggleSort,
    getSortLabel,
    importSourceForRow,
    accountNameById,
    sortedRows,
    pageRows,
    dayGroups,
    rangeStart,
    rangeEnd,
    pageCount,
    safePageIndex,
    showPagination,
    liveSummary,
    sumFormatted,
    sumAmountClass,
    sumIsPartial,
    sumTransferNote,
    loadMoreYearTransactions,
    openEdit,
    mergeRow,
    mergeRows,
    reloadRows,
    review,
    removeRow,
    removeRows,
    dateRange,
    setDateRange,
    handleDelete,
    requestDelete,
    isBaseEmpty,
    isSearchEmpty,
    isFilteredEmpty,
    filteredCategoryLabel,
    pageSizeOptions,
  } = inbox;

  const tReview = useTranslations("budget.review");
  const rowCategory = useBudgetRowCategory(mergeRow, {
    person,
    refresh: reloadRows,
  });
  const tBulkRaw = useTranslations("budget.bulkDelete");
  const tBulk = tBulkRaw as unknown as BudgetBulkT;
  const selectToggleRef = useRef<HTMLButtonElement | null>(null);
  const clearDateRange = useCallback(
    () => setDateRange({ from: "", to: "" }),
    [setDateRange],
  );
  const describeRow = useCallback(
    (row: BudgetTransactionRow) => ({
      label:
        budgetInboxPayeeDisplay(row.payee, {
          imported: Boolean(row.importHash?.trim()),
          bankPayee: row.bankPayee,
        }).title ||
        row.payee ||
        categoryLabel(row.category),
      date: formatDate(row.date, formatLocale),
      amount: flowActual(row.amount, row.flow),
    }),
    [categoryLabel, flowActual, formatLocale],
  );
  const bulk = useBudgetBulkSelect({
    enabled: !isMobile,
    rows: sortedRows,
    pageRows,
    hasMore,
    nextCursor,
    loadingMore,
    loadMore: loadMoreYearTransactions,
    removeRows,
    refresh: () => inboxArgs.onEntriesChanged?.(),
    onLeave: clearDateRange,
    describeRow,
  });
  const bulkMove = useBudgetBulkMove({
    rows: sortedRows,
    selected: bulk.selected,
    summary: bulk.summary,
    describeRow,
    refresh: () => inboxArgs.onEntriesChanged?.(),
    clearSelection: bulk.clearSelection,
  });

  const bulkCategory = useBudgetBulkCategory({
    rows: sortedRows,
    selected: bulk.selected,
    mergeRows,
    clearSelection: bulk.clearSelection,
  });

  const handleMarkContract = useCallback(
    (row: BudgetTransactionRow) => {
      void flagActualsAsContract({
        transactionId: row.id,
        payee: row.payee,
        person,
        copy: {
          mark: contractsCopy("mark"),
          learnOnEditTitle: contractsCopy("learnOnEditTitle"),
          learnOnEditDescription: contractsCopy("learnOnEditDescription"),
          learnOnEditAction: contractsCopy("learnOnEditAction"),
          learnOnEditDone: contractsCopy("learnOnEditDone"),
        },
      })
        .then((result) => {
          if (result.contractId) {
            mergeRow({ ...row, contractId: result.contractId });
          }
        })
        .catch((error: unknown) => {
          toastCaptainError(budgetCopy.toast.couldNotSave, error);
        });
    },
    [
      budgetCopy.toast.couldNotSave,
      contractsCopy,
      mergeRow,
      person,
      toastCaptainError,
    ],
  );

  const handleOpenContract = useCallback(
    (row: BudgetTransactionRow) => {
      const id = row.contractId?.trim();
      if (!id) return;
      router.push(
        withHouseholdPersonQuery(`${CONTRACT_NAV_HREF}?open=${id}`, person),
      );
    },
    [person, router],
  );

  useEffect(() => {
    if (openTxHandled.current) return;
    const txId = searchParams.get(BUDGET_SPEND_TX_QUERY)?.trim();
    if (!txId) return;
    const match = rows.find(
      (row) => row.id === txId || row.splitParentId === txId,
    );
    if (!match) return;
    openTxHandled.current = true;
    openEdit(match);
    const next = new URLSearchParams(searchParams.toString());
    next.delete(BUDGET_SPEND_TX_QUERY);
    // The link opened the bookings; stay there once the sheet closes.
    router.replace(
      withBudgetSpendView(`/budget/spend?${next.toString()}`, "bookings"),
      { scroll: false },
    );
  }, [openEdit, router, rows, searchParams]);

  const searchField = (
    <CaptainFilterSearch
      id="budget-inbox-search"
      label={spend.transactionsSearchLabel}
      placeholder={spend.transactionsSearchPlaceholder}
      value={searchQuery}
      onValueChange={setSearchQuery}
      clearAria={spend.transactionsSearchClearAria}
      inputProps={{ name: "budget-inbox-search", ...searchComposition }}
    />
  );

  // These filters are set in the category list. A chip with × says that they
  // are on and is the way back to all bookings.
  const filterChipLabel =
    filteredCategoryLabel ??
    (inboxArgs.flowFilter === "income" || inboxArgs.flowFilter === "expense"
      ? budgetCopy.flowLabel(inboxArgs.flowFilter)
      : inboxArgs.offPlanOnly
        ? summaryCopy.filterOffPlan
        : null);
  const activeChips: CaptainActiveFilter[] =
    filterChipLabel && onClearCategoryFilter
      ? [
          {
            key: "category",
            label: filterChipLabel,
            onRemove: onClearCategoryFilter,
          },
        ]
      : [];

  const countText = (count: number | null) =>
    count?.toLocaleString(numberFormatLocale(formatLocale));
  const reviewSwitch = review.offered ? (
    <SegmentedControl<BudgetInboxReviewChoice>
      size="compact"
      className="captain-segmented--calm shrink-0 max-sm:w-full"
      aria-label={tReview("listAria")}
      options={[
        {
          value: "review",
          label: tReview("toReview"),
          count: countText(review.count),
          countNeedsWork: Boolean(review.count),
        },
        { value: "all", label: tReview("all"), count: countText(review.total) },
      ]}
      value={review.active ? "review" : "all"}
      onChange={(next) => {
        // A search always looks through every booking.
        if (next === "review") setSearchQuery("");
        review.setChoice(next);
      }}
    />
  ) : null;

  const inboxHeaderActions = (
    <>
      {categoryBrowse?.onPrev || categoryBrowse?.onNext ? (
        <div className="captain-quiet-outline inline-flex h-11 shrink-0 items-center overflow-hidden rounded-full border border-border bg-background sm:h-10">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="captain-touch h-full w-11 rounded-none sm:w-10"
            disabled={!categoryBrowse.onPrev}
            aria-label={
              categoryBrowse.prevLabel
                ? summaryCopy.prevCategoryAria(categoryBrowse.prevLabel)
                : undefined
            }
            title={categoryBrowse.prevLabel ?? undefined}
            onClick={categoryBrowse.onPrev}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span className="h-4 w-px bg-border" aria-hidden />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="captain-touch h-full w-11 rounded-none sm:w-10"
            disabled={!categoryBrowse.onNext}
            aria-label={
              categoryBrowse.nextLabel
                ? summaryCopy.nextCategoryAria(categoryBrowse.nextLabel)
                : undefined
            }
            title={categoryBrowse.nextLabel ?? undefined}
            onClick={categoryBrowse.onNext}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      ) : null}
    </>
  );

  const inboxHeader = (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-3 sm:gap-y-2">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2
                className={cn(
                  BUDGET_ACTUALS_CARD_HEADLINE_CLASS,
                  "text-foreground",
                )}
              >
                {inboxTitle}
              </h2>
              {sortColumn !== "date" || !sortDesc ? (
                <button
                  type="button"
                  onClick={() => {
                    setSortColumn("date");
                    setSortDesc(true);
                  }}
                  className="captain-touch ml-1 inline-flex min-h-11 items-center rounded px-1 captain-type-meta text-muted-foreground/70 transition-colors hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40 md:min-h-0"
                  title={spend.sortResetTitle}
                >
                  {spend.sortResetLabel(
                    getSortLabel(sortColumn),
                    sortDesc ? "↓" : "↑",
                  )}
                </button>
              ) : null}
            </div>
            {!isFilteredEmpty && !scopedLoading ? (
              <p
                className={cn(
                  "captain-type-meta tabular-nums text-muted-foreground",
                  !review.active && "font-mono",
                )}
                aria-live="polite"
              >
                <span className="sr-only">
                  {spend.transactionsLiveSummaryAria}
                </span>
                {liveSummary}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:hidden">
            {inboxHeaderActions}
          </div>
        </div>
        <div className="hidden sm:flex sm:items-center sm:justify-end sm:gap-1.5">
          <div className="flex items-center gap-1.5">
            {inboxHeaderActions}
            {!isMobile &&
            (bulk.active ||
              (!isFilteredEmpty && !scopedLoading && sortedRows.length > 0)) ? (
              <Button
                ref={selectToggleRef}
                type="button"
                variant="outline"
                className={CAPTAIN_HEADER_ACTION_CLASS}
                aria-pressed={bulk.active}
                onClick={() => {
                  if (bulk.active) {
                    bulk.leave();
                    return;
                  }
                  // "Select all" must not reach bookings that are done.
                  review.release();
                  bulk.enter();
                }}
                data-testid="budget-bulk-toggle"
              >
                <ListChecks className="size-4" aria-hidden />
                {tBulk("selectToggle")}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {!isFilteredEmpty && !scopedLoading ? (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
          {reviewSwitch}
          <div className="min-w-0 flex-1">
            <CaptainFilterBar search={searchField} />
          </div>
        </div>
      ) : null}
      <CaptainActiveFilterChips
        filters={activeChips}
        onClearAll={() => onClearCategoryFilter?.()}
      />
    </div>
  );

  if (isBaseEmpty && !isFilteredEmpty && !isSearchEmpty && !hasMore) {
    return (
      <CaptainEmptyState
        variant="panel"
        picture={<Illustration name="no-bookings" />}
        title={scene.titles.s1}
        description={scene.bodies.s1}
      >
        {openBankingConfigured ? (
          <Button
            type="button"
            variant="gold"
            className={CAPTAIN_EMPTY_BTN_GOLD}
            onClick={() => dispatchBankAisConnect({ returnTo: "actuals" })}
          >
            {bankAisCopy.connectCta}
          </Button>
        ) : null}
        <Button
          type="button"
          variant={openBankingConfigured ? "outline" : "gold"}
          className={
            openBankingConfigured
              ? CAPTAIN_EMPTY_BTN_OUTLINE
              : CAPTAIN_EMPTY_BTN_GOLD
          }
          onClick={() => openBankStatementImport()}
        >
          {spend.importBankCsv}
        </Button>
      </CaptainEmptyState>
    );
  }

  return (
    <>
      <section
        className={cn(
          BUDGET_PANEL_CLASS,
          "budget-transaction-inbox min-w-0 space-y-3 sm:space-y-4",
        )}
      >
        {inboxHeader}

        {bulk.active ? (
          <BudgetBulkDeleteBar
            t={tBulk}
            selectedCount={bulk.selectedCount}
            sumText={signed(bulk.summary.total)}
            matchingCount={sortedRows.length}
            pageCount={pageRows.length}
            allSelected={bulk.allState === "all" && sortedRows.length > 0}
            pageSelected={bulk.pageState === "all"}
            hasMore={hasMore}
            loadingAll={bulk.loadingAll}
            loadAllFailed={bulk.loadAllFailed}
            rangeSlot={
              <BudgetBulkDateRangeFields
                t={tBulk}
                value={dateRange}
                onChange={setDateRange}
              />
            }
            onSelectAllMatching={bulk.selectAllMatching}
            onLoadAll={bulk.startLoadAll}
            onCancelLoad={bulk.cancelLoadAll}
            onClear={bulk.clearSelection}
            onDelete={bulk.requestDelete}
            categorySlot={
              <BudgetCategorySelect
                id="budget-bulk-category"
                value=""
                options={
                  bulkCategory.flow
                    ? rowCategory.optionsFor(bulkCategory.flow)
                    : []
                }
                copy={budgetCopy}
                flow={bulkCategory.flow ?? "expense"}
                ariaLabel={tReview("bulkSet")}
                triggerLabel={tReview("bulkSet")}
                className="budget-bulk-category"
                disabled={
                  bulk.selectedCount === 0 ||
                  bulk.loadingAll ||
                  bulkCategory.busy ||
                  bulkCategory.blocked != null
                }
                onValueChange={(next) => void bulkCategory.apply(next)}
              />
            }
            categoryNote={bulkCategory.blocked}
            onMove={bulkMove.request}
            moveTooMany={bulkMove.tooMany}
            onDone={bulk.leave}
          />
        ) : null}

        {scopedLoading || searchLoading ? (
          <p
            className="px-1 py-8 text-center captain-type-meta text-muted-foreground"
            role="status"
          >
            {filteredCategoryLabel
              ? summaryCopy.filterLoadingDescription(filteredCategoryLabel)
              : summaryCopy.filterLoadingTitle}
          </p>
        ) : review.done ? (
          <CaptainEmptyState
            variant="calm"
            icon={CheckCheck}
            title={tReview("doneTitle")}
            description={tReview("doneBody")}
          >
            <Button
              type="button"
              variant="outline"
              className={CAPTAIN_EMPTY_BTN_OUTLINE}
              onClick={() => review.setChoice("all")}
            >
              {tReview("showAll")}
            </Button>
          </CaptainEmptyState>
        ) : isSearchEmpty || isFilteredEmpty ? (
          <BudgetSpendMatchEmpty
            query={isSearchEmpty ? searchQuery : ""}
            onClear={() => {
              clearDateRange();
              if (isSearchEmpty) setSearchQuery("");
              if (
                onClearCategoryFilter &&
                (isFilteredEmpty || (isSearchEmpty && isBaseEmpty))
              ) {
                onClearCategoryFilter();
              }
            }}
          />
        ) : null}

        {!scopedLoading &&
        !searchLoading &&
        !isFilteredEmpty &&
        !isSearchEmpty &&
        !review.done &&
        yearAll &&
        hasMore ? (
          <p className="captain-type-meta text-muted-foreground/80">
            {spend.transactionsYearCapNote(rows.length)}
          </p>
        ) : null}

        {!scopedLoading &&
        !searchLoading &&
        !isFilteredEmpty &&
        !isSearchEmpty &&
        !review.done ? (
          <TooltipProvider delay={200}>
            {isMobile ? (
              <div className="space-y-3">
                {dayGroups ? (
                  <div data-budget-inbox-days>
                    {dayGroups.map((group) => (
                      <section
                        key={`${group.date}-${group.rows[0]?.id ?? ""}`}
                        aria-labelledby={`budget-inbox-day-${group.rows[0]?.id ?? group.date}`}
                      >
                        <h3
                          id={`budget-inbox-day-${group.rows[0]?.id ?? group.date}`}
                          className="budget-inbox-day budget-inbox-day--list"
                        >
                          <time dateTime={group.date || undefined}>
                            {formatBudgetInboxDayHeading(
                              group.date,
                              formatLocale,
                            ) || "—"}
                          </time>
                          <span className="font-mono text-xs font-normal tabular-nums text-muted-foreground">
                            <FormattedAmount text={signed(group.total)} />
                          </span>
                        </h3>
                        <ul
                          className="-mx-1 divide-y divide-border/25 overflow-hidden"
                          aria-label={inboxCopy.listAria}
                        >
                          {group.rows.map((row) => (
                            <li key={row.id}>
                              <BudgetTransactionRowMobile
                                row={row}
                                importSource={importSourceForRow(row)}
                                suggested={Boolean(
                                  row.contractId &&
                                    suggestedSet.has(row.contractId),
                                )}
                                onEdit={openEdit}
                                onCategorize={openEdit}
                                hideDay={dayGroups != null}
                                rowCategory={rowCategory}
                                settled={review.kept.has(row.id)}
                                swipeLeft={inboxSwipeLeftAction(row, {
                                  contractsEnabled,
                                  markLabel: inboxCopy.swipeMarkContract,
                                  openLabel: inboxCopy.swipeOpenContract,
                                  onMark: handleMarkContract,
                                  onOpen: handleOpenContract,
                                })}
                              />
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                ) : (
                  <ul
                    className="-mx-1 divide-y divide-border/25 overflow-clip"
                    aria-label={inboxCopy.listAria}
                  >
                    {pageRows.map((row) => (
                      <li key={row.id}>
                        <BudgetTransactionRowMobile
                          row={row}
                          importSource={importSourceForRow(row)}
                          suggested={Boolean(
                            row.contractId && suggestedSet.has(row.contractId),
                          )}
                          onEdit={openEdit}
                          onCategorize={openEdit}
                          rowCategory={rowCategory}
                          settled={review.kept.has(row.id)}
                          swipeLeft={inboxSwipeLeftAction(row, {
                            contractsEnabled,
                            markLabel: inboxCopy.swipeMarkContract,
                            openLabel: inboxCopy.swipeOpenContract,
                            onMark: handleMarkContract,
                            onOpen: handleOpenContract,
                          })}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                <div
                  className="flex items-center justify-between gap-3 border-t border-border/35 px-1 pt-3.5"
                  role="status"
                  aria-label={spend.tableSumAria}
                >
                  <span className="captain-type-meta text-muted-foreground/75">
                    {spend.tableSum}
                    {sumIsPartial ? (
                      <span className="ml-1.5 font-normal text-muted-foreground/55">
                        · {spend.tableSumPartial}
                      </span>
                    ) : null}
                    {sumTransferNote ? (
                      <span className="ml-1.5 font-normal text-muted-foreground/55">
                        · {sumTransferNote}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      "font-mono text-base font-semibold tabular-nums tracking-tight",
                      sumAmountClass,
                    )}
                  >
                    {sumFormatted}
                  </span>
                </div>
              </div>
            ) : (
              <BudgetInboxDesktopTable
                pageRows={pageRows}
                dayGroups={dayGroups}
                sortColumn={sortColumn}
                sortDesc={sortDesc}
                onToggleSort={toggleSort}
                onEdit={openEdit}
                rowCategory={rowCategory}
                settled={review.kept}
                importSourceForRow={importSourceForRow}
                categoryLabel={categoryLabel}
                suggestedContractIds={suggestedSet}
                selection={
                  bulk.active
                    ? {
                        selected: bulk.selected,
                        pageState: bulk.pageState,
                        onToggleRow: bulk.toggleRow,
                        onTogglePage: bulk.togglePage,
                        selectPageAria: tBulk("selectPageAria"),
                        selectRowAria: (label, date, amount) =>
                          tBulk("selectRowAria", { label, date, amount }),
                      }
                    : null
                }
                spend={{
                  ...spend,
                  tablePayee: spend.counterpartColumn(inboxArgs.flowFilter),
                }}
                inbox={inboxCopy}
                detailLabels={budgetCopy.miniSheet}
                sumFormatted={sumFormatted}
                sumAmountClass={sumAmountClass}
                sumIsPartial={sumIsPartial}
                sumTransferNote={sumTransferNote}
              />
            )}
          </TooltipProvider>
        ) : null}

        {!searchLoading &&
        !isSearchEmpty &&
        !isFilteredEmpty &&
        showPagination ? (
          <LogbookTableFooter
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            totalCount={sortedRows.length}
            pageIndex={safePageIndex}
            pageCount={pageCount}
            pageSize={pageSize}
            pageSizeOptions={pageSizeOptions}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPageIndex(0);
            }}
            onFirst={() => setPageIndex(0)}
            onPrevious={() =>
              setPageIndex((p) => Math.max(0, Math.min(p, pageCount - 1) - 1))
            }
            onNext={() =>
              setPageIndex((p) =>
                Math.min(pageCount - 1, Math.min(p, pageCount - 1) + 1),
              )
            }
            onLast={() => setPageIndex(pageCount - 1)}
          />
        ) : null}

        {yearAll && hasMore ? (
          <div className="flex justify-center pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="captain-touch h-11 text-sm sm:h-9 sm:text-xs"
              disabled={loadingMore || !nextCursor}
              onClick={() => void loadMoreYearTransactions()}
            >
              {loadingMore
                ? spend.transactionsLoadMoreLoading
                : spend.transactionsLoadMore}
            </Button>
          </div>
        ) : null}
      </section>

      <BudgetTransactionMiniSheet
        open={sheetOpen}
        mode={sheetMode}
        year={year}
        month={sheetMonth}
        transaction={activeRow}
        defaultAccountId={inboxArgs.accountId}
        budgetEntries={budgetEntries}
        onOpenChange={setSheetOpen}
        onSaved={mergeRow}
        onDeleted={removeRow}
        onDelete={requestDelete}
        onActualsChanged={inboxArgs.onEntriesChanged}
      />

      <BudgetBulkDeleteDialog
        t={tBulk}
        phase={bulk.phase}
        count={bulk.snapshot?.ids.length ?? 0}
        sumText={signed(bulk.snapshot?.summary.total ?? 0)}
        fromText={
          bulk.snapshot?.summary.firstDate
            ? formatDate(bulk.snapshot.summary.firstDate, formatLocale)
            : null
        }
        toText={
          bulk.snapshot?.summary.lastDate
            ? formatDate(bulk.snapshot.summary.lastDate, formatLocale)
            : null
        }
        accountNames={(bulk.snapshot?.summary.accountIds ?? []).map(
          (id) => accountNameById.get(id) ?? spend.accountFilterLabel,
        )}
        unassignedCount={bulk.snapshot?.summary.unassignedCount ?? 0}
        preview={bulk.snapshot?.preview ?? []}
        previewMore={bulk.snapshot?.previewMore ?? 0}
        progress={bulk.progress}
        result={bulk.result}
        finalFocus={selectToggleRef}
        onConfirm={bulk.confirmDelete}
        onRetry={bulk.retryRemaining}
        onClose={bulk.closeDialog}
      />

      <BudgetBulkMoveDialog
        t={tBulk}
        phase={bulkMove.phase}
        count={bulkMove.snapshot?.ids.length ?? 0}
        sumText={signed(bulkMove.snapshot?.summary.total ?? 0)}
        sourceNames={[
          ...(bulkMove.snapshot?.summary.accountIds ?? []).map(
            (id) => accountNameById.get(id) ?? spend.accountFilterLabel,
          ),
          ...((bulkMove.snapshot?.summary.unassignedCount ?? 0) > 0
            ? [
                tBulk("confirmNoAccount", {
                  count: bulkMove.snapshot?.summary.unassignedCount ?? 0,
                }),
              ]
            : []),
        ]}
        preview={bulkMove.snapshot?.preview ?? []}
        previewMore={bulkMove.snapshot?.previewMore ?? 0}
        accounts={bulkMove.accounts}
        accountsLoaded={bulkMove.accountsLoaded}
        targetId={bulkMove.targetId}
        message={bulkMove.message}
        finalFocus={selectToggleRef}
        onTargetChange={bulkMove.setTargetId}
        onConfirm={() => void bulkMove.confirm()}
        onBack={bulkMove.back}
        onClose={bulkMove.close}
      />

      <CaptainConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title={inboxCopy.deleteTitle}
        size="lg"
        description={
          confirmDelete ? (
            <BudgetDeleteLinePreview
              payee={confirmDelete.payee}
              fallbackName={categoryLabel(confirmDelete.category)}
              amount={flowActual(confirmDelete.amount, confirmDelete.flow)}
            />
          ) : null
        }
        confirmLabel={inboxCopy.deleteConfirm}
        cancelLabel={budgetCopy.form.cancel}
        variant="destructive"
        onConfirm={() => {
          if (confirmDelete) {
            void handleDelete(confirmDelete);
            setConfirmDelete(null);
          }
        }}
      />
    </>
  );
}
