"use client";

import type { ComponentProps, Dispatch, SetStateAction } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import {
  LogbookBulkIdentifierSheet,
  type LogbookBulkScope,
} from "@/components/captain/logbook-bulk-identifier-sheet";
import type { useFormatLocale } from "@/hooks/use-format-locale";
import type { useLogbookCopy } from "@/hooks/use-logbook-copy";
import type { LogbookRestorePlan } from "@/lib/captain/reports/logbook-restore-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";

type LogbookCopy = ReturnType<typeof useLogbookCopy>;
type FormatLocale = ReturnType<typeof useFormatLocale>;
type LogbookBulkIdentifierSheetProps = ComponentProps<
  typeof LogbookBulkIdentifierSheet
>;

export function LogbookTableBulkDeleteDialog({
  bulkDeleteDialogOpen,
  setBulkDeleteDialogOpen,
  logbookCopy,
  selectedIds,
  formatLocale,
  bulkDeleting,
  handleBulkDelete,
}: {
  bulkDeleteDialogOpen: boolean;
  setBulkDeleteDialogOpen: Dispatch<SetStateAction<boolean>>;
  logbookCopy: LogbookCopy;
  selectedIds: Set<string>;
  formatLocale: FormatLocale;
  bulkDeleting: boolean;
  handleBulkDelete: () => Promise<void>;
}) {
  return (
    <CaptainConfirmDialog
      open={bulkDeleteDialogOpen}
      onOpenChange={setBulkDeleteDialogOpen}
      title={logbookCopy.bulkDelete.title}
      description={logbookCopy.bulkDelete.description(
        selectedIds.size,
        formatLocale,
      )}
      confirmLabel={logbookCopy.bulkDelete.confirm(
        selectedIds.size,
        formatLocale,
      )}
      variant="destructive"
      loading={bulkDeleting}
      onConfirm={() => void handleBulkDelete()}
    />
  );
}

export function LogbookTableRestoreDialog({
  restoreDialogOpen,
  setRestoreDialogOpen,
  setRestorePlan,
  setRestorePayload,
  logbookCopy,
  restorePlan,
  formatLocale,
  restoring,
  confirmRestore,
}: {
  restoreDialogOpen: boolean;
  setRestoreDialogOpen: Dispatch<SetStateAction<boolean>>;
  setRestorePlan: Dispatch<SetStateAction<LogbookRestorePlan | null>>;
  setRestorePayload: Dispatch<SetStateAction<unknown>>;
  logbookCopy: LogbookCopy;
  restorePlan: LogbookRestorePlan | null;
  formatLocale: FormatLocale;
  restoring: boolean;
  confirmRestore: () => Promise<void>;
}) {
  return (
    <CaptainConfirmDialog
      open={restoreDialogOpen}
      onOpenChange={(open) => {
        setRestoreDialogOpen(open);
        if (!open) {
          setRestorePlan(null);
          setRestorePayload(null);
        }
      }}
      title={logbookCopy.restore.title}
      description={
        restorePlan
          ? logbookCopy.restore.description(
              restorePlan.importable,
              restorePlan.accountsMissing.length,
              restorePlan.skipDuplicate,
              restorePlan.skipInvalid,
              formatLocale,
            )
          : logbookCopy.restore.descriptionFallback
      }
      confirmLabel={logbookCopy.restore.confirm}
      loading={restoring}
      onConfirm={() => void confirmRestore()}
    />
  );
}

export function LogbookTableBulkEditSheet({
  bulkEditOpen,
  bulkScope,
  setBulkScope,
  selectedIds,
  totalCount,
  bulkSampleRows,
  filterAccounts,
  bulkFilterSummary,
  listFilters,
  setBulkEditOpen,
  handleBulkIdentifiersApplied,
}: {
  bulkEditOpen: boolean;
  bulkScope: LogbookBulkScope;
  setBulkScope: Dispatch<SetStateAction<LogbookBulkScope>>;
  selectedIds: Set<string>;
  totalCount: number;
  bulkSampleRows: LogbookRow[];
  filterAccounts: LogbookBulkIdentifierSheetProps["accounts"];
  bulkFilterSummary: LogbookBulkIdentifierSheetProps["filterSummary"];
  listFilters: LogbookBulkIdentifierSheetProps["listFilters"];
  setBulkEditOpen: Dispatch<SetStateAction<boolean>>;
  handleBulkIdentifiersApplied: (_result?: { fleetRebuild?: boolean }) => void;
}) {
  return (
    <LogbookBulkIdentifierSheet
      open={bulkEditOpen}
      scope={bulkScope}
      onScopeChange={setBulkScope}
      selectedCount={selectedIds.size}
      filteredCount={totalCount}
      sampleRows={bulkSampleRows}
      accounts={filterAccounts}
      filterSummary={bulkFilterSummary}
      selectedIds={[...selectedIds]}
      listFilters={{
        query: listFilters.query,
        accountIds: listFilters.accountIds,
        transactionTypes: listFilters.transactionTypes,
        years: listFilters.years,
      }}
      onOpenChange={setBulkEditOpen}
      onApplied={handleBulkIdentifiersApplied}
    />
  );
}
