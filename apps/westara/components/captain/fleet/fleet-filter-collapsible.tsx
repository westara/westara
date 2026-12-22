"use client";

import {
  FilterSection,
  LogbookFiltersPanel,
  LogbookFiltersToggle,
} from "@/components/captain/logbook-filter-collapsible";
import { useCaptainFiltersExpanded } from "@/components/captain/use-captain-strip-expanded";
import {
  buildFleetFilterSummaryParts,
  type FleetFilterSummary,
} from "@/lib/captain/fleet/fleet-filter-collapsible-shared";

export type { FleetFilterSummary } from "@/lib/captain/fleet/fleet-filter-collapsible-shared";
export { buildFleetFilterSummaryParts };

const STORAGE_KEY = "fleet-filters-expanded";

export function useFleetFiltersExpanded(hasPanelFiltersOnLoad: boolean) {
  return useCaptainFiltersExpanded(STORAGE_KEY, hasPanelFiltersOnLoad);
}

type FleetFilterSummaryLineProps = {
  summary: FleetFilterSummary;
};

export function FleetFilterSummaryLine({
  summary,
}: FleetFilterSummaryLineProps) {
  const summaryParts = buildFleetFilterSummaryParts(summary);
  if (summaryParts.length === 0) return null;

  return (
    <p className="captain-type-meta text-muted-foreground">
      {summaryParts.join(" · ")}
    </p>
  );
}

export {
  FilterSection,
  LogbookFiltersPanel as FleetFiltersPanel,
  LogbookFiltersToggle as FleetFiltersToggle,
};
