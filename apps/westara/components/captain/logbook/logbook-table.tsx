"use client";

import { FileSpreadsheet, Plus, ScrollText } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import {
  LogbookTableBulkDeleteDialog,
  LogbookTableBulkEditSheet,
  LogbookTableRestoreDialog,
} from "@/components/captain/logbook/logbook-table-dialogs";
import type { LogbookTableProps } from "@/components/captain/logbook/logbook-table-types";
import { useLogbookTableState } from "@/components/captain/logbook/use-logbook-table-state";
import { LogbookFilteredEmpty } from "@/components/captain/logbook-filtered-empty";
import { LogbookSummaryStrip } from "@/components/captain/logbook-summary-strip";
import { LogbookTableBulkBar } from "@/components/captain/logbook-table-bulk-bar";
import { LogbookTableDesktop } from "@/components/captain/logbook-table-desktop";
import { LogbookTableFooter } from "@/components/captain/logbook-table-footer";
import { LogbookTableMobileList } from "@/components/captain/logbook-table-mobile-list";
import { LogbookTableToolbar } from "@/components/captain/logbook-table-toolbar";
import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
  CAPTAIN_EMPTY_LINK_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { openQuickImportFilePicker } from "@/lib/captain/import/quick-import-shared";
import { buildLogbookGroupedMobileBlocks } from "@/lib/captain/reports/logbook-group-shared";
import { LOGBOOK_PAGE_SIZE_OPTIONS } from "@/lib/captain/reports/logbook-shared";

export function LogbookTable({
  initialList,
  filterAccounts,
  accountTransactionCounts,
  transactionYears,
  accountFilters = [],
  onAccountFiltersChange,
  yearFilters = [],
  onYearFiltersChange,
  typeFilters = [],
  onTypeFiltersChange,
  initialQuery = "",
  onQueryChange,
  onClearScopeFilters,
  listVersion,
  optimisticPatch = null,
  optimisticVersion = 0,
  onEditRow,
  onAddTransaction,
  onMutation,
  knownInstruments = [],
  onConfigureFeed,
  highlightTransactionId = null,
  hasPanelFiltersOnLoad = false,
  baseCurrency,
}: LogbookTableProps) {
  const logbookCopy = useLogbookCopy();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const instrumentBySymbol = useMemo(
    () =>
      new Map(
        knownInstruments.map((instrument) => [instrument.symbol, instrument]),
      ),
    [knownInstruments],
  );
  const {
    query,
    setQuery,
    search,
    debouncedQuery,
    isSearchPending,
    loading,
    filtersExpanded,
    toggleFiltersExpanded,
    panelActiveCount,
    hasActiveFilters,
    clearFilters,
    totalCount,
    exporting,
    restoring,
    exportLogbook,
    openRestorePicker,
    openBulkEditFiltered,
    selectMode,
    toggleSelectMode,
    logbookFilterSummary,
    setYearFiltersValue,
    accountChipOptions,
    setAccountFiltersValue,
    setTypeFiltersValue,
    groupByTicker,
    handleGroupByTickerChange,
    selectedIds,
    bulkDeleting,
    openBulkEditSelected,
    clearSelection,
    setBulkDeleteDialogOpen,
    bulkDeleteDialogOpen,
    handleBulkDelete,
    restoreInputRef,
    handleRestoreFile,
    restoreDialogOpen,
    setRestoreDialogOpen,
    setRestorePlan,
    setRestorePayload,
    restorePlan,
    confirmRestore,
    filterTotals,
    summaryExpanded,
    toggleSummaryExpanded,
    pageRows,
    enterSelectMode,
    toggleRow,
    setAccountFilterValue,
    showGroupedUi,
    symbolTotalsMap,
    priorSymbolCounts,
    sortBy,
    sortDesc,
    toggleSort,
    allPageSelected,
    somePageSelected,
    togglePageSelection,
    groupedSegments,
    rangeStart,
    rangeEnd,
    safePageIndex,
    pageCount,
    pageSize,
    setPageSize,
    goToFirstPage,
    goToPreviousPage,
    goToNextPage,
    goToLastPage,
    bulkEditOpen,
    bulkScope,
    setBulkScope,
    bulkSampleRows,
    bulkFilterSummary,
    listFilters,
    setBulkEditOpen,
    handleBulkIdentifiersApplied,
  } = useLogbookTableState({
    initialList,
    filterAccounts,
    accountTransactionCounts,
    accountFilters,
    onAccountFiltersChange,
    yearFilters,
    onYearFiltersChange,
    typeFilters,
    onTypeFiltersChange,
    initialQuery,
    onQueryChange,
    onClearScopeFilters,
    listVersion,
    optimisticPatch,
    optimisticVersion,
    onMutation,
    highlightTransactionId,
    hasPanelFiltersOnLoad,
    baseCurrency,
    logbookCopy,
    toastCaptainError,
    localizeError,
    formatLocale,
  });

  if (
    initialList.totalCount === 0 &&
    !debouncedQuery &&
    accountFilters.length === 0 &&
    yearFilters.length === 0 &&
    typeFilters.length === 0
  ) {
    return (
      <CaptainEmptyState
        icon={ScrollText}
        title={logbookCopy.empty.noTransactionsYet}
        description={logbookCopy.empty.description}
      >
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={<Link href="/import" />}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {logbookCopy.empty.importFromBroker}
        </Button>
        {onAddTransaction ? (
          <Button
            type="button"
            variant="outline"
            className={CAPTAIN_EMPTY_BTN_OUTLINE}
            onClick={onAddTransaction}
          >
            <Plus className="size-3.5" aria-hidden />
            {logbookCopy.empty.logTrade}
          </Button>
        ) : null}
        <Link href="/accounts" className={CAPTAIN_EMPTY_LINK_CLASS}>
          {logbookCopy.empty.manageAccounts}
        </Link>
      </CaptainEmptyState>
    );
  }

  return (
    <div className="space-y-3">
      <LogbookTableToolbar
        query={query}
        onQueryChange={setQuery}
        searchComposition={search.compositionProps}
        searchPending={isSearchPending || loading}
        filtersExpanded={filtersExpanded}
        onToggleFilters={toggleFiltersExpanded}
        panelActiveCount={panelActiveCount}
        onClearPanelFilters={hasActiveFilters ? clearFilters : undefined}
        totalCount={totalCount}
        loading={loading}
        exporting={exporting}
        restoring={restoring}
        hasActiveScopeFilters={hasActiveFilters}
        onExport={(scope, format) => void exportLogbook(scope, format)}
        onImportFile={openQuickImportFilePicker}
        onLogTradeManually={onAddTransaction}
        onRestoreJson={openRestorePicker}
        onBulkEditFiltered={openBulkEditFiltered}
        selectMode={selectMode}
        onToggleSelectMode={toggleSelectMode}
        filterSummary={logbookFilterSummary}
        transactionYears={transactionYears}
        yearFilters={yearFilters}
        onYearFiltersChange={setYearFiltersValue}
        accountOptions={accountChipOptions}
        accountFilters={accountFilters}
        onAccountFiltersChange={setAccountFiltersValue}
        typeFilters={typeFilters}
        onTypeFiltersChange={setTypeFiltersValue}
        groupByTicker={groupByTicker}
        onGroupByTickerChange={handleGroupByTickerChange}
      />

      {groupByTicker ? (
        <p className="text-xs text-muted-foreground">
          {logbookCopy.empty.groupedByTicker}
        </p>
      ) : null}

      <LogbookTableBulkBar
        selectedCount={selectedIds.size}
        bulkDeleting={bulkDeleting}
        onBulkEditSelected={openBulkEditSelected}
        onClearSelection={clearSelection}
        onRequestBulkDelete={() => setBulkDeleteDialogOpen(true)}
      />

      <LogbookTableBulkDeleteDialog
        bulkDeleteDialogOpen={bulkDeleteDialogOpen}
        setBulkDeleteDialogOpen={setBulkDeleteDialogOpen}
        logbookCopy={logbookCopy}
        selectedIds={selectedIds}
        formatLocale={formatLocale}
        bulkDeleting={bulkDeleting}
        handleBulkDelete={handleBulkDelete}
      />

      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        aria-hidden
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          void handleRestoreFile(file);
        }}
      />

      <LogbookTableRestoreDialog
        restoreDialogOpen={restoreDialogOpen}
        setRestoreDialogOpen={setRestoreDialogOpen}
        setRestorePlan={setRestorePlan}
        setRestorePayload={setRestorePayload}
        logbookCopy={logbookCopy}
        restorePlan={restorePlan}
        formatLocale={formatLocale}
        restoring={restoring}
        confirmRestore={confirmRestore}
      />

      {totalCount > 0 ? (
        <LogbookSummaryStrip
          totalCount={totalCount}
          filterTotals={filterTotals}
          loading={loading}
          expanded={summaryExpanded}
          onToggle={toggleSummaryExpanded}
          yearFilterActive={yearFilters.length > 0}
          typeFilterActive={typeFilters.length > 0}
        />
      ) : null}

      {totalCount === 0 ? (
        <LogbookFilteredEmpty
          accountFilters={accountFilters}
          filterAccounts={filterAccounts}
          hasActiveFilters={hasActiveFilters}
          onAddTransaction={onAddTransaction}
          onClearFilters={hasActiveFilters ? clearFilters : undefined}
        />
      ) : (
        <>
          <LogbookTableMobileList
            pageRows={pageRows}
            selectedIds={selectedIds}
            selectMode={selectMode}
            onEnterSelectMode={enterSelectMode}
            loading={loading}
            instrumentBySymbol={instrumentBySymbol}
            onConfigureFeed={onConfigureFeed}
            onEditRow={onEditRow}
            onToggleRow={toggleRow}
            onAccountFilter={setAccountFilterValue}
            accountFilters={accountFilters}
            filterAccounts={filterAccounts}
            hasActiveFilters={hasActiveFilters}
            onAddTransaction={onAddTransaction}
            onClearFilters={hasActiveFilters ? clearFilters : undefined}
            highlightTransactionId={highlightTransactionId}
            baseCurrency={baseCurrency}
            groupByTicker={showGroupedUi}
            groupedBlocks={
              showGroupedUi
                ? buildLogbookGroupedMobileBlocks(pageRows, symbolTotalsMap, {
                    priorSymbolCounts,
                  })
                : []
            }
          />

          <LogbookTableDesktop
            pageRows={pageRows}
            selectedIds={selectedIds}
            loading={loading}
            sortBy={sortBy}
            sortDesc={sortDesc}
            onToggleSort={toggleSort}
            allPageSelected={allPageSelected}
            somePageSelected={somePageSelected}
            onTogglePageSelection={togglePageSelection}
            instrumentBySymbol={instrumentBySymbol}
            onConfigureFeed={onConfigureFeed}
            onEditRow={onEditRow}
            onToggleRow={toggleRow}
            onAccountFilter={setAccountFilterValue}
            totalCount={totalCount}
            filterTotals={filterTotals}
            hideFooter={summaryExpanded}
            highlightTransactionId={highlightTransactionId}
            baseCurrency={baseCurrency}
            groupByTicker={showGroupedUi}
            groupedSegments={groupedSegments}
          />

          <LogbookTableFooter
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            totalCount={totalCount}
            pageIndex={safePageIndex}
            pageCount={pageCount}
            pageSize={pageSize}
            pageSizeOptions={LOGBOOK_PAGE_SIZE_OPTIONS}
            loading={loading}
            onPageSizeChange={setPageSize}
            onFirst={goToFirstPage}
            onPrevious={goToPreviousPage}
            onNext={goToNextPage}
            onLast={goToLastPage}
          />
        </>
      )}

      <LogbookTableBulkEditSheet
        bulkEditOpen={bulkEditOpen}
        bulkScope={bulkScope}
        setBulkScope={setBulkScope}
        selectedIds={selectedIds}
        totalCount={totalCount}
        bulkSampleRows={bulkSampleRows}
        filterAccounts={filterAccounts}
        bulkFilterSummary={bulkFilterSummary}
        listFilters={listFilters}
        setBulkEditOpen={setBulkEditOpen}
        handleBulkIdentifiersApplied={handleBulkIdentifiersApplied}
      />
    </div>
  );
}
