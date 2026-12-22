"use client";

import { BridgeHouseholdSnapshotExportButton } from "@/components/captain/bridge/bridge-household-snapshot-export-button";
import type { HouseholdSnapshotExportInput } from "@/lib/captain/bridge/household-snapshot-export";
import { hasHouseholdSnapshotSignal } from "@/lib/captain/bridge/household-snapshot-export";

type BridgePageActionsProps = {
  /** When set and has signal, PDF and share stay in the overflow menu. */
  snapshot?: HouseholdSnapshotExportInput | null;
  /** Extra classes on the header trigger (phone wealth row uses a smaller face). */
  triggerClassName?: string;
  /** Depot file — logbook transactions. */
  showTransactionsImport?: boolean;
  /** Bank statement — household bookings. */
  showBookingsImport?: boolean;
};

export function BridgePageActions({
  snapshot = null,
  triggerClassName,
  showTransactionsImport = false,
  showBookingsImport = false,
}: BridgePageActionsProps) {
  const canExport = snapshot != null && hasHouseholdSnapshotSignal(snapshot);
  if (!canExport && !showTransactionsImport && !showBookingsImport) {
    return null;
  }

  return (
    <div className="flex shrink-0 flex-nowrap items-center justify-end gap-1.5">
      <BridgeHouseholdSnapshotExportButton
        snapshot={snapshot}
        variant="header"
        className={triggerClassName}
        showTransactionsImport={showTransactionsImport}
        showBookingsImport={showBookingsImport}
      />
    </div>
  );
}
