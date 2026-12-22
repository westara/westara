"use client";

import {
  Copy,
  FileText,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  Unlink,
} from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import {
  getBankAisActualsSyncBusy,
  getBankAisActualsSyncBusyServer,
  noteBankAisHolenProgress,
  seedBankAisHolenLines,
  startBankAisActualsSync,
  subscribeBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import { bankAisChromeConfigured } from "@/lib/captain/bank-ais/bank-ais-chrome-shared";
import {
  getBankAisConnectProgressBusy,
  getBankAisConnectProgressBusyServer,
  subscribeBankAisConnectProgress,
} from "@/lib/captain/bank-ais/bank-ais-connect-progress-store-shared";
import {
  runBankAisHolenSync,
  showBankAisHolenResultToast,
} from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import {
  type BankAisPlatformStatus,
  bankAisHolenConnectionIds,
  resolveBankAisToolbarState,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { readBankAisStatusShared } from "@/lib/captain/bank-ais/bank-ais-status-read-shared";
import {
  dispatchBankAisConnect,
  dispatchBankAisProgress,
  dispatchBankAisRulesSuggest,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  CaptainExportIcon,
  CaptainImportIcon,
} from "@/lib/captain/core/transfer-icons-shared";
import { CAPTAIN_HEADER_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { openBankStatementImport } from "@/lib/captain/import/quick-import-shared";

type BudgetSpendToolbarActionsProps = {
  onExport: () => void;
  onExportPdf?: () => void;
  onManualEntry: (flow?: BudgetFlow) => void;
  onImportBankStatement?: () => void;
  /** Open the existing duplicate-review sheet (always available). */
  onReviewDuplicates?: () => void;
  /** Open Amazon receipt match (hidden when splits are off). */
  onMatchReceipt?: () => void;
  /** Open the no-account cleanup sheet (always available). */
  onReviewOrphans?: () => void;
  /** False when there are no rows to export (empty Actuals). */
  exportEnabled?: boolean;
  /** False when there is no plan/actual signal for PDF. */
  exportPdfEnabled?: boolean;
  exportingPdf?: boolean;
  /** Reload inbox / KPIs after Istwerte holen. */
  onBankAisSynced?: () => void | Promise<void>;
  /** SSR AIS flag — Bank verbinden must not wait on a client fetch to appear. */
  openBankingConfigured?: boolean;
};

/** Import + Buchung (visible). ⋯ = review, export (no “More” label). */
export function BudgetSpendToolbarActions({
  onExport,
  onExportPdf,
  onManualEntry,
  onImportBankStatement,
  onReviewDuplicates,
  onMatchReceipt,
  onReviewOrphans,
  exportEnabled = true,
  exportPdfEnabled = true,
  exportingPdf = false,
  onBankAisSynced,
  openBankingConfigured = false,
}: BudgetSpendToolbarActionsProps) {
  const budgetCopy = useBudgetCopy();
  const bankCopy = useBankAisCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const spend = budgetCopy.spendPage;
  const [ais, setAis] = useState<BankAisPlatformStatus | null>(null);
  const syncBusy = useSyncExternalStore(
    subscribeBankAisActualsSync,
    getBankAisActualsSyncBusy,
    getBankAisActualsSyncBusyServer,
  );
  const connectBusy = useSyncExternalStore(
    subscribeBankAisConnectProgress,
    getBankAisConnectProgressBusy,
    getBankAisConnectProgressBusyServer,
  );

  const applyAis = useCallback((data: BankAisPlatformStatus | null) => {
    setAis(
      data
        ? {
            ...data,
            connections: data.connections ?? [],
          }
        : null,
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await readBankAisStatusShared("/api/bank-ais/status");
        if (!cancelled) applyAis(data);
      } catch {
        if (!cancelled) applyAis(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyAis]);

  const toolbar = resolveBankAisToolbarState(ais?.connections ?? []);
  const showBank = bankAisChromeConfigured(
    ais?.configured,
    openBankingConfigured,
  );
  const holenIds = bankAisHolenConnectionIds(
    toolbar.syncConnectionIds,
    ais?.connections ?? [],
    ais?.syncProviders,
  );
  const canSync = holenIds.length > 0;
  const hasReviewActions = Boolean(
    onReviewDuplicates || onMatchReceipt || onReviewOrphans,
  );

  function onSync() {
    if (!canSync) return;
    startBankAisActualsSync(async () => {
      seedBankAisHolenLines(
        holenIds.map((id) => {
          const row = ais?.connections.find((item) => item.id === id);
          return {
            id,
            label:
              row?.remoteDisplayName?.trim() ||
              row?.institutionName?.trim() ||
              bankCopy.syncNow,
          };
        }),
      );
      const result = await runBankAisHolenSync({
        connectionIds: holenIds,
        collectActualsIds: true,
        onProgress: noteBankAisHolenProgress,
      });
      showBankAisHolenResultToast(result, bankCopy, toastCaptainError);
      dispatchBankAisRulesSuggest(result.createdIds);
      await onBankAisSynced?.();
    });
  }

  return (
    <div className="flex items-center gap-2">
      {/* Import sits beside Booking on sm+: the two ways money data comes in.
          On phones both live inside ⋯ so the page title never truncates. */}
      <div className="hidden items-center gap-2 sm:flex">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={CAPTAIN_HEADER_ACTION_CLASS}
          onClick={() => {
            if (onImportBankStatement) onImportBankStatement();
            else openBankStatementImport();
          }}
          data-testid="budget-spend-import"
          aria-label={spend.importBankCsvAria}
          title={spend.importBankCsv}
        >
          <CaptainImportIcon className="size-4 shrink-0" aria-hidden />
          <span>{spend.importButton}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={CAPTAIN_HEADER_ACTION_CLASS}
          onClick={() => onManualEntry("expense")}
          data-testid="budget-spend-add-booking"
          aria-label={spend.addBookingAria}
        >
          <Plus className="size-4 shrink-0" aria-hidden />
          <span>{spend.addBooking}</span>
        </Button>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          type="button"
          aria-label={spend.actionsMenuAria}
          data-testid="budget-spend-options-menu"
          disabled={exportingPdf}
          render={
            <CaptainGhostOverflowButton
              busy={exportingPdf}
              className="captain-touch size-11 rounded-full sm:size-9"
            />
          }
        />
        <DropdownMenuContent
          align="end"
          className="min-w-[14rem] max-w-[min(20rem,calc(100vw-1.5rem))]"
        >
          <DropdownMenuItem
            onClick={() => onManualEntry("expense")}
            data-testid="budget-spend-mobile-add-booking"
            className="gap-2 sm:hidden"
          >
            <Plus className="size-3.5 shrink-0 opacity-70" aria-hidden />
            <span className="min-w-0 flex-1 text-left">{spend.addBooking}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              if (onImportBankStatement) onImportBankStatement();
              else openBankStatementImport();
            }}
            data-testid="budget-spend-mobile-import"
            className="gap-2 sm:hidden"
          >
            <CaptainImportIcon
              className="size-3.5 shrink-0 opacity-70"
              aria-hidden
            />
            <span className="min-w-0 flex-1 text-left">
              {spend.importButton}
            </span>
          </DropdownMenuItem>
          <DropdownMenuSeparator className="sm:hidden" />
          {onReviewDuplicates ? (
            <DropdownMenuItem
              onClick={onReviewDuplicates}
              data-testid="budget-spend-review-duplicates"
              className="gap-2"
            >
              <Copy className="size-3.5 shrink-0 opacity-70" aria-hidden />
              <span className="min-w-0 flex-1 text-left">
                {spend.reviewDuplicates}
              </span>
            </DropdownMenuItem>
          ) : null}
          {onMatchReceipt ? (
            <DropdownMenuItem
              onClick={onMatchReceipt}
              data-testid="budget-spend-review-receipt"
              className="gap-2"
            >
              <FileText className="size-3.5 shrink-0 opacity-70" aria-hidden />
              <span className="min-w-0 flex-1 text-left">
                {spend.reviewReceipt}
              </span>
            </DropdownMenuItem>
          ) : null}
          {onReviewOrphans ? (
            <DropdownMenuItem
              onClick={onReviewOrphans}
              data-testid="budget-spend-review-orphans"
              className="gap-2"
            >
              <Unlink className="size-3.5 shrink-0 opacity-70" aria-hidden />
              <span className="min-w-0 flex-1 text-left">
                {spend.reviewOrphans}
              </span>
            </DropdownMenuItem>
          ) : null}
          {hasReviewActions ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem
            disabled={!exportEnabled || exportingPdf}
            onClick={onExport}
            data-testid="budget-spend-export-csv"
            className="gap-2"
          >
            <CaptainExportIcon
              className="size-3.5 shrink-0 opacity-70"
              aria-hidden
            />
            <span className="min-w-0 flex-1 text-left">{spend.exportCsv}</span>
          </DropdownMenuItem>
          {onExportPdf ? (
            <DropdownMenuItem
              disabled={!exportPdfEnabled || exportingPdf}
              onClick={onExportPdf}
              data-testid="budget-spend-export-pdf"
              className="gap-2"
            >
              <FileText className="size-3.5 shrink-0 opacity-70" aria-hidden />
              <span className="min-w-0 flex-1 text-left">
                {exportingPdf ? spend.exportPdfPreparing : spend.exportPdf}
              </span>
            </DropdownMenuItem>
          ) : null}
          {showBank ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {bankCopy.overflowSection}
                </DropdownMenuLabel>
                {canSync ? (
                  <DropdownMenuItem
                    onClick={() => {
                      if (syncBusy) dispatchBankAisProgress();
                      else void onSync();
                    }}
                    data-testid="budget-spend-bank-ais-sync"
                    className="gap-2"
                  >
                    {syncBusy ? (
                      <Loader2
                        className="size-3.5 shrink-0 animate-spin opacity-70 motion-reduce:animate-none"
                        aria-hidden
                      />
                    ) : (
                      <RefreshCw
                        className="size-3.5 shrink-0 opacity-70"
                        aria-hidden
                      />
                    )}
                    <span className="min-w-0 flex-1 text-left">
                      {syncBusy ? bankCopy.progressReopen : bankCopy.syncNow}
                    </span>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onClick={() => {
                    if (connectBusy) dispatchBankAisProgress();
                    else dispatchBankAisConnect({ returnTo: "actuals" });
                  }}
                  data-testid="budget-spend-bank-ais-connect"
                  className="gap-2"
                >
                  {connectBusy ? (
                    <Loader2
                      className="size-3.5 shrink-0 animate-spin opacity-70 motion-reduce:animate-none"
                      aria-hidden
                    />
                  ) : (
                    <Landmark
                      className="size-3.5 shrink-0 opacity-70"
                      aria-hidden
                    />
                  )}
                  <span className="min-w-0 flex-1 text-left">
                    {connectBusy
                      ? bankCopy.returnConnecting
                      : bankCopy.connectCta}
                  </span>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
