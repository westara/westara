"use client";

import { Loader2, MoreVertical, Share2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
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
  readBridgeSnapshotCardCompact,
  writeBridgeSnapshotCardCompact,
} from "@/lib/captain/bridge/bridge-snapshot-card-shared";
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

type BridgeHouseholdSnapshotExportButtonProps = {
  snapshot?: HouseholdSnapshotExportInput | null;
  className?: string;
  /** card = bottom explainer; header = shell actions; subtle/button = legacy */
  variant?: "button" | "subtle" | "card" | "header";
  /** Depot file — logbook transactions. Header menu only. */
  showTransactionsImport?: boolean;
  /** Bank statement — household bookings. Header menu only. */
  showBookingsImport?: boolean;
};

function subscribeCompact(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener("captain-bridge-snapshot-card", handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener("captain-bridge-snapshot-card", handler);
  };
}

function useSnapshotCardCompact(): boolean {
  return useSyncExternalStore(
    subscribeCompact,
    () => readBridgeSnapshotCardCompact(),
    () => false,
  );
}

function markCardCompact() {
  writeBridgeSnapshotCardCompact(true);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("captain-bridge-snapshot-card"));
  }
}

type HouseholdSnapshotMenuModel = {
  canExport: boolean;
  busy: boolean;
  exporting: boolean;
  sharing: boolean;
  shareAvailable: boolean;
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
          markCardCompact();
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
          markCardCompact();
          toast.message(copy.householdSnapshotShareDone);
          return;
        }
        toast.error(copy.householdSnapshotExportError);
      } catch {
        toast.error(copy.householdSnapshotExportError);
      }
    });
  }, [copy, exporting, labels, shareAvailable, sharing, snapshot]);

  const canExport = snapshot != null && hasHouseholdSnapshotSignal(snapshot);
  const busy = exporting || sharing;

  return {
    canExport,
    busy,
    exporting,
    sharing,
    shareAvailable,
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
  canExport,
  busy,
  exporting,
  sharing,
  shareAvailable,
  transactionsLabel,
  bookingsLabel,
  downloadLabel,
  shareLabel,
  onDownload,
  onShare,
}: HouseholdSnapshotMenuModel & {
  showTransactionsImport: boolean;
  showBookingsImport: boolean;
}) {
  const showImportMenu = showTransactionsImport || showBookingsImport;
  if (!canExport && !showImportMenu) return null;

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
      {canExport && showImportMenu ? <DropdownMenuSeparator /> : null}
      {canExport ? (
        <DropdownMenuItem
          disabled={busy}
          onClick={onDownload}
          data-testid="bridge-household-snapshot-export"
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
      {canExport && shareAvailable ? (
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
      showTransactionsImport={showTransactionsImport}
      showBookingsImport={showBookingsImport}
    />
  );
}

export function BridgeHouseholdSnapshotExportButton({
  snapshot = null,
  className,
  variant = "card",
  showTransactionsImport = false,
  showBookingsImport = false,
}: BridgeHouseholdSnapshotExportButtonProps) {
  const copy = useFamilyWealthCopy();
  const menu = useHouseholdSnapshotMenu(snapshot);
  const cardCompact = useSnapshotCardCompact();
  const showImportMenu =
    variant === "header" && (showTransactionsImport || showBookingsImport);

  if (!menu.canExport && !showImportMenu) return null;

  const {
    busy,
    exporting,
    sharing,
    shareAvailable,
    downloadLabel,
    shareLabel,
  } = menu;

  /** Page shell — icon-only; labels in menu + aria. */
  if (variant === "header") {
    const menuAria = [
      showTransactionsImport ? menu.transactionsLabel : null,
      showBookingsImport ? menu.bookingsLabel : null,
      menu.canExport ? copy.householdSnapshotHeaderAria : null,
    ]
      .filter((part): part is string => Boolean(part))
      .join(". ");
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          type="button"
          disabled={busy}
          data-testid="bridge-household-snapshot-header"
          className={cn(
            "inline-flex size-10 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground shadow-none transition-colors hover:bg-transparent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
            "captain-touch disabled:opacity-60",
            className,
          )}
          aria-label={menuAria}
          title={copy.householdSnapshotHeader}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <MoreVertical className="size-4" aria-hidden />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          // Wide enough for DE "Depotumsätze importieren" / "PDF wird vorbereitet…"
          className="min-w-[15rem] max-w-[min(20rem,calc(100vw-1.5rem))]"
        >
          <HouseholdSnapshotMenuItems
            {...menu}
            showTransactionsImport={showTransactionsImport}
            showBookingsImport={showBookingsImport}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  if (!snapshot || !hasHouseholdSnapshotSignal(snapshot)) return null;

  if (variant === "card") {
    if (cardCompact) {
      return (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-card/30 px-3 py-2",
            className,
          )}
          data-testid="bridge-household-snapshot-export-card"
        >
          <p className="captain-type-meta min-w-0 flex-1 text-muted-foreground">
            {copy.householdSnapshotCardTitle}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {shareAvailable ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="captain-touch h-11 min-h-11 gap-1.5 text-sm sm:h-10 sm:min-h-10 sm:text-xs"
                disabled={busy}
                onClick={menu.onShare}
                data-testid="bridge-household-snapshot-share"
              >
                {sharing ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Share2 className="size-3.5" aria-hidden />
                )}
                {shareLabel}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="captain-touch h-11 min-h-11 gap-1.5 text-sm sm:h-10 sm:min-h-10 sm:text-xs"
              disabled={busy}
              onClick={menu.onDownload}
              data-testid="bridge-household-snapshot-export"
            >
              {exporting ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <CaptainExportIcon className="size-3.5" aria-hidden />
              )}
              {downloadLabel}
            </Button>
          </div>
        </div>
      );
    }

    return (
      <section
        className={cn(
          "rounded-xl border border-border/60 bg-card/40 px-4 py-3.5 sm:px-5",
          className,
        )}
        data-testid="bridge-household-snapshot-export-card"
        aria-labelledby="bridge-household-snapshot-heading"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0 space-y-0.5">
            <p
              id="bridge-household-snapshot-heading"
              className="text-sm font-medium tracking-tight text-foreground"
            >
              {copy.householdSnapshotCardTitle}
            </p>
            <p className="captain-type-meta leading-relaxed text-muted-foreground">
              {copy.householdSnapshotCardLead}
            </p>
          </div>
          {/* No Import FAB on Bridge — no FAB gutter needed */}
          <div className="flex flex-wrap items-center gap-2 self-start sm:shrink-0 sm:self-auto">
            {shareAvailable ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="bridge-household-snapshot-share"
                className="captain-touch h-11 min-h-11 gap-1.5 border-border/70 sm:h-10 sm:min-h-10"
                disabled={busy}
                onClick={menu.onShare}
              >
                {sharing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Share2 className="size-4" aria-hidden />
                )}
                {shareLabel}
              </Button>
            ) : null}
            <Button
              variant="gold"
              type="button"
              size="sm"
              data-testid="bridge-household-snapshot-export"
              className={cn(
                "captain-touch h-11 min-h-11 gap-1.5 sm:h-10 sm:min-h-10",
                "captain-bg-gold captain-bg-gold-hover captain-text-on-gold border-0",
              )}
              disabled={busy}
              onClick={menu.onDownload}
            >
              {exporting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <CaptainExportIcon className="size-4" aria-hidden />
              )}
              {downloadLabel}
            </Button>
          </div>
        </div>
      </section>
    );
  }

  if (variant === "subtle") {
    return (
      <button
        type="button"
        data-testid="bridge-household-snapshot-export"
        className={cn("explain-number-link captain-touch", className)}
        disabled={busy}
        onClick={menu.onDownload}
        aria-label={copy.householdSnapshotExport}
      >
        {exporting ? (
          <Loader2 className="size-3 animate-spin" aria-hidden />
        ) : (
          <CaptainExportIcon className="size-3 opacity-65" aria-hidden />
        )}
        {exporting
          ? copy.householdSnapshotExporting
          : copy.householdSnapshotExportSubtle}
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-testid="bridge-household-snapshot-export"
      className={cn(
        "captain-touch h-11 min-h-11 gap-1.5 border-border/70 text-muted-foreground",
        className,
      )}
      disabled={busy}
      onClick={menu.onDownload}
    >
      {exporting ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <CaptainExportIcon className="size-4" aria-hidden />
      )}
      {downloadLabel}
    </Button>
  );
}
