"use client";

import { FleetTable } from "@/components/captain/fleet-table";
import type { FleetAccount, FleetRow } from "@/lib/captain/fleet/fleet-shared";

type FleetEquitiesTableProps = {
  rows: FleetRow[];
  accounts: FleetAccount[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  highlightSymbol?: string;
  accountFilters?: string[];
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  onAddPosition?: () => void;
  onConfigureFeed?: (row: FleetRow) => void;
  onFleetRebuilt?: () => void | Promise<void>;
  footerLabel?: string;
};

export function FleetEquitiesTable(props: FleetEquitiesTableProps) {
  return <FleetTable {...props} />;
}
