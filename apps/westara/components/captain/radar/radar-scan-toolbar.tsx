"use client";

import { Radar } from "lucide-react";
import type { ReactNode } from "react";
import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import { CaptainFilterSearch } from "@/components/captain/captain-filter-bar";
import {
  FilterSection,
  LogbookFiltersToggle,
} from "@/components/captain/logbook-filter-collapsible";
import { RadarHistoryRefreshLink } from "@/components/captain/radar-history-refresh-link";
import { Button } from "@/components/ui/button";
import type { CaptainSearchCompositionProps } from "@/hooks/use-captain-search-query";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useRadarCopy } from "@/hooks/use-radar-copy";
import { RADAR_ASSET_CLASS_OPTIONS } from "@/lib/captain/core/asset-class-shared";
import { CaptainExportIcon } from "@/lib/captain/core/transfer-icons-shared";
import {
  CAPTAIN_STATUS_NEGATIVE,
  CAPTAIN_STATUS_NEUTRAL,
  CAPTAIN_STATUS_POSITIVE,
} from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

export { RADAR_ASSET_CLASS_OPTIONS } from "@/lib/captain/core/asset-class-shared";

type RadarAccount = {
  id: string;
  name: string;
  color: string | null;
  accountType?: string | null;
};

type RadarScanToolbarProps = {
  search: string;
  onSearchChange: (value: string) => void;
  searchComposition?: CaptainSearchCompositionProps;
  accountFilter: string;
  onAccountFilterChange: (value: string) => void;
  assetClassFilter: string;
  onAssetClassFilterChange: (value: string) => void;
  signalFilter: string;
  onSignalFilterChange: (value: string) => void;
  accounts: RadarAccount[];
  filteredCount: number;
  totalCount: number;
  pendingCount?: number;
  avgScore?: number | null;
  lastScanAt?: string | null;
  filtersExpanded: boolean;
  onToggleFilters: () => void;
  panelActiveCount: number;
  onClearPanelFilters: () => void;
  filterSummary?: string | null;
  scanning: boolean;
  onScan: () => void;
  onExportCsv: () => void;
  exportDisabled: boolean;
  canScan: boolean;
};

export function RadarScanToolbar({
  search,
  onSearchChange,
  searchComposition,
  accountFilter,
  onAccountFilterChange,
  assetClassFilter,
  onAssetClassFilterChange,
  signalFilter,
  onSignalFilterChange,
  accounts,
  filteredCount,
  totalCount,
  pendingCount = 0,
  avgScore = null,
  lastScanAt = null,
  filtersExpanded,
  onToggleFilters,
  panelActiveCount,
  onClearPanelFilters,
  filterSummary,
  scanning,
  onScan,
  onExportCsv,
  exportDisabled,
  canScan,
}: RadarScanToolbarProps) {
  const copy = useRadarCopy();
  const fleetCopy = useFleetCopy();
  const showSummary = !filtersExpanded && filterSummary;

  return (
    <div className="radar-page-toolbar space-y-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <CaptainFilterSearch
            id="radar-search"
            label={copy.scan.searchLabel}
            placeholder={copy.scan.searchPlaceholder}
            value={search}
            onValueChange={onSearchChange}
            clearAria={copy.scan.clearSearchAria}
            inputProps={{ name: "radar-search", ...searchComposition }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LogbookFiltersToggle
            expanded={filtersExpanded}
            onToggle={onToggleFilters}
            panelActiveCount={panelActiveCount}
            onClearPanelFilters={onClearPanelFilters}
          />
          <Button
            variant="gold"
            size="sm"
            className="captain-touch h-10 gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
            onClick={onScan}
            disabled={scanning || !canScan}
            aria-busy={scanning}
          >
            <Radar
              className={cn(
                "size-4",
                scanning && "animate-pulse motion-reduce:animate-none",
              )}
              aria-hidden
            />
            {scanning ? copy.scan.scanning : copy.scan.scanFleet}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="captain-touch h-10 gap-1.5 border-border/70 bg-transparent"
            onClick={onExportCsv}
            disabled={exportDisabled}
            aria-label={copy.scan.exportCsvAria}
          >
            <CaptainExportIcon className="size-4" aria-hidden />
            {copy.scan.export}
          </Button>
        </div>
      </div>

      {showSummary ? (
        <p className="captain-type-meta text-muted-foreground">
          {filterSummary}
        </p>
      ) : null}

      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
          filtersExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div className="radar-filters-panel space-y-4">
            <FilterSection label={copy.scan.filterAccount} row>
              <div className="flex flex-wrap gap-1.5">
                <FilterChip
                  active={accountFilter === "all"}
                  onClick={() => onAccountFilterChange("all")}
                >
                  {copy.scan.allAccounts}
                </FilterChip>
                {accounts.map((acct) => (
                  <FilterChip
                    key={acct.id}
                    active={accountFilter === acct.id}
                    onClick={() => onAccountFilterChange(acct.id)}
                  >
                    <AccountTypeGlyph
                      type={acct.accountType}
                      muted={accountFilter !== acct.id}
                    />
                    {acct.name}
                  </FilterChip>
                ))}
              </div>
            </FilterSection>

            <FilterSection label={copy.scan.filterAssetClass} row>
              <div className="flex flex-wrap gap-1.5">
                {RADAR_ASSET_CLASS_OPTIONS.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    active={assetClassFilter === opt.value}
                    onClick={() => onAssetClassFilterChange(opt.value)}
                  >
                    {fleetCopy.assetClassFilterLabel(opt.value)}
                  </FilterChip>
                ))}
              </div>
            </FilterSection>

            <FilterSection label={copy.scan.filterSignal} row>
              <div className="flex flex-wrap gap-1.5">
                {copy.scan.signalOptions.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    active={signalFilter === opt.value}
                    onClick={() => onSignalFilterChange(opt.value)}
                    tone={
                      opt.value === "strong"
                        ? "strong"
                        : opt.value === "weak"
                          ? "weak"
                          : opt.value === "neutral"
                            ? "neutral"
                            : undefined
                    }
                  >
                    {opt.label}
                  </FilterChip>
                ))}
              </div>
            </FilterSection>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="captain-type-meta font-mono tabular-nums text-muted-foreground">
          {copy.scan.positionsCount(filteredCount, totalCount)}
          {avgScore != null ? (
            <> · {copy.scan.avgScore(Math.round(avgScore))}</>
          ) : null}
          {pendingCount > 0 ? (
            <span className="text-muted-foreground/80">
              {" "}
              · {copy.scan.awaitingHistory(pendingCount)}
            </span>
          ) : null}
        </p>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="captain-type-meta font-mono tabular-nums text-muted-foreground">
            {copy.scan.lastScan(copy.scan.formatLastScan(lastScanAt))}
          </p>
          {pendingCount > 0 ? <RadarHistoryRefreshLink /> : null}
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
  tone,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  tone?: "strong" | "neutral" | "weak";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "fleet-account-chip captain-filter-chip inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 font-medium transition-colors",
        active
          ? tone === "strong"
            ? CAPTAIN_STATUS_POSITIVE
            : tone === "weak"
              ? CAPTAIN_STATUS_NEGATIVE
              : tone === "neutral"
                ? CAPTAIN_STATUS_NEUTRAL
                : "border-[var(--captain-gold)]/28 bg-[var(--captain-gold)]/6 text-foreground"
          : "border-border/60 bg-transparent text-foreground/70 hover:text-foreground",
      )}
      data-active={active}
    >
      {children}
    </button>
  );
}
