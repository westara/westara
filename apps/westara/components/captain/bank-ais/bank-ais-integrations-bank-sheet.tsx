"use client";

import { Landmark, Loader2, RefreshCw, Unplug } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountsHubActionButton } from "@/components/captain/accounts/accounts-hub-action-button";
import { BankAisConnectScopeList } from "@/components/captain/bank-ais/bank-ais-connect-scope-list";
import { BankAisHolenProgress } from "@/components/captain/bank-ais/bank-ais-holen-progress";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useBankAisHolenSession } from "@/hooks/use-bank-ais-holen-session";
import { useIsMobile } from "@/hooks/use-mobile";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import {
  bankAisWipeBatchMatchesVendorGroup,
  bankAisWipeConfirmMatches,
} from "@/lib/captain/bank-ais/bank-ais-disconnect-shared";
import {
  type BankAisConnectionRow,
  type BankAisConnectScope,
  type BankAisVendorGroup,
  bankAisIsDownloadFailedMarker,
  bankAisLinkedScopes,
  bankAisOffersAccountTypeChanges,
  bankAisScopesNotOnLogin,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  BANK_AIS_DISCONNECT_HELP_HREF,
  bankAisDisplayBankName,
  bankAisHolenLocksVendorGroup,
  formatBankAisReturnSyncBankMeta,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { CAPTAIN_STATUS_PILL_SHEET } from "@/lib/captain/core/status-pill-shared";
import {
  CAPTAIN_CONNECTION_SHEET_HEADER,
  CAPTAIN_DIALOG_ACTION_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { LOGBOOK_FORM_BTN_DESTRUCTIVE } from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";

type BankAisCopy = ReturnType<typeof useBankAisCopy>;

type BankAisIntegrationsBankSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  group: BankAisVendorGroup<BankAisConnectionRow> | null;
  copy: BankAisCopy;
  fallbackTitle: string;
  lastSynced: string | null;
  attentionLabel: string | null;
  addMoreTargetId: string | null;
  addMoreScopes: readonly BankAisConnectScope[];
  showRelink: boolean;
  showRenew: boolean;
  showHolen: boolean;
  holenLabel: string;
  busyScope: BankAisConnectScope | null;
  /** Add or remove on this login is in flight. Does not include a Holen started elsewhere. */
  actionBusy?: boolean;
  holenBusy: boolean;
  renewBusy: boolean;
  disconnectBusy: boolean;
  onAddScopes: (
    scopes: BankAisConnectScope[],
    options?: { consentRefresh?: boolean },
  ) => Promise<unknown> | undefined;
  onRemoveScopes: (
    scopes: BankAisConnectScope[],
  ) => Promise<boolean | undefined> | boolean | undefined;
  onRelink: () => void;
  onHolen: () => void;
  onRenew: () => void;
  onDisconnect: () => void;
  /** Shown while the Access host is not live. */
  accessSandbox?: boolean;
};

export function BankAisIntegrationsBankSheet({
  open,
  onOpenChange,
  group,
  copy,
  fallbackTitle,
  lastSynced,
  attentionLabel,
  addMoreTargetId,
  addMoreScopes,
  showRelink,
  showRenew,
  showHolen,
  holenLabel,
  busyScope,
  actionBusy = false,
  holenBusy,
  renewBusy,
  disconnectBusy,
  onAddScopes,
  onRemoveScopes,
  onRelink,
  onHolen,
  onRenew,
  onDisconnect,
  accessSandbox = false,
}: BankAisIntegrationsBankSheetProps) {
  const isMobile = useIsMobile();
  const holenSession = useBankAisHolenSession();
  const side = isMobile ? "bottom" : "right";
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeConfirm, setWipeConfirm] = useState("");
  const [preview, setPreview] = useState<{
    accounts: { id: string; name: string }[];
    cashCount: number;
    logbookCount: number;
    bankName: string | null;
    undoUntil: string | null;
    revoked: boolean;
  } | null>(null);
  const [wipeBatches, setWipeBatches] = useState<
    {
      id: string;
      originConnectionId: string | null;
      vendorConnectionId: string | null;
      restoredAt: string | null;
      canRestore: boolean;
    }[]
  >([]);
  const [safetyEpoch, setSafetyEpoch] = useState(0);

  const legalName = group?.institutionName?.trim() || fallbackTitle;
  const names = bankAisDisplayBankName(legalName);
  const shortName = names.short || fallbackTitle;
  const identity = group
    ? formatBankAisReturnSyncBankMeta(group.connections)
    : null;
  const linkedScopes = new Set(
    group ? bankAisLinkedScopes(group.connections) : [],
  );
  const leftover = new Set(addMoreScopes);
  const notIncludedScopes = new Set(
    group ? bankAisScopesNotOnLogin(group.connections) : [],
  );
  const thisLoginFetching = bankAisHolenLocksVendorGroup(
    holenSession.lines.map((line) => line.id),
    group?.connections.map((row) => row.id) ?? [],
  );
  const downloadFailed = Boolean(
    group?.connections.some((row) =>
      bankAisIsDownloadFailedMarker(row.lastError),
    ),
  );
  const fetching = holenBusy || thisLoginFetching;
  const sheetLocked =
    holenBusy || renewBusy || disconnectBusy || busyScope != null || actionBusy;
  const rowBusy = sheetLocked || thisLoginFetching;
  const originId = group?.connections[0]?.id ?? group?.id ?? null;
  const pendingDisconnect = Boolean(
    group?.connections.some((row) => row.disconnectScheduledAt),
  );
  const connectionEpoch =
    group?.connections
      .map(
        (row) => `${row.id}:${row.status}:${row.disconnectScheduledAt ?? ""}`,
      )
      .join("|") ?? "";

  useEffect(() => {
    const refreshKey = `${originId}:${connectionEpoch}:${safetyEpoch}`;
    if (!open || !originId || !refreshKey) return;
    let cancelled = false;
    void captainFetchJson<{
      accounts: { id: string; name: string }[];
      cashCount: number;
      logbookCount: number;
      bankName: string | null;
      undoUntil: string | null;
      revoked: boolean;
    }>(
      withHouseholdPersonQuery(
        `/api/bank-ais/connections/${originId}/safety-preview`,
      ),
    )
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      });
    void captainFetchJson<{
      batches: {
        id: string;
        originConnectionId: string | null;
        vendorConnectionId: string | null;
        restoredAt: string | null;
        canRestore: boolean;
      }[];
    }>(withHouseholdPersonQuery("/api/bank-ais/wipe-batches"))
      .then((data) => {
        if (!cancelled) setWipeBatches(data.batches ?? []);
      })
      .catch(() => {
        if (!cancelled) setWipeBatches([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, originId, connectionEpoch, safetyEpoch]);

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (sheetLocked) return;
          onOpenChange(next);
        }}
      >
        <SheetContent
          side={side}
          dismiss="drag"
          className={cn(
            "flex min-h-0 flex-col gap-0 overflow-hidden p-0",
            "captain-sheet captain-trade-sheet",
            side === "bottom" &&
              "data-[side=bottom]:h-[calc(100dvh-var(--captain-phone-panel-top,3.75rem))] data-[side=bottom]:max-h-[calc(100dvh-var(--captain-phone-panel-top,3.75rem))] rounded-t-2xl pb-[env(safe-area-inset-bottom)]",
          )}
        >
          <SheetHeader className={CAPTAIN_CONNECTION_SHEET_HEADER}>
            <SheetTitle className="text-pretty font-[family-name:var(--font-captain-display)] text-base font-semibold leading-snug tracking-tight sm:text-lg">
              {shortName}
            </SheetTitle>
            {attentionLabel ? (
              <CaptainStatusPill
                tone="warn"
                label={attentionLabel}
                className={CAPTAIN_STATUS_PILL_SHEET}
              />
            ) : null}
            <SheetDescription className="captain-type-meta text-pretty text-muted-foreground">
              {names.legal ?? identity ?? copy.connectSafetyWhisper}
            </SheetDescription>
            {accessSandbox ? (
              <p className="captain-type-meta text-pretty text-muted-foreground">
                {copy.accessSandboxNote}
              </p>
            ) : null}
          </SheetHeader>

          <div className="min-h-0 flex-1 space-y-8 overflow-y-auto px-5 py-5">
            <div className="space-y-4">
              {names.legal && identity ? (
                <div className="space-y-0.5">
                  <p className="captain-type-label text-muted-foreground">
                    {copy.sectionTitle}
                  </p>
                  <p className="text-sm leading-snug text-pretty text-foreground">
                    {identity}
                  </p>
                </div>
              ) : null}
              {lastSynced ? (
                <div className="space-y-0.5">
                  <p className="captain-type-label text-muted-foreground">
                    {copy.lastSynced}
                  </p>
                  <p className="text-sm leading-snug text-pretty text-foreground">
                    {lastSynced}
                  </p>
                </div>
              ) : null}
            </div>

            {bankAisOffersAccountTypeChanges(
              group?.connections[0]?.provider,
            ) ? (
              <BankAisConnectScopeList
                copy={copy}
                linkedScopes={linkedScopes}
                leftoverScopes={leftover}
                notIncludedScopes={notIncludedScopes}
                notIncludedLabel={(scope) =>
                  copy.toastAddScopeUnavailable(copy.scopeTitle(scope))
                }
                canAdd={Boolean(addMoreTargetId) && !pendingDisconnect}
                canRemove={Boolean(addMoreTargetId) && !pendingDisconnect}
                disconnectPending={pendingDisconnect}
                busy={rowBusy}
                onAddScopes={onAddScopes}
                onRemoveScopes={onRemoveScopes}
              />
            ) : null}

            {pendingDisconnect ? (
              <p className="captain-type-meta text-muted-foreground">
                {copy.disconnectPendingHint}
              </p>
            ) : null}
            {downloadFailed ? (
              <p className="captain-type-meta text-muted-foreground">
                {copy.downloadFailedNote}
              </p>
            ) : null}

            {fetching && holenSession.lines.length > 0 ? (
              <BankAisHolenProgress
                title={copy.syncProgressTitle}
                body={copy.syncProgressBody}
                lines={holenSession.lines}
                elapsedLabel={copy.syncElapsed}
                labelFor={(phase) =>
                  phase === "syncing"
                    ? copy.syncAccountSyncing
                    : phase === "done"
                      ? copy.syncAccountDone
                      : phase === "failed"
                        ? copy.syncAccountFailed
                        : copy.syncAccountWaiting
                }
              />
            ) : null}
            <div className="accounts-hub-watch-tools">
              {showHolen ? (
                <AccountsHubActionButton
                  type="button"
                  actionVariant="tertiary"
                  leading={
                    fetching ? (
                      <Loader2 className="size-3 animate-spin" aria-hidden />
                    ) : (
                      <RefreshCw className="size-3" aria-hidden />
                    )
                  }
                  disabled={rowBusy}
                  onClick={onHolen}
                >
                  {holenLabel}
                </AccountsHubActionButton>
              ) : null}
              {showRelink ? (
                <AccountsHubActionButton
                  type="button"
                  actionVariant="tertiary"
                  leading={<Landmark className="size-3" aria-hidden />}
                  disabled={rowBusy}
                  onClick={onRelink}
                >
                  {copy.mapChooseAccounts}
                </AccountsHubActionButton>
              ) : null}
              {showRenew ? (
                <AccountsHubActionButton
                  type="button"
                  actionVariant="primary"
                  leading={
                    renewBusy ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Landmark className="size-4" aria-hidden />
                    )
                  }
                  disabled={rowBusy}
                  onClick={onRenew}
                >
                  {copy.renewAccess}
                </AccountsHubActionButton>
              ) : null}
              <AccountsHubActionButton
                type="button"
                actionVariant="tertiary"
                leading={
                  disconnectBusy ? (
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                  ) : (
                    <Unplug className="size-3" aria-hidden />
                  )
                }
                disabled={rowBusy}
                data-testid="bank-ais-disconnect-bank"
                onClick={() => {
                  if (pendingDisconnect) {
                    onDisconnect();
                    return;
                  }
                  setDisconnectOpen(true);
                }}
              >
                {copy.disconnect}
              </AccountsHubActionButton>
              {preview && (preview.revoked || pendingDisconnect) ? (
                <AccountsHubActionButton
                  type="button"
                  actionVariant="tertiary"
                  disabled={rowBusy}
                  data-testid="bank-ais-wipe"
                  onClick={() => {
                    setWipeConfirm("");
                    setWipeOpen(true);
                  }}
                >
                  {copy.wipeCta}
                </AccountsHubActionButton>
              ) : null}
              {wipeBatches
                .filter(
                  (batch) =>
                    !batch.restoredAt &&
                    batch.canRestore &&
                    group != null &&
                    bankAisWipeBatchMatchesVendorGroup(batch, group),
                )
                .map((batch) => (
                  <AccountsHubActionButton
                    key={batch.id}
                    type="button"
                    actionVariant="tertiary"
                    disabled={rowBusy}
                    data-testid="bank-ais-wipe-restore"
                    onClick={() => {
                      void captainFetchJson(
                        withHouseholdPersonQuery(
                          `/api/bank-ais/wipe-batches/${batch.id}/restore`,
                        ),
                        { method: "POST" },
                      )
                        .then(() => {
                          dispatchAccountsRowsRefresh();
                          toast.message(copy.toastWipeRestored);
                          setWipeBatches((prev) =>
                            prev.map((row) =>
                              row.id === batch.id
                                ? {
                                    ...row,
                                    restoredAt: new Date().toISOString(),
                                  }
                                : row,
                            ),
                          );
                        })
                        .catch(() => {
                          toast.error(copy.toastDisconnectFailed);
                        });
                    }}
                  >
                    {copy.restoreWipe}
                  </AccountsHubActionButton>
                ))}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={disconnectOpen}
        onOpenChange={(next) => {
          if (disconnectBusy) return;
          setDisconnectOpen(next);
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.disconnectTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {copy.disconnectDescription}
            </AlertDialogDescription>
            {preview && preview.accounts.length > 0 ? (
              <ul className="list-disc space-y-1 pl-5 text-left captain-type-meta text-muted-foreground">
                <li>{copy.disconnectAccounts(preview.accounts.length)}</li>
                {preview.accounts.map((row) => (
                  <li key={row.id}>{row.name}</li>
                ))}
                <li>{copy.disconnectUndoHint}</li>
              </ul>
            ) : (
              <p className="captain-type-meta text-muted-foreground">
                {copy.disconnectUndoHint}
              </p>
            )}
            <Link
              href={BANK_AIS_DISCONNECT_HELP_HREF}
              className="captain-touch captain-focus-ring inline-flex min-h-11 items-center captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {copy.disconnectHelpLink}
            </Link>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={disconnectBusy}
              className={CAPTAIN_DIALOG_ACTION_CLASS}
            >
              {copy.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              className={cn(
                CAPTAIN_DIALOG_ACTION_CLASS,
                LOGBOOK_FORM_BTN_DESTRUCTIVE,
              )}
              disabled={disconnectBusy}
              aria-busy={disconnectBusy}
              data-testid="bank-ais-disconnect-confirm"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onDisconnect();
                setDisconnectOpen(false);
              }}
            >
              {disconnectBusy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : null}
              {copy.disconnect}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={wipeOpen}
        onOpenChange={(next) => {
          if (rowBusy) return;
          setWipeOpen(next);
          if (!next) setWipeConfirm("");
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.wipeTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {copy.wipeDescription}
            </AlertDialogDescription>
            {preview ? (
              <p className="captain-type-meta text-muted-foreground">
                {copy.wipeCounts(preview.cashCount, preview.logbookCount)}
              </p>
            ) : null}
          </AlertDialogHeader>
          <label className="space-y-1.5 text-left">
            <span className="captain-type-label text-muted-foreground">
              {copy.wipeConfirmLabel(shortName)}
            </span>
            <input
              className="captain-input h-11 captain-touch w-full"
              value={wipeConfirm}
              onChange={(event) => setWipeConfirm(event.target.value)}
              autoComplete="off"
              data-testid="bank-ais-wipe-confirm-input"
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={rowBusy}
              className={CAPTAIN_DIALOG_ACTION_CLASS}
            >
              {copy.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              className={cn(
                CAPTAIN_DIALOG_ACTION_CLASS,
                LOGBOOK_FORM_BTN_DESTRUCTIVE,
              )}
              disabled={
                rowBusy ||
                !originId ||
                !bankAisWipeConfirmMatches(wipeConfirm, shortName)
              }
              data-testid="bank-ais-wipe-confirm"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!originId) return;
                void captainFetchJson(
                  withHouseholdPersonQuery(
                    `/api/bank-ais/connections/${originId}/wipe`,
                  ),
                  {
                    method: "POST",
                    body: JSON.stringify({ confirm: wipeConfirm }),
                  },
                )
                  .then(() => {
                    setWipeOpen(false);
                    setWipeConfirm("");
                    setSafetyEpoch((n) => n + 1);
                    dispatchAccountsRowsRefresh();
                    toast.message(copy.toastWiped);
                  })
                  .catch(() => {
                    toast.error(copy.toastDisconnectFailed);
                  });
              }}
            >
              {copy.wipeCta}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
