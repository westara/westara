"use client";

import { Activity, ChevronDown, Eye, Radio, TrendingUp } from "lucide-react";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import { RadarGrokPathCallout } from "@/components/captain/intelligence/radar-grok-path-callout";
import { PlanUpgradeRescueCard } from "@/components/captain/plan-upgrade-rescue-card";
import { WatchlistDeepScanSheet } from "@/components/captain/watchlist-deep-scan-sheet";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ACCOUNT_FILTER_CHIPS_FIELDSET_CLASS } from "@/lib/captain/core/account-filter-chip-shared";
import { CAPTAIN_TOOLBAR_CONTROL_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import type {
  WatchlistListFilter,
  WatchlistListSort,
} from "@/lib/captain/radar/watchlist-list-shared";
import { cn } from "@/lib/utils";
import { useWatchlistPanel } from "./use-watchlist-panel";
import { WatchlistAddForm } from "./watchlist-add-form";
import { chipClass, type WatchlistPanelProps } from "./watchlist-panel-shared";
import { WatchlistTable } from "./watchlist-table";

export function WatchlistPanel({
  initialRows,
  captainName,
  xaiStatus,
}: WatchlistPanelProps) {
  const {
    copy,
    warCopy,
    formatLocale,
    rows,
    symbol,
    setSymbol,
    assetClass,
    setAssetClass,
    notes,
    setNotes,
    saving,
    setAddOpen,
    symbolInputRef,
    quotaRescue,
    setQuotaRescue,
    scanSymbols,
    scanOpen,
    setScanOpen,
    scanMode,
    scanPrefetchLoading,
    setScanPrefetchLoading,
    scanPrefetchResults,
    setScanPrefetchResults,
    selected,
    setSelected,
    momentumRefreshing,
    listFilter,
    setListFilter,
    listSort,
    setListSort,
    scanTimestamps,
    setScanTimestamps,
    filterCounts,
    displayedRows,
    addFormVisibleMobile,
    hasBatchExtras,
    applyScansToRows,
    openDeepScan,
    pulseBatch,
    selectVisible,
    refreshMomentum,
    toggleSelect,
    handleAdd,
    handleRemove,
  } = useWatchlistPanel({ initialRows });

  const filterOptions: {
    id: WatchlistListFilter;
    label: string;
    count: number;
  }[] = [
    { id: "all", label: copy.watchlist.filters.all, count: filterCounts.all },
    {
      id: "unscanned",
      label: copy.watchlist.filters.unscanned,
      count: filterCounts.unscanned,
    },
    {
      id: "stale",
      label: copy.watchlist.filters.stale,
      count: filterCounts.stale,
    },
    {
      id: "strong_mom",
      label: copy.watchlist.filters.strongMom,
      count: filterCounts.strong_mom,
    },
  ];

  const sortOptions: { id: WatchlistListSort; label: string }[] = [
    { id: "symbol", label: copy.watchlist.sort.symbol },
    { id: "momentum", label: copy.watchlist.sort.momentum },
    { id: "scan_age", label: copy.watchlist.sort.scanAge },
  ];

  return (
    <div className="space-y-5">
      {quotaRescue ? (
        <PlanUpgradeRescueCard
          panel={quotaRescue}
          variant="compact"
          onDismiss={() => setQuotaRescue(null)}
        />
      ) : null}

      <RadarGrokPathCallout
        xaiStatus={xaiStatus}
        copy={{
          title: copy.watchlist.grokPathTitle,
          planBody: copy.watchlist.grokPathPlan,
          setupBody: copy.watchlist.grokPathSetup,
          hubLabel: copy.watchlist.grokPathHub,
          plansLabel: copy.watchlist.grokPathPlans,
        }}
      />

      <WatchlistAddForm
        copy={copy}
        rows={rows}
        addFormVisibleMobile={addFormVisibleMobile}
        setAddOpen={setAddOpen}
        handleAdd={handleAdd}
        symbolInputRef={symbolInputRef}
        symbol={symbol}
        setSymbol={setSymbol}
        assetClass={assetClass}
        setAssetClass={setAssetClass}
        notes={notes}
        setNotes={setNotes}
        saving={saving}
      />

      {rows.length === 0 ? (
        <CaptainEmptyState
          className="radar-empty-state"
          icon={Eye}
          title={copy.watchlist.emptyTitle}
          description={copy.watchlist.emptyDescription}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={cn(
                "captain-touch gap-1.5 text-xs",
                CAPTAIN_TOOLBAR_CONTROL_CLASS,
              )}
              disabled={momentumRefreshing}
              onClick={() => void refreshMomentum()}
              aria-label={copy.watchlist.refreshMomentumAria}
            >
              <Activity
                className={cn(
                  "size-3.5",
                  momentumRefreshing && "animate-pulse",
                )}
                aria-hidden
              />
              <span className="hidden sm:inline">
                {momentumRefreshing
                  ? copy.watchlist.refreshMomentumRunning
                  : copy.watchlist.refreshMomentum}
              </span>
            </Button>

            {/* Primary batch CTA stays visible when unscanned exist */}
            {filterCounts.unscanned > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={cn(
                  "captain-touch gap-1.5 text-xs",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                )}
                onClick={() => pulseBatch("unscanned")}
                aria-label={copy.watchlist.pulseUnscannedAria}
              >
                <Radio className="size-3.5" aria-hidden />
                {copy.watchlist.pulseUnscanned}
                <span className="font-mono tabular-nums opacity-70">
                  {Math.min(filterCounts.unscanned, 3)}
                </span>
              </Button>
            ) : null}

            {/* Desktop secondary batch actions */}
            {filterCounts.stale > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={cn(
                  "hidden gap-1.5 text-xs md:inline-flex",
                  "captain-touch",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                )}
                onClick={() => pulseBatch("stale")}
                aria-label={copy.watchlist.pulseNeedsRefreshAria}
              >
                <Radio className="size-3.5" aria-hidden />
                {copy.watchlist.pulseNeedsRefresh}
                <span className="font-mono tabular-nums opacity-70">
                  {Math.min(filterCounts.stale, 3)}
                </span>
              </Button>
            ) : null}
            {displayedRows.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={cn(
                  "hidden gap-1.5 text-xs text-muted-foreground md:inline-flex",
                  "captain-touch",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                )}
                onClick={selectVisible}
                aria-label={copy.watchlist.selectVisibleAria}
              >
                {copy.watchlist.selectVisible}
              </Button>
            ) : null}

            {/* Mobile: secondary batch actions in overflow */}
            {hasBatchExtras ? (
              <div className="md:hidden">
                <DropdownMenu>
                  <DropdownMenuTrigger
                    type="button"
                    aria-label={copy.watchlist.batchActionsAria}
                    render={
                      <CaptainGhostOverflowButton>
                        <span className="sr-only">
                          {copy.watchlist.batchActions}
                        </span>
                      </CaptainGhostOverflowButton>
                    }
                  />
                  <DropdownMenuContent align="start" className="min-w-[12rem]">
                    <DropdownMenuGroup>
                      {filterCounts.stale > 0 ? (
                        <DropdownMenuItem onClick={() => pulseBatch("stale")}>
                          <Radio className="size-4 opacity-70" aria-hidden />
                          {copy.watchlist.pulseNeedsRefresh}
                          <span className="ml-auto font-mono text-xs tabular-nums opacity-70">
                            {Math.min(filterCounts.stale, 3)}
                          </span>
                        </DropdownMenuItem>
                      ) : null}
                      {displayedRows.length > 0 ? (
                        <DropdownMenuItem onClick={selectVisible}>
                          <ChevronDown
                            className="size-4 opacity-70"
                            aria-hidden
                          />
                          {copy.watchlist.selectVisible}
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : null}
          </div>

          {selected.length > 0 ? (
            <div
              className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-border/50 bg-card/90 px-3 py-2 shadow-sm backdrop-blur-sm supports-backdrop-filter:bg-card/80"
              role="status"
            >
              <span className="font-mono captain-type-meta text-muted-foreground">
                {copy.watchlist.shortlistCount(selected.length)}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={cn(
                  "captain-touch gap-1.5 text-xs",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                )}
                onClick={() => void openDeepScan(selected, "pulse")}
              >
                <Radio className="size-3.5" aria-hidden />
                {copy.watchlist.pulseShortlist}
              </Button>
              <Button
                variant="gold"
                type="button"
                size="sm"
                className={cn(
                  "captain-touch gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold text-xs",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                )}
                onClick={() => void openDeepScan(selected, "full")}
                aria-label={copy.watchlist.scanShortlistAria}
              >
                <TrendingUp className="size-3.5" aria-hidden />
                {copy.watchlist.scanShortlist}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={cn(
                  "captain-touch text-xs text-muted-foreground",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                )}
                onClick={() => setSelected([])}
              >
                {copy.watchlist.clearShortlist}
              </Button>
            </div>
          ) : null}

          <div className="space-y-2">
            <fieldset className={ACCOUNT_FILTER_CHIPS_FIELDSET_CLASS}>
              <legend className="sr-only">
                {copy.watchlist.filters.legend}
              </legend>
              {filterOptions.map((opt) => {
                const active = listFilter === opt.id;
                return (
                  <Button
                    key={opt.id}
                    type="button"
                    size="sm"
                    variant="ghost"
                    data-active={active ? "true" : undefined}
                    aria-pressed={active}
                    className={chipClass(active, "filter")}
                    onClick={() => setListFilter(opt.id)}
                  >
                    {opt.label}
                    <span
                      className={cn(
                        "ml-1 font-mono text-xs tabular-nums",
                        active
                          ? "text-muted-foreground/75"
                          : "text-muted-foreground/45",
                      )}
                    >
                      {opt.count}
                    </span>
                  </Button>
                );
              })}
            </fieldset>
            <fieldset className={ACCOUNT_FILTER_CHIPS_FIELDSET_CLASS}>
              <legend className="sr-only">{copy.watchlist.sort.legend}</legend>
              {sortOptions.map((opt) => {
                const active = listSort === opt.id;
                return (
                  <Button
                    key={opt.id}
                    type="button"
                    size="sm"
                    variant="ghost"
                    data-active={active ? "true" : undefined}
                    aria-pressed={active}
                    className={chipClass(active, "sort")}
                    onClick={() => setListSort(opt.id)}
                  >
                    {opt.label}
                  </Button>
                );
              })}
            </fieldset>
          </div>

          {displayedRows.length === 0 ? (
            <CaptainEmptyState
              variant="calm"
              className="radar-empty-state"
              title={copy.watchlist.filteredEmptyTitle}
            >
              <Button
                type="button"
                variant="outline"
                className={cn(
                  "captain-touch h-11 min-h-11",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                )}
                onClick={() => setListFilter("all")}
              >
                {copy.watchlist.filteredEmptyClear}
              </Button>
            </CaptainEmptyState>
          ) : (
            <WatchlistTable
              copy={copy}
              warCopy={warCopy}
              formatLocale={formatLocale}
              scanTimestamps={scanTimestamps}
              displayedRows={displayedRows}
              selected={selected}
              toggleSelect={toggleSelect}
              openDeepScan={openDeepScan}
              handleRemove={handleRemove}
            />
          )}
        </>
      )}

      <p className="captain-type-meta font-mono tabular-nums text-muted-foreground">
        {copy.watchlist.symbolCount(rows.length)}
        {listFilter !== "all" || listSort !== "symbol"
          ? ` · ${displayedRows.length}`
          : ""}
      </p>

      <WatchlistDeepScanSheet
        symbols={scanSymbols}
        open={scanOpen}
        onOpenChange={(next) => {
          setScanOpen(next);
          if (!next) {
            setScanPrefetchLoading(false);
            setScanPrefetchResults(null);
          }
        }}
        captainName={captainName}
        xaiStatus={xaiStatus}
        mode={scanMode}
        initialLoading={scanPrefetchLoading}
        initialResults={scanPrefetchResults}
        onScanCached={(sym, at) => {
          setScanTimestamps((prev) => ({ ...prev, [sym.toUpperCase()]: at }));
        }}
        onScansApplied={(results, scannedAt) => {
          applyScansToRows(results, scannedAt);
        }}
      />
    </div>
  );
}
