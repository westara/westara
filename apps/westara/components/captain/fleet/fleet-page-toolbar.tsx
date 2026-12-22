"use client";

import { ChevronDown, Columns3, Loader2, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import {
  CaptainFilterSearch,
  CaptainFiltersTriggerLabel,
  captainFiltersTriggerClass,
  useCaptainFiltersTriggerAria,
} from "@/components/captain/captain-filter-bar";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import { PageOverflowPortal } from "@/components/captain/captain-header-action-slot";
import { FleetAccountFilterChips } from "@/components/captain/fleet-account-filter-chips";
import { FleetFilterSummaryLine } from "@/components/captain/fleet-filter-collapsible";
import { MultiFilterPopover } from "@/components/captain/multi-filter-popover";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import type { CaptainSearchCompositionProps } from "@/hooks/use-captain-search-query";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import {
  useFleetColumnPreset,
  usePnlVisualBarsEnabled,
} from "@/hooks/use-session-preferences";
import {
  CaptainExportIcon,
  CaptainImportIcon,
} from "@/lib/captain/core/transfer-icons-shared";
import {
  CAPTAIN_FILTER_CHIP_ACTIVE_CLASS,
  CAPTAIN_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import {
  FLEET_ASSET_CLASS_OPTIONS,
  type FleetAssetClassFilter,
  type FleetFilterSummary,
  fleetAccountFilterUsesPopover,
  showFleetNeedsFeedFilterChip,
  showFleetPreciousMetalFilterChip,
  visibleFleetAccountFilterOptions,
} from "@/lib/captain/fleet/fleet-filter-collapsible-shared";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import { FLEET_COLUMN_PRESET_KEYS } from "@/lib/captain/fleet/fleet-table-shared";
import { openQuickImportSheet } from "@/lib/captain/import/quick-import-shared";
import { cn } from "@/lib/utils";

const ROW_BUTTON_CLASS =
  "captain-button inline-flex h-11 min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm font-medium sm:h-10 sm:min-h-10";

const MENU_ACTION_CLASS =
  "flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-muted/60 disabled:opacity-60 md:min-h-0 md:py-2";

type FleetPageToolbarProps = {
  search: string;
  onSearchChange: (query: string) => void;
  searchComposition?: CaptainSearchCompositionProps;
  accounts: FleetAccount[];
  accountFilters: string[];
  onAccountFiltersChange: (accountIds: string[]) => void;
  accountCounts: Map<string, number>;
  totalPositionCount: number;
  assetClassFilter: FleetAssetClassFilter;
  onAssetClassFilterChange: (value: FleetAssetClassFilter) => void;
  needsFeedFilter: boolean;
  onNeedsFeedFilterChange: (value: boolean) => void;
  needsFeedCount: number;
  preciousMetalFilter: boolean;
  onPreciousMetalFilterChange: (value: boolean) => void;
  preciousMetalCount: number;
  showEquitiesFilters: boolean;
  /** Column preset — equities sleeve on a wide screen. */
  showColumnPreset?: boolean;
  /** Asset-class chips. Only on the Investments tab, so the tab and the chips never overlap. */
  showAssetClassFilter?: boolean;
  onExportCsv?: () => void;
  onExportPdf?: () => void;
  onLogTradeManually?: () => void;
  onOpenStatement?: () => void;
  exportingPdf?: boolean;
  filterSummary: FleetFilterSummary;
  onClearScopeFilters?: () => void;
  className?: string;
};

export function FleetPageToolbar({
  search,
  onSearchChange,
  searchComposition,
  accounts,
  accountFilters,
  onAccountFiltersChange,
  accountCounts,
  totalPositionCount,
  assetClassFilter,
  onAssetClassFilterChange,
  needsFeedFilter,
  onNeedsFeedFilterChange,
  needsFeedCount,
  preciousMetalFilter,
  onPreciousMetalFilterChange,
  preciousMetalCount,
  showEquitiesFilters,
  showColumnPreset = false,
  showAssetClassFilter = false,
  onExportCsv,
  onExportPdf,
  onLogTradeManually,
  onOpenStatement,
  exportingPdf = false,
  filterSummary,
  onClearScopeFilters,
  className,
}: FleetPageToolbarProps) {
  const fleetCopy = useFleetCopy();
  const accountDisplayName = useAccountDisplayName();
  const tFilters = useTranslations("common.filters");
  const tFleet = useTranslations("fleet");
  const [columnPreset, setColumnPreset] = useFleetColumnPreset();
  const [pnlBarsEnabled, setPnlBarsEnabled] = usePnlVisualBarsEnabled();
  const scopeFilterCount =
    (accountFilters.length > 0 ? 1 : 0) +
    (showEquitiesFilters && assetClassFilter !== "all" ? 1 : 0) +
    (showEquitiesFilters && needsFeedFilter ? 1 : 0) +
    (showEquitiesFilters && preciousMetalFilter ? 1 : 0);

  const accountOptions = useMemo(
    () =>
      accounts.map((account) => ({
        id: account.id,
        name: accountDisplayName(account.name),
        color: account.color,
        accountType: account.accountType,
        count: accountCounts.get(account.id) ?? 0,
      })),
    [accountCounts, accountDisplayName, accounts],
  );
  const visibleAccounts = useMemo(
    () => visibleFleetAccountFilterOptions(accountOptions, accountFilters),
    [accountOptions, accountFilters],
  );
  const useAccountPopover = fleetAccountFilterUsesPopover(
    visibleAccounts.length,
  );
  const accountTriggerLabel = useMemo(
    () =>
      fleetCopy.formatAccountSelectionLabel(
        accountFilters
          .map(
            (id) => accountOptions.find((account) => account.id === id)?.name,
          )
          .filter((name): name is string => Boolean(name)),
      ),
    [accountFilters, accountOptions, fleetCopy],
  );

  const scopeSummary = {
    ...filterSummary,
    viewLabel: undefined,
    query: undefined,
  };
  const showSummary = scopeFilterCount > 0;
  const busy = exportingPdf;

  const filtersTriggerAria = useCaptainFiltersTriggerAria(scopeFilterCount);

  return (
    <div className={cn("fleet-page-toolbar space-y-2", className)}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <CaptainFilterSearch
            id="fleet-search"
            label={fleetCopy.toolbar.searchLabel}
            placeholder={fleetCopy.toolbar.searchPlaceholder}
            value={search}
            onValueChange={onSearchChange}
            clearAria={fleetCopy.toolbar.clearSearchAria}
            inputProps={{ name: "fleet-search", ...searchComposition }}
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {showEquitiesFilters &&
          showFleetNeedsFeedFilterChip(needsFeedFilter, needsFeedCount) ? (
            <button
              type="button"
              data-testid="fleet-unpriced-chip"
              aria-pressed={needsFeedFilter}
              className={cn(
                ROW_BUTTON_CLASS,
                "border border-amber-500/35 bg-amber-500/8 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                needsFeedFilter && "ring-1 ring-inset ring-amber-500/40",
              )}
              onClick={() => onNeedsFeedFilterChange(!needsFeedFilter)}
            >
              {fleetCopy.toolbar.needsFeedFilter(needsFeedCount)}
            </button>
          ) : null}
          <Popover>
            <PopoverTrigger
              type="button"
              data-testid="fleet-filter-button"
              aria-label={filtersTriggerAria}
              className={captainFiltersTriggerClass(scopeFilterCount)}
            >
              <CaptainFiltersTriggerLabel activeCount={scopeFilterCount} />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="flex max-h-[min(32rem,70vh)] w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-4 overflow-y-auto p-3"
            >
              {visibleAccounts.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">
                    {fleetCopy.toolbar.sections.account}
                  </p>
                  {useAccountPopover ? (
                    <MultiFilterPopover
                      ariaLabel={tFilters("filterByAccount")}
                      triggerLabel={accountTriggerLabel}
                      selected={accountFilters}
                      onChange={onAccountFiltersChange}
                      className="w-full min-w-0"
                      options={visibleAccounts.map((account) => ({
                        value: account.id,
                        label: account.name,
                        count: account.count,
                        leading: (
                          <AccountTypeGlyph type={account.accountType} />
                        ),
                      }))}
                    />
                  ) : (
                    <FleetAccountFilterChips
                      accounts={visibleAccounts}
                      selected={accountFilters}
                      onChange={onAccountFiltersChange}
                      totalCount={totalPositionCount}
                    />
                  )}
                </div>
              ) : null}

              {showEquitiesFilters &&
              (showAssetClassFilter ||
                showFleetPreciousMetalFilterChip(
                  preciousMetalFilter,
                  preciousMetalCount,
                )) ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">
                    {fleetCopy.toolbar.sections.assetClass}
                  </p>
                  <fieldset className="flex flex-wrap gap-1 border-0 p-0">
                    <legend className="sr-only">
                      {fleetCopy.toolbar.filterAssetClassLegend}
                    </legend>
                    {(showAssetClassFilter
                      ? FLEET_ASSET_CLASS_OPTIONS
                      : []
                    ).map((opt) => (
                      <Button
                        key={opt.value}
                        type="button"
                        variant={
                          assetClassFilter === opt.value ? "secondary" : "ghost"
                        }
                        size="sm"
                        aria-pressed={assetClassFilter === opt.value}
                        className={cn(
                          "captain-filter-chip shrink-0 rounded-full",
                          assetClassFilter === opt.value
                            ? CAPTAIN_FILTER_CHIP_ACTIVE_CLASS
                            : CAPTAIN_FILTER_CHIP_IDLE_CLASS,
                        )}
                        onClick={() => onAssetClassFilterChange(opt.value)}
                      >
                        {fleetCopy.assetClassFilterLabel(opt.value)}
                      </Button>
                    ))}
                    {showFleetPreciousMetalFilterChip(
                      preciousMetalFilter,
                      preciousMetalCount,
                    ) ? (
                      <Button
                        type="button"
                        variant={preciousMetalFilter ? "secondary" : "ghost"}
                        size="sm"
                        aria-pressed={preciousMetalFilter}
                        className={cn(
                          "captain-filter-chip shrink-0 rounded-full",
                          preciousMetalFilter
                            ? CAPTAIN_FILTER_CHIP_ACTIVE_CLASS
                            : CAPTAIN_FILTER_CHIP_IDLE_CLASS,
                        )}
                        onClick={() =>
                          onPreciousMetalFilterChange(!preciousMetalFilter)
                        }
                      >
                        {fleetCopy.preciousMetal.filter}
                      </Button>
                    ) : null}
                  </fieldset>
                </div>
              ) : null}

              {scopeFilterCount > 0 && onClearScopeFilters ? (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center self-start text-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline md:min-h-0"
                  onClick={onClearScopeFilters}
                >
                  {tFilters("clear")}
                </button>
              ) : null}
            </PopoverContent>
          </Popover>

          {showColumnPreset ? (
            <Popover>
              <PopoverTrigger
                type="button"
                data-testid="fleet-columns-button"
                aria-label={fleetCopy.toolbar.columnPresetAria}
                className={cn(
                  captainFiltersTriggerClass(0),
                  "hidden md:inline-flex",
                )}
              >
                <Columns3 className="size-4 shrink-0 opacity-70" aria-hidden />
                <span>{fleetCopy.toolbar.columnsMenu}</span>
                <ChevronDown
                  className="size-3.5 shrink-0 opacity-60"
                  aria-hidden
                />
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[19rem] space-y-3 p-3">
                <fieldset
                  className="flex gap-0.5 rounded-lg border-0 bg-muted/40 p-0.5"
                  data-testid="fleet-column-presets"
                >
                  <legend className="sr-only">
                    {fleetCopy.toolbar.columnPresetAria}
                  </legend>
                  {FLEET_COLUMN_PRESET_KEYS.map((preset) => {
                    const selected = columnPreset === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={selected}
                        data-testid={`fleet-column-preset-${preset}`}
                        className={cn(
                          "captain-focus-ring min-h-9 flex-1 whitespace-nowrap rounded-md px-2 text-xs font-medium transition-colors",
                          selected
                            ? "bg-background text-foreground shadow-sm dark:bg-[var(--surface-2)]"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => setColumnPreset(preset)}
                      >
                        {fleetCopy.presetLabel(preset)}
                      </button>
                    );
                  })}
                </fieldset>
                <label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 px-0.5 text-sm">
                  <span>{fleetCopy.toolbar.pnlVisualBars}</span>
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--captain-gold)]"
                    checked={pnlBarsEnabled}
                    onChange={(event) =>
                      setPnlBarsEnabled(event.target.checked)
                    }
                  />
                </label>
              </PopoverContent>
            </Popover>
          ) : null}
        </div>
      </div>

      <PageOverflowPortal>
        <Popover>
          <PopoverTrigger
            type="button"
            data-testid="fleet-row-more"
            aria-label={fleetCopy.toolbar.tableOptionsAria}
            disabled={exportingPdf}
            render={<CaptainGhostOverflowButton busy={exportingPdf} />}
          />
          <PopoverContent
            align="end"
            className="flex max-h-[min(32rem,70vh)] w-[min(18rem,calc(100vw-1.5rem))] flex-col gap-4 overflow-y-auto p-3"
          >
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="px-1 text-sm font-medium text-muted-foreground">
                  {fleetCopy.toolbar.enterMenu}
                </p>
                <button
                  type="button"
                  data-testid="fleet-import-button"
                  className={MENU_ACTION_CLASS}
                  onClick={() => openQuickImportSheet()}
                >
                  <CaptainImportIcon
                    className="size-4 shrink-0 opacity-70"
                    aria-hidden
                  />
                  <span>{fleetCopy.toolbar.import}</span>
                </button>
                {onOpenStatement ? (
                  <button
                    type="button"
                    data-testid="fleet-statement-open"
                    className={MENU_ACTION_CLASS}
                    onClick={onOpenStatement}
                  >
                    <Plus className="size-4 shrink-0 opacity-70" aria-hidden />
                    <span>{tFleet("statement.menu")}</span>
                  </button>
                ) : null}
                {onLogTradeManually ? (
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="fleet-log-trade-manually"
                    className={MENU_ACTION_CLASS}
                    onClick={onLogTradeManually}
                  >
                    <Plus className="size-4 shrink-0 opacity-70" aria-hidden />
                    <span>{fleetCopy.toolbar.logTradeManually}</span>
                  </button>
                ) : null}
              </div>
              {onExportCsv || onExportPdf ? (
                <div className="space-y-1 border-t border-border/60 pt-3">
                  <p className="px-1 text-sm font-medium text-muted-foreground">
                    {fleetCopy.toolbar.downloadMenu}
                  </p>
                  {onExportCsv ? (
                    <button
                      type="button"
                      disabled={busy}
                      data-testid="fleet-export-csv"
                      className={MENU_ACTION_CLASS}
                      onClick={onExportCsv}
                    >
                      <CaptainExportIcon
                        className="size-4 shrink-0 opacity-70"
                        aria-hidden
                      />
                      <span>{fleetCopy.export.csv}</span>
                    </button>
                  ) : null}
                  {onExportPdf ? (
                    <button
                      type="button"
                      disabled={busy}
                      data-testid="fleet-export-pdf"
                      className={MENU_ACTION_CLASS}
                      onClick={onExportPdf}
                    >
                      {busy ? (
                        <Loader2
                          className="size-4 shrink-0 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <CaptainExportIcon
                          className="size-4 shrink-0 opacity-70"
                          aria-hidden
                        />
                      )}
                      <span>
                        {busy
                          ? fleetCopy.export.pdfPreparing
                          : fleetCopy.export.pdfReport}
                      </span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </PopoverContent>
        </Popover>
      </PageOverflowPortal>

      {showSummary ? <FleetFilterSummaryLine summary={scopeSummary} /> : null}
    </div>
  );
}
