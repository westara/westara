"use client";

import { Loader2, RefreshCw, Unplug } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountsHubActionButton } from "@/components/captain/accounts-hub-action-button";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { EtoroConnectSheet } from "@/components/captain/etoro-connect/etoro-connect-sheet";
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
import { useEtoroConnectCopy } from "@/hooks/use-etoro-connect-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import type { CaptainStatusTone } from "@/lib/captain/core/status-pill-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import {
  etoroConnectCashSkipToast,
  etoroConnectSkippedLine,
  etoroConnectSyncToastInput,
  mapEtoroConnectClientError,
  mapEtoroConnectLastError,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-shared";
import { runEtoroConnectHolenSync } from "@/lib/captain/etoro-connect/etoro-connect-holen-shared";
import {
  ETORO_CONNECT_HELP_HREF,
  type EtoroConnectConnectionPublic,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type EtoroConnectStatusProps = {
  accountId: string;
  onAccountsChanged?: () => void;
  /** Nest under Bank — no second section heading. */
  embedded?: boolean;
  /** Integrations manage sheet already owns the title. */
  hideChrome?: boolean;
};

export function EtoroConnectStatus({
  accountId,
  onAccountsChanged,
  embedded = false,
  hideChrome = false,
}: EtoroConnectStatusProps) {
  const copy = useEtoroConnectCopy();
  const formatLocale = useFormatLocale();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const [connection, setConnection] =
    useState<EtoroConnectConnectionPublic | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  /** True when status probe failed — do not imply “connect is off”. */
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
            connection: EtoroConnectConnectionPublic | null;
          }>(
            withHouseholdPersonQuery(
              `/api/etoro-connect/status?accountId=${encodeURIComponent(forAccountId)}`,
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
          mapEtoroConnectClientError(err.message, err.status, copy, err.code),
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
        const data = await runEtoroConnectHolenSync([connection]);
        const toastInput = etoroConnectSyncToastInput(data);
        showCaptainResultToast(copy.syncedModel(toastInput, data.anyPartial));
        const cashSkip = etoroConnectCashSkipToast(data.cashSkipReason, copy);
        if (cashSkip) toast.message(cashSkip);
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
          withHouseholdPersonQuery("/api/etoro-connect/disconnect"),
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
  const skipBuckets = {
    copy: isCashShell ? 0 : (connection?.lastSkipCopy ?? 0),
    leverage: isCashShell ? 0 : (connection?.lastSkipLeverage ?? 0),
    cfd: isCashShell ? 0 : (connection?.lastSkipCfd ?? 0),
  };
  const skippedLine = isCashShell
    ? null
    : etoroConnectSkippedLine(skipBuckets, copy);
  const skippedUnmapped = isCashShell ? 0 : (connection?.lastSkipUnmapped ?? 0);

  const lastErrorDisplay = connection
    ? mapEtoroConnectLastError(connection.lastError, copy)
    : null;

  return (
    <div className="space-y-3">
      {hideChrome ? null : embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base font-medium leading-snug text-foreground sm:text-sm">
            {copy.sectionTitle}
          </p>
          <CaptainStatusPill tone={statusTone} label={statusLabel} compact />
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="bridge-section-label">{copy.sectionTitle}</p>
          <CaptainStatusPill tone={statusTone} label={statusLabel} compact />
        </div>
      )}

      {!connection && statusProbeFailed ? (
        <div className="space-y-2.5">
          <p className="captain-type-meta leading-relaxed text-muted-foreground">
            {copy.statusLoadFailed}
          </p>
          <AccountsHubActionButton
            type="button"
            actionVariant="secondary"
            leading={
              loading || busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-4" aria-hidden />
              )
            }
            disabled={loading || busy}
            onClick={() => void refresh()}
          >
            {copy.statusRetry}
          </AccountsHubActionButton>
        </div>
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
              {copy.connectCta}
            </AccountsHubActionButton>
          ) : null}
        </div>
      ) : (
        <div
          className={
            hideChrome
              ? "space-y-3"
              : "space-y-3 rounded-lg border border-border/40 bg-muted/10 px-4 py-3.5"
          }
        >
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="captain-type-meta text-muted-foreground">
                {copy.fingerprint}
              </dt>
              <dd className="min-w-0 text-right font-mono text-sm tabular-nums">
                {connection.username ?? `••••${connection.cidLast4}`}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="captain-type-meta text-muted-foreground">
                {copy.lastSynced}
              </dt>
              <dd className="text-right captain-type-meta tabular-nums text-muted-foreground">
                {connection.lastSyncedAt
                  ? formatDateTime(connection.lastSyncedAt, formatLocale)
                  : copy.neverSynced}
              </dd>
            </div>
            {isCashShell ? (
              <p className="captain-type-meta text-muted-foreground">
                {connection.childKind === "copy"
                  ? copy.copyShellHint
                  : copy.cashShellHint}
              </p>
            ) : null}
            {skippedLine ? (
              <p className="captain-type-meta text-muted-foreground">
                {skippedLine}
              </p>
            ) : null}
            {skippedUnmapped > 0 ? (
              <p className="captain-type-meta text-muted-foreground">
                {copy.skippedUnmappedLine(skippedUnmapped)}
              </p>
            ) : null}
            {!isCashShell && connection.openQtyGap ? (
              <p className="captain-type-meta text-amber-800 dark:text-amber-200">
                {copy.openGap}
              </p>
            ) : null}
            {!isCashShell && lastErrorDisplay ? (
              <p
                className={
                  lastErrorDisplay.severity === "soft"
                    ? "pt-0.5 captain-type-meta leading-snug text-muted-foreground"
                    : "pt-0.5 captain-type-meta leading-snug text-amber-800 dark:text-amber-200"
                }
              >
                {lastErrorDisplay.text}
              </p>
            ) : null}
          </dl>
          <div className="accounts-hub-watch-tools">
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
              disabled={busy || !syncEnabled}
              onClick={() => void onSync()}
            >
              {connection.childKind === "cash"
                ? copy.syncNowCash
                : copy.syncNow}
            </AccountsHubActionButton>
            {isCashShell ? null : (
              <AccountsHubActionButton
                type="button"
                actionVariant="tertiary"
                leading={<Unplug className="size-3" aria-hidden />}
                disabled={busy}
                onClick={() => {
                  setWipeImports(false);
                  setDisconnectOpen(true);
                }}
              >
                {copy.disconnect}
              </AccountsHubActionButton>
            )}
          </div>
        </div>
      )}

      <CaptainHelpTopicLink
        href={ETORO_CONNECT_HELP_HREF}
        label={copy.helpLink}
        ariaLabel={copy.helpLink}
      />

      <EtoroConnectSheet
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
          if (busy) return;
          setDisconnectOpen(open);
          if (!open) setWipeImports(false);
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.disconnectTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {copy.disconnectDescription}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="captain-touch captain-focus-ring flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border/50 bg-muted/15 px-3 py-2.5 text-sm">
            <input
              type="checkbox"
              className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
              checked={wipeImports}
              onChange={(e) => setWipeImports(e.target.checked)}
              disabled={busy}
            />
            <span className="min-w-0 space-y-0.5">
              <span className="block font-medium text-pretty text-foreground">
                {copy.wipeLabel}
              </span>
              <span className="block captain-type-meta leading-snug text-pretty text-muted-foreground">
                {copy.wipeImportsHint}
              </span>
            </span>
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={busy}
              className={CAPTAIN_DIALOG_ACTION_CLASS}
            >
              {copy.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant={wipeImports ? "destructive" : "default"}
              className={cn(
                CAPTAIN_DIALOG_ACTION_CLASS,
                !wipeImports &&
                  "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
              )}
              disabled={busy}
              aria-busy={busy}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void confirmDisconnect();
              }}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : null}
              {copy.disconnect}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
