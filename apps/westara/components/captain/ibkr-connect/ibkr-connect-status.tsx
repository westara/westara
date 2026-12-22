"use client";

import { Loader2, RefreshCw, Unplug } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountsHubActionButton } from "@/components/captain/accounts-hub-action-button";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { IbkrConnectSheet } from "@/components/captain/ibkr-connect/ibkr-connect-sheet";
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
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIbkrConnectCopy } from "@/hooks/use-ibkr-connect-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import type { CaptainStatusTone } from "@/lib/captain/core/status-pill-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import {
  ibkrConnectSkippedLine,
  ibkrConnectSyncToast,
  mapIbkrConnectClientError,
  mapIbkrConnectLastError,
} from "@/lib/captain/ibkr-connect/ibkr-connect-copy-shared";
import { runIbkrConnectHolenSync } from "@/lib/captain/ibkr-connect/ibkr-connect-holen-shared";
import {
  IBKR_CONNECT_HELP_HREF,
  type IbkrConnectConnectionPublic,
} from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type IbkrConnectStatusProps = {
  accountId: string;
  onAccountsChanged?: () => void;
  embedded?: boolean;
  hideChrome?: boolean;
};

export function IbkrConnectStatus({
  accountId,
  onAccountsChanged,
  embedded = false,
  hideChrome = false,
}: IbkrConnectStatusProps) {
  const copy = useIbkrConnectCopy();
  const formatLocale = useFormatLocale();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const locale = formatLocale.startsWith("de") ? "de" : "en";
  const [connection, setConnection] =
    useState<IbkrConnectConnectionPublic | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [statusProbeFailed, setStatusProbeFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [wipeImports, setWipeImports] = useState(false);
  const onAccountsChangedRef = useRef(onAccountsChanged);
  const accountIdRef = useRef(accountId);

  useEffect(() => {
    onAccountsChangedRef.current = onAccountsChanged;
  }, [onAccountsChanged]);

  const notifyAccountsChanged = useCallback(() => {
    dispatchAccountsRowsRefresh();
    onAccountsChangedRef.current?.();
  }, []);

  useEffect(() => {
    accountIdRef.current = accountId;
  }, [accountId]);

  const refresh = useCallback(async () => {
    const forAccountId = accountId;
    setStatusProbeFailed(false);
    await withBusy(
      setLoading,
      async () => {
        try {
          const data = await captainFetchJson<{
            enabled?: boolean;
            syncEnabled?: boolean;
            connection: IbkrConnectConnectionPublic | null;
          }>(
            withHouseholdPersonQuery(
              `/api/ibkr-connect/status?accountId=${encodeURIComponent(forAccountId)}`,
            ),
          );
          if (accountIdRef.current !== forAccountId) return;
          setEnabled(Boolean(data.enabled));
          setSyncEnabled(data.syncEnabled !== false);
          setConnection(data.connection);
          setStatusProbeFailed(false);
        } catch {
          if (accountIdRef.current !== forAccountId) return;
          setConnection(null);
          setStatusProbeFailed(true);
        }
      },
      { shouldClear: () => accountIdRef.current === forAccountId },
    );
  }, [accountId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void refresh();
    });
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  function toastMapped(err: unknown, fallback: string) {
    if (err instanceof CaptainFetchError) {
      toast.error(
        localizeError(
          mapIbkrConnectClientError(err.message, err.status, copy, err.code),
        ),
      );
      return;
    }
    toastCaptainError(fallback, err);
  }

  async function onSync() {
    if (!connection) return;
    await withBusy(setBusy, async () => {
      try {
        const data = await runIbkrConnectHolenSync([connection]);
        toast.message(
          ibkrConnectSyncToast(locale, data.imported, data.anyPartial),
        );
        await refresh();
        notifyAccountsChanged();
      } catch (err) {
        toastMapped(err, copy.toastSyncFailed);
      }
    });
  }

  async function confirmDisconnect() {
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{ wipedImports?: number }>(
          withHouseholdPersonQuery("/api/ibkr-connect/disconnect"),
          {
            method: "POST",
            body: JSON.stringify({
              accountId,
              wipeImportedHistory: wipeImports,
            }),
          },
        );
        const wiped = data.wipedImports ?? 0;
        toast.message(
          wipeImports
            ? copy.toastDisconnectedWiped(wiped)
            : copy.toastDisconnected,
        );
        setConnection(null);
        setWipeImports(false);
        setDisconnectOpen(false);
        notifyAccountsChanged();
      } catch (err) {
        toastMapped(err, copy.toastConnectFailed);
      }
    });
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 captain-type-meta text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        {copy.loading}
      </div>
    );
  }

  if (!enabled && !connection && !statusProbeFailed) return null;
  if (embedded && !connection && !statusProbeFailed) return null;

  const statusLabel = statusProbeFailed
    ? copy.statusError
    : connection?.status === "error"
      ? copy.statusError
      : connection
        ? copy.statusConnected
        : copy.statusNotConnected;
  const statusTone: CaptainStatusTone = statusProbeFailed
    ? "warn"
    : connection?.status === "error"
      ? "warn"
      : connection
        ? "ok"
        : "idle";
  const isCashShell = connection?.cashShell === true;
  const skippedLine =
    connection && !isCashShell
      ? ibkrConnectSkippedLine(locale, {
          skippedOptions: connection.lastSkipOptions ?? 0,
          skippedFutures: connection.lastSkipFutures ?? 0,
          skippedShorts: connection.lastSkipShorts ?? 0,
          skippedUnmapped: connection.lastSkipUnmapped ?? 0,
        })
      : "";
  const lastErrorDisplay = connection
    ? mapIbkrConnectLastError(connection.lastError, copy)
    : null;

  return (
    <div className="space-y-3">
      {hideChrome ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            className={
              embedded
                ? "text-base font-medium leading-snug text-foreground sm:text-sm"
                : "bridge-section-label"
            }
          >
            {copy.sectionTitle}
          </p>
          <CaptainStatusPill tone={statusTone} label={statusLabel} compact />
        </div>
      )}

      {!connection && statusProbeFailed ? (
        <AccountsHubActionButton
          type="button"
          actionVariant="secondary"
          leading={<RefreshCw className="size-4" aria-hidden />}
          disabled={busy}
          onClick={() => void refresh()}
        >
          {copy.statusRetry}
        </AccountsHubActionButton>
      ) : !connection ? (
        <div className="space-y-2.5">
          <p className="captain-type-meta leading-relaxed text-muted-foreground">
            {copy.neverWrite}
          </p>
          {enabled ? (
            <AccountsHubActionButton
              type="button"
              actionVariant="primary"
              onClick={() => setConnectOpen(true)}
            >
              {copy.connect}
            </AccountsHubActionButton>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="captain-type-meta text-muted-foreground">
            IBKR · {connection.accountLast4}
            {connection.lastSyncedAt
              ? ` · ${copy.lastSynced} ${formatDateTime(connection.lastSyncedAt, formatLocale)}`
              : null}
          </p>
          {lastErrorDisplay ? (
            <p className="captain-type-meta text-muted-foreground">
              {lastErrorDisplay}
            </p>
          ) : null}
          {skippedLine ? (
            <p className="captain-type-meta text-muted-foreground">
              {skippedLine}
            </p>
          ) : null}
          {!isCashShell && connection.openQtyGap ? (
            <p className="captain-type-meta text-amber-800 dark:text-amber-200">
              {copy.openGap}
            </p>
          ) : null}
          <div className="accounts-hub-watch-tools">
            {syncEnabled ? (
              <AccountsHubActionButton
                type="button"
                actionVariant="tertiary"
                leading={
                  busy ? (
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                  ) : (
                    <RefreshCw className="size-3" aria-hidden />
                  )
                }
                disabled={busy}
                onClick={() => void onSync()}
              >
                {copy.sync}
              </AccountsHubActionButton>
            ) : null}
            {isCashShell ? null : (
              <AccountsHubActionButton
                type="button"
                actionVariant="tertiary"
                leading={<Unplug className="size-3" aria-hidden />}
                disabled={busy}
                onClick={() => setDisconnectOpen(true)}
              >
                {copy.disconnect}
              </AccountsHubActionButton>
            )}
          </div>
        </div>
      )}

      <CaptainHelpTopicLink
        href={IBKR_CONNECT_HELP_HREF}
        label={copy.helpLink}
        ariaLabel={copy.helpLink}
      />

      <IbkrConnectSheet
        open={connectOpen}
        accountId={accountId}
        onOpenChange={setConnectOpen}
        onConnected={() => {
          void refresh();
          notifyAccountsChanged();
        }}
      />

      <AlertDialog
        open={disconnectOpen}
        onOpenChange={(open) => {
          setDisconnectOpen(open);
          if (!open) setWipeImports(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.disconnect}</AlertDialogTitle>
            <AlertDialogDescription>
              {copy.disconnectDescription}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-start gap-2 captain-type-meta">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={wipeImports}
              onChange={(e) => setWipeImports(e.target.checked)}
            />
            <span className="min-w-0 space-y-0.5">
              <span className="block text-foreground">{copy.wipeLabel}</span>
              <span className="block text-muted-foreground">
                {copy.wipeImportsHint}
              </span>
            </span>
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              className={CAPTAIN_DIALOG_ACTION_CLASS}
              onClick={() => void confirmDisconnect()}
            >
              {copy.disconnect}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
