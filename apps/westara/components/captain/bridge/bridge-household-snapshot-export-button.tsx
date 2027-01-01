"use client";

import { Loader2, MoreVertical, Share2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";

import {
  PdfMenuItem,
  useRestoreFocusAfterBusy,
} from "@/components/captain/reports/pdf-menu-item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCanShareSnapshotPdf } from "@/hooks/use-can-share-snapshot-pdf";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import {
  exportHouseholdSnapshotPdf,
  type HouseholdSnapshotExportInput,
  hasHouseholdSnapshotSignal,
  householdSnapshotPdfLabelsFromCopy,
  shareHouseholdSnapshotPdf,
} from "@/lib/captain/bridge/household-snapshot-export";
import {
  CaptainExportIcon,
  CaptainImportIcon,
} from "@/lib/captain/core/transfer-icons-shared";
import {
  openBankStatementImport,
  openQuickImportFilePicker,
} from "@/lib/captain/import/quick-import-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useReportsAccess } from "@/providers/captain-reports-access";

type BridgeHouseholdSnapshotExportButtonProps = {
  snapshot?: HouseholdSnapshotExportInput | null;
  className?: string;
  /** Depot file: logbook transactions. */
  showTransactionsImport?: boolean;
  /** Bank statement: household bookings. */
  showBookingsImport?: boolean;
};

type HouseholdSnapshotMenuModel = {
  canExport: boolean;
  busy: boolean;
  exporting: boolean;
  sharing: boolean;
  shareAvailable: boolean;
  reportsAllowed: boolean;
  transactionsLabel: string;
  bookingsLabel: string;
  downloadLabel: string;
  shareLabel: string;
  onDownload: () => void;
  onShare: () => void;
};

function useHouseholdSnapshotMenu(
  snapshot: HouseholdSnapshotExportInput | null,
): HouseholdSnapshotMenuModel {
  const copy = useFamilyWealthCopy();
  const transactionsLabel = useTranslations("logbook.empty")(
    "importDepotTransaction",
  );
  const bookingsLabel = useTranslations("budget.spendPage")("importBankCsv");
  const labels = useMemo(
    () => householdSnapshotPdfLabelsFromCopy(copy),
    [copy],
  );
  const shareAvailable = useCanShareSnapshotPdf();
  const [exporting, setExporting] = useState(false);
  const [sharing, setSharing] = useState(false);

  const handleDownload = useCallback(async () => {
    if (!snapshot || exporting || sharing) return;
    await withBusy(setExporting, async () => {
      try {
        const result = await exportHouseholdSnapshotPdf(snapshot, labels);
        if (result.ok) {
          toast.message(copy.householdSnapshotExportDone);
        } else {
          toast.error(copy.householdSnapshotExportError);
        }
      } catch {
        toast.error(copy.householdSnapshotExportError);
      }
    });
  }, [copy, exporting, labels, sharing, snapshot]);

  const handleShare = useCallback(async () => {
    if (!snapshot || exporting || sharing || !shareAvailable) return;
    await withBusy(setSharing, async () => {
      try {
        const result = await shareHouseholdSnapshotPdf(snapshot, labels, {
          title: labels.documentTitle,
          text: copy.householdSnapshotShareText,
        });
        if ("aborted" in result && result.aborted) return;
        if (result.ok && "delivery" in result && result.delivery === "shared") {
          toast.message(copy.householdSnapshotShareDone);
          return;
        }
        toast.error(copy.householdSnapshotExportError);
      } catch {
        toast.error(copy.householdSnapshotExportError);
      }
    });
  }, [copy, exporting, labels, shareAvailable, sharing, snapshot]);

  const reportsAllowed = useReportsAccess();
  const canExport = snapshot != null && hasHouseholdSnapshotSignal(snapshot);
  const busy = exporting || sharing;

  return {
    canExport,
    busy,
    exporting,
    sharing,
    shareAvailable: canExport && shareAvailable && reportsAllowed,
    reportsAllowed,
    transactionsLabel,
    bookingsLabel,
    downloadLabel: exporting
      ? copy.householdSnapshotExporting
      : copy.householdSnapshotExport,
    shareLabel: sharing
      ? copy.householdSnapshotSharing
      : copy.householdSnapshotShare,
    onDownload: handleDownload,
    onShare: handleShare,
  };
}

function HouseholdSnapshotMenuItems({
  showTransactionsImport,
  showBookingsImport,
  showDownload,
  inlinePlanNote = false,
  busy,
  exporting,
  sharing,
  shareAvailable,
  reportsAllowed,
  transactionsLabel,
  bookingsLabel,
  downloadLabel,
  shareLabel,
  onDownload,
  onShare,
}: HouseholdSnapshotMenuModel & {
  showTransactionsImport: boolean;
  showBookingsImport: boolean;
  showDownload: boolean;
  /** Header menu: Free sees the plan note inline. Phone links to Berichte. */
  inlinePlanNote?: boolean;
}) {
  const showImportMenu = showTransactionsImport || showBookingsImport;
  const showPdfRows = showDownload || shareAvailable;
  if (!showPdfRows && !showImportMenu) return null;

  return (
    <>
      {showTransactionsImport ? (
        <DropdownMenuItem
          disabled={busy}
          onClick={() => openQuickImportFilePicker()}
          data-testid="bridge-overview-import-transactions"
          className="min-h-11 items-start gap-2 py-2"
        >
          <CaptainImportIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
            {transactionsLabel}
          </span>
        </DropdownMenuItem>
      ) : null}
      {showBookingsImport ? (
        <DropdownMenuItem
          disabled={busy}
          onClick={() => openBankStatementImport()}
          data-testid="bridge-overview-import-bookings"
          className="min-h-11 items-start gap-2 py-2"
        >
          <CaptainImportIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
            {bookingsLabel}
          </span>
        </DropdownMenuItem>
      ) : null}
      {showPdfRows && showImportMenu ? <DropdownMenuSeparator /> : null}
      {showDownload && inlinePlanNote ? (
        <PdfMenuItem
          onExport={onDownload}
          busy={exporting}
          disabled={busy}
          label={downloadLabel}
          testId="bridge-household-snapshot-export-row"
          icon={
            <CaptainExportIcon
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden
            />
          }
          className="min-h-11 items-start py-2"
        />
      ) : showDownload ? (
        <DropdownMenuItem
          disabled={busy}
          // Without reports in the plan, Berichte explains it calmly.
          {...(reportsAllowed
            ? { onClick: onDownload }
            : { render: <Link href="/reports" /> })}
          data-testid="bridge-household-snapshot-export-row"
          className="min-h-11 items-start gap-2 py-2"
        >
          {exporting ? (
            <Loader2
              className="mt-0.5 size-3.5 shrink-0 animate-spin"
              aria-hidden
            />
          ) : (
            <CaptainExportIcon
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden
            />
          )}
          <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
            {downloadLabel}
          </span>
        </DropdownMenuItem>
      ) : null}
      {shareAvailable ? (
        <DropdownMenuItem
          disabled={busy}
          onClick={onShare}
          data-testid="bridge-household-snapshot-share"
          className="min-h-11 items-start gap-2 py-2"
        >
          {sharing ? (
            <Loader2
              className="mt-0.5 size-3.5 shrink-0 animate-spin"
              aria-hidden
            />
          ) : (
            <Share2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          )}
          <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
            {shareLabel}
          </span>
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

/** Import, PDF, and share rows for the phone header menu. */
export function BridgePhoneOverflowBookRows({
  snapshot = null,
  showTransactionsImport = false,
  showBookingsImport = false,
}: {
  snapshot?: HouseholdSnapshotExportInput | null;
  showTransactionsImport?: boolean;
  showBookingsImport?: boolean;
}) {
  const menu = useHouseholdSnapshotMenu(snapshot);
  return (
    <HouseholdSnapshotMenuItems
      {...menu}
      showDownload={menu.canExport}
      showTransactionsImport={showTransactionsImport}
      showBookingsImport={showBookingsImport}
    />
  );
}

/** Übersicht header: ⋯ with import, PDF and share. */
export function BridgeHouseholdSnapshotExportButton({
  snapshot = null,
  className,
  showTransactionsImport = false,
  showBookingsImport = false,
}: BridgeHouseholdSnapshotExportButtonProps) {
  const menu = useHouseholdSnapshotMenu(snapshot);
  const pdfTriggerRef = useRestoreFocusAfterBusy<HTMLButtonElement>(menu.busy);
  const menuAria = [
    showTransactionsImport ? menu.transactionsLabel : null,
    showBookingsImport ? menu.bookingsLabel : null,
    menu.canExport ? menu.downloadLabel : null,
    menu.shareAvailable ? menu.shareLabel : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(". ");

  return (
    <>
      {menuAria ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            type="button"
            ref={pdfTriggerRef}
            disabled={menu.busy}
            data-testid="bridge-household-snapshot-header"
            className={cn(
              "inline-flex size-10 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground shadow-none transition-colors hover:bg-transparent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
              "captain-touch disabled:opacity-60",
              className,
            )}
            aria-label={menuAria}
          >
            <MoreVertical className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            // Wide enough for DE "Depotumsätze importieren" / "PDF wird vorbereitet…"
            className="min-w-[15rem] max-w-[min(20rem,calc(100vw-1.5rem))]"
          >
            <HouseholdSnapshotMenuItems
              {...menu}
              showDownload={menu.canExport}
              inlinePlanNote
              showTransactionsImport={showTransactionsImport}
              showBookingsImport={showBookingsImport}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </>
  );
}
