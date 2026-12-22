"use client";

import {
  FileJson,
  FileSpreadsheet,
  ListChecks,
  Pencil,
  Plus,
} from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import { CaptainFilterSearch } from "@/components/captain/captain-filter-bar";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import { PageOverflowPortal } from "@/components/captain/captain-header-action-slot";
import {
  type LogbookFilterSummary,
  LogbookFilterSummaryLine,
  LogbookFiltersPanel,
  LogbookFiltersToggle,
} from "@/components/captain/logbook-filter-collapsible";
import { MultiFilterPopover } from "@/components/captain/multi-filter-popover";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CaptainSearchCompositionProps } from "@/hooks/use-captain-search-query";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import {
  CaptainExportIcon,
  CaptainImportIcon,
} from "@/lib/captain/core/transfer-icons-shared";
import { CAPTAIN_HEADER_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import type { LogbookExportFormat } from "@/lib/captain/reports/logbook-export-shared";
import {
  LOGBOOK_MAX_SEARCH_LENGTH,
  type LogbookYearOption,
} from "@/lib/captain/reports/logbook-shared";
import { cn } from "@/lib/utils";

type LogbookAccountOption = {
  id: string;
  name: string;
  color: string | null;
  accountType?: string | null;
  count: number;
};

type LogbookTableToolbarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  searchComposition?: CaptainSearchCompositionProps;
  /** Quiet glyph only. The field stays editable. */
  searchPending?: boolean;
  filtersExpanded: boolean;
  onToggleFilters: () => void;
  panelActiveCount: number;
  onClearPanelFilters?: () => void;
  totalCount: number;
  loading: boolean;
  exporting?: boolean;
  restoring?: boolean;
  /** When true, show “Export matching” in addition to full backup. */
  hasActiveScopeFilters?: boolean;
  onExport: (scope: "matching" | "all", format: LogbookExportFormat) => void;
  onImportFile: () => void;
  /** Rare path — manual single trade (import remains primary). */
  onLogTradeManually?: () => void;
  onRestoreJson: () => void;
  onBulkEditFiltered: () => void;
  /** Phone list hides checkboxes until this mode is on. */
  selectMode?: boolean;
  onToggleSelectMode?: () => void;
  filterSummary: LogbookFilterSummary;
  transactionYears: LogbookYearOption[];
  yearFilters: number[];
  onYearFiltersChange: (years: number[]) => void;
  accountOptions: LogbookAccountOption[];
  accountFilters: string[];
  onAccountFiltersChange: (accountIds: string[]) => void;
  typeFilters: string[];
  onTypeFiltersChange: (types: string[]) => void;
  groupByTicker: boolean;
  onGroupByTickerChange: (groupByTicker: boolean) => void;
};

export function LogbookTableToolbar({
  query,
  onQueryChange,
  searchComposition,
  searchPending = false,
  filtersExpanded,
  onToggleFilters,
  panelActiveCount,
  onClearPanelFilters,
  totalCount,
  loading,
  exporting = false,
  restoring = false,
  hasActiveScopeFilters = false,
  onExport,
  onImportFile,
  onLogTradeManually,
  onRestoreJson,
  onBulkEditFiltered,
  selectMode = false,
  onToggleSelectMode,
  filterSummary,
  transactionYears,
  yearFilters,
  onYearFiltersChange,
  accountOptions,
  accountFilters,
  onAccountFiltersChange,
  typeFilters,
  onTypeFiltersChange,
  groupByTicker,
  onGroupByTickerChange,
}: LogbookTableToolbarProps) {
  const logbookCopy = useLogbookCopy();

  const accountTriggerLabel = useMemo(
    () =>
      logbookCopy.formatAccountSelectionLabel(
        accountFilters
          .map(
            (id) => accountOptions.find((account) => account.id === id)?.name,
          )
          .filter((name): name is string => Boolean(name)),
      ),
    [accountFilters, accountOptions, logbookCopy],
  );

  const yearTriggerLabel = useMemo(
    () => logbookCopy.formatYearRangeLabel(yearFilters),
    [logbookCopy, yearFilters],
  );

  const typeTriggerLabel = useMemo(
    () =>
      logbookCopy.formatAccountSelectionLabel(
        typeFilters.map((type) => logbookCopy.typeFilterLabel(type)),
        logbookCopy.allTypesLabel,
        2,
      ),
    [logbookCopy, typeFilters],
  );

  const yearSelected = useMemo(() => yearFilters.map(String), [yearFilters]);

  const showYearFilter = transactionYears.length > 0;
  const showAccountFilter = accountOptions.length > 0;
  const scopeColumnCount =
    (showYearFilter ? 1 : 0) + (showAccountFilter ? 1 : 0) + 1;

  const busy = loading || exporting || restoring;

  function formatItems(
    scope: "matching" | "all",
    disabled: boolean,
  ): ReactNode {
    return (
      <>
        <DropdownMenuItem
          disabled={disabled}
          onClick={() => onExport(scope, "csv")}
        >
          <FileSpreadsheet className="size-4 opacity-70" aria-hidden />
          {logbookCopy.toolbar.exportFormatCsv}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={disabled}
          onClick={() => onExport(scope, "json")}
        >
          <FileJson className="size-4 opacity-70" aria-hidden />
          {logbookCopy.toolbar.exportFormatJson}
        </DropdownMenuItem>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-[10rem]">
          <CaptainFilterSearch
            id="logbook-search"
            label={logbookCopy.toolbar.searchAria}
            placeholder={logbookCopy.toolbar.searchPlaceholder}
            value={query}
            onValueChange={onQueryChange}
            clearAria={logbookCopy.toolbar.clearSearchAria}
            pending={searchPending}
            inputProps={{
              maxLength: LOGBOOK_MAX_SEARCH_LENGTH,
              ...searchComposition,
            }}
          />
        </div>
        <LogbookFiltersToggle
          expanded={filtersExpanded}
          onToggle={onToggleFilters}
          panelActiveCount={panelActiveCount}
          onClearPanelFilters={onClearPanelFilters}
        />
      </div>

      <PageOverflowPortal>
        {/* Import is the page's capture action, visible like Spend's header
            Import; it replaced the floating button over the Value column. */}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={CAPTAIN_HEADER_ACTION_CLASS}
            onClick={onImportFile}
            data-testid="logbook-import"
            aria-label={logbookCopy.toolbar.importFile}
            title={logbookCopy.toolbar.importFile}
          >
            <CaptainImportIcon className="size-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline">
              {logbookCopy.toolbar.importButton}
            </span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              type="button"
              aria-label={logbookCopy.toolbar.optionsAria}
              render={<CaptainGhostOverflowButton />}
            />
            <DropdownMenuContent
              align="end"
              className="min-w-[14rem] max-w-[min(18rem,calc(100vw-1.5rem))]"
            >
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {logbookCopy.toolbar.actions}
                </DropdownMenuLabel>
                {onToggleSelectMode ? (
                  <DropdownMenuItem
                    onClick={onToggleSelectMode}
                    data-testid="logbook-select-rows"
                    className="items-start gap-2 py-2 md:hidden"
                  >
                    <ListChecks
                      className="mt-0.5 size-3.5 shrink-0 opacity-70"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                      {selectMode
                        ? logbookCopy.toolbar.doneSelecting
                        : logbookCopy.toolbar.selectRows}
                    </span>
                  </DropdownMenuItem>
                ) : null}
                {onLogTradeManually ? (
                  <DropdownMenuItem
                    onClick={onLogTradeManually}
                    data-testid="logbook-log-trade-manually"
                    className="items-start gap-2 py-2"
                  >
                    <Plus
                      className="mt-0.5 size-3.5 shrink-0 opacity-70"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                      {logbookCopy.toolbar.logTradeManually}
                    </span>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onClick={onRestoreJson}
                  disabled={busy}
                  className="items-start gap-2 py-2"
                >
                  <FileJson
                    className="mt-0.5 size-3.5 shrink-0 opacity-70"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                    {logbookCopy.toolbar.restoreJson}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {hasActiveScopeFilters ? (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger
                      disabled={!totalCount || busy}
                      className="items-start gap-2 py-2"
                    >
                      <CaptainExportIcon
                        className="mt-0.5 size-3.5 shrink-0 opacity-70"
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                        {logbookCopy.toolbar.exportMatching}
                      </span>
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="min-w-[11rem]">
                      {formatItems("matching", !totalCount || busy)}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                ) : null}
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger
                    disabled={busy}
                    className="items-start gap-2 py-2"
                  >
                    <CaptainExportIcon
                      className="mt-0.5 size-3.5 shrink-0 opacity-70"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                      {logbookCopy.toolbar.exportAll}
                    </span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="min-w-[11rem]">
                    {formatItems("all", busy)}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onBulkEditFiltered}
                  disabled={!totalCount || busy}
                  className="items-start gap-2 py-2"
                >
                  <Pencil
                    className="mt-0.5 size-3.5 shrink-0 opacity-70"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                    {logbookCopy.toolbar.editAllMatching}
                  </span>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </PageOverflowPortal>

      {!filtersExpanded ? (
        <LogbookFilterSummaryLine summary={filterSummary} />
      ) : null}

      <LogbookFiltersPanel expanded={filtersExpanded}>
        <div className="space-y-2">
          <div
            className={cn(
              "grid gap-2",
              scopeColumnCount >= 3 && "sm:grid-cols-3",
              scopeColumnCount === 2 && "sm:grid-cols-2",
            )}
          >
            {showYearFilter ? (
              <MultiFilterPopover
                ariaLabel={logbookCopy.toolbar.filterByYear}
                triggerLabel={yearTriggerLabel}
                selected={yearSelected}
                onChange={(next) =>
                  onYearFiltersChange(
                    next.map((entry) => Number(entry)).filter(Number.isInteger),
                  )
                }
                className="w-full min-w-0"
                options={transactionYears.map((entry) => ({
                  value: String(entry.year),
                  label: String(entry.year),
                  count: entry.count,
                }))}
              />
            ) : null}
            {showAccountFilter ? (
              <MultiFilterPopover
                ariaLabel={logbookCopy.toolbar.filterByAccount}
                triggerLabel={accountTriggerLabel}
                selected={accountFilters}
                onChange={onAccountFiltersChange}
                className="w-full min-w-0"
                options={accountOptions.map((account) => ({
                  value: account.id,
                  label: logbookCopy.accountDisplayName(account.name),
                  count: account.count,
                  leading: <AccountTypeGlyph type={account.accountType} />,
                }))}
              />
            ) : null}
            <MultiFilterPopover
              ariaLabel={logbookCopy.toolbar.filterByType}
              triggerLabel={typeTriggerLabel}
              selected={typeFilters}
              onChange={onTypeFiltersChange}
              className="w-full min-w-0"
              options={logbookCopy.scopedTypeFilterOptions}
            />
          </div>

          <fieldset
            aria-label={logbookCopy.toolbar.rowLayoutAria}
            className={cn(
              "relative inline-flex min-w-0 w-full max-w-md items-center rounded-full",
              "border border-border/55 bg-muted/20 p-0.5",
              "shadow-[inset_0_1px_2px_var(--foreground-4)]",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-full",
                "bg-gradient-to-b from-[var(--captain-gold)]/25 to-[var(--captain-gold)]/10",
                "transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
                groupByTicker && "translate-x-full",
              )}
            />
            <button
              type="button"
              className={cn(
                "relative z-10 captain-touch h-11 min-w-0 flex-1 rounded-full px-3 text-sm font-medium transition-colors md:h-9 md:min-h-9",
                !groupByTicker
                  ? "text-foreground"
                  : "text-foreground/70 hover:text-foreground",
              )}
              aria-pressed={!groupByTicker}
              onClick={() => onGroupByTickerChange(false)}
            >
              {logbookCopy.toolbar.chronological}
            </button>
            <button
              type="button"
              className={cn(
                "relative z-10 captain-touch h-11 min-w-0 flex-1 rounded-full px-3 text-sm font-medium transition-colors md:h-9 md:min-h-9",
                groupByTicker
                  ? "text-foreground"
                  : "text-foreground/70 hover:text-foreground",
              )}
              aria-pressed={groupByTicker}
              onClick={() => onGroupByTickerChange(true)}
            >
              {logbookCopy.toolbar.byTicker}
            </button>
          </fieldset>
        </div>
      </LogbookFiltersPanel>
    </>
  );
}
