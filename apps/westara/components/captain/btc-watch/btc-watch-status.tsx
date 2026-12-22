"use client";

/**
 * Watch-only section on btc_wallet account detail — quiet meta; gold only for Connect.
 * Disconnect uses a confirm dialog (wipe option only at decision time).
 */

import { Bitcoin, Loader2, RefreshCw, Unplug } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountsHubActionButton } from "@/components/captain/accounts-hub-action-button";
import { BtcWatchConnectSheet } from "@/components/captain/btc-watch/btc-watch-connect-sheet";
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
import { useBtcWatchCopy } from "@/hooks/use-btc-watch-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import type { BtcWalletChain } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  mapBtcWatchClientError,
  mapBtcWatchLastError,
} from "@/lib/captain/btc-watch/btc-watch-copy-shared";
import type { BtcWatchConnectionPublic } from "@/lib/captain/btc-watch/btc-watch-shared";
import { satsToBtcQuantity } from "@/lib/captain/btc-watch/btc-watch-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import type { CaptainStatusTone } from "@/lib/captain/core/status-pill-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type BtcWatchStatusProps = {
  accountId: string;
  /** Account chain. A blank legacy wallet stays SHA-256 Bitcoin. */
  chain?: BtcWalletChain;
  /**
   * Notify parent hub of watch-only link state (drives funding CTA).
   * `true` connected · `false` not · `null` loading or status probe failed.
   */
  onConnectionChange?: (connected: boolean | null) => void;
  onAccountsChanged?: () => void;
};

export function BtcWatchStatus({
  accountId,
  chain = "bitcoin",
  onConnectionChange,
  onAccountsChanged,
}: BtcWatchStatusProps) {
  const copy = useBtcWatchCopy();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const [connection, setConnection] = useState<BtcWatchConnectionPublic | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  /** True when status probe failed — do not imply “no zpub” / show Connect. */
  const [statusProbeFailed, setStatusProbeFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [wipeImports, setWipeImports] = useState(false);
  const onConnectionChangeRef = useRef(onConnectionChange);
  const onAccountsChangedRef = useRef(onAccountsChanged);
  const accountIdRef = useRef(accountId);

  useEffect(() => {
    onConnectionChangeRef.current = onConnectionChange;
  }, [onConnectionChange]);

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
    // Parent treats null as “unknown” — hide manual funding while we probe.
    onConnectionChangeRef.current?.(null);
    await withBusy(
      setLoading,
      async () => {
        try {
          const res = await fetch(
            `/api/btc-watch/status?accountId=${encodeURIComponent(forAccountId)}`,
          );
          if (!res.ok) {
            if (accountIdRef.current !== forAccountId) return;
            setConnection(null);
            setStatusProbeFailed(true);
            onConnectionChangeRef.current?.(null);
            return;
          }
          const data = (await res.json()) as {
            connection: BtcWatchConnectionPublic | null;
          };
          if (accountIdRef.current !== forAccountId) return;
          setConnection(data.connection);
          setStatusProbeFailed(false);
          // Treat active/error as linked; public status only returns live rows.
          onConnectionChangeRef.current?.(Boolean(data.connection));
        } catch {
          if (accountIdRef.current !== forAccountId) return;
          setConnection(null);
          setStatusProbeFailed(true);
          // Fail closed: keep funding hidden until a successful status read.
          onConnectionChangeRef.current?.(null);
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
      // Drop parent link to this mount so a late fetch cannot unlock CTAs.
      onConnectionChangeRef.current?.(null);
    };
  }, [refresh]);

  async function onSync() {
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{
          result?: { imported: number; partial?: boolean };
        }>("/api/btc-watch/sync", {
          method: "POST",
          body: JSON.stringify({ accountId }),
        });
        const imported = data.result?.imported ?? 0;
        if (data.result?.partial) {
          toast.message(copy.toastSyncedPartial(imported));
        } else {
          toast.success(copy.toastSynced(imported));
        }
        await refresh();
        notifyAccountsChanged();
      } catch (err) {
        if (err instanceof CaptainFetchError) {
          toast.error(
            localizeError(
              mapBtcWatchClientError(err.message, err.status, copy, chain),
            ),
          );
        } else {
          toastCaptainError(copy.toastSyncFailed, err);
        }
      }
    });
  }

  async function confirmDisconnect() {
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{ wipedImports?: number }>(
          "/api/btc-watch/disconnect",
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
        onConnectionChangeRef.current?.(false);
        setWipeImports(false);
        setDisconnectOpen(false);
        notifyAccountsChanged();
      } catch (err) {
        if (err instanceof CaptainFetchError) {
          toast.error(
            localizeError(
              mapBtcWatchClientError(err.message, err.status, copy, chain),
            ),
          );
        } else {
          toastCaptainError(copy.toastConnectFailed, err);
        }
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

  let balanceBtc: string | null = null;
  if (connection) {
    try {
      balanceBtc = satsToBtcQuantity(BigInt(connection.balanceSats));
    } catch {
      balanceBtc = null;
    }
  }

  const lastErrorDisplay = connection
    ? mapBtcWatchLastError(connection.lastError, copy, chain)
    : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="bridge-section-label">{copy.sectionTitle}</p>
        <CaptainStatusPill tone={statusTone} label={statusLabel} compact />
      </div>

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
            {copy.neverSeed}
          </p>
          <AccountsHubActionButton
            type="button"
            actionVariant="primary"
            leading={<Bitcoin className="size-4" aria-hidden />}
            onClick={() => setConnectOpen(true)}
          >
            {copy.connectCta}
          </AccountsHubActionButton>
        </div>
      ) : (
        <div className="space-y-3 rounded-lg border border-border/40 bg-muted/10 px-4 py-3.5">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="captain-type-meta text-muted-foreground">
                {copy.fingerprint}
              </dt>
              <dd className="min-w-0 break-all text-right font-mono text-sm tabular-nums text-foreground">
                {connection.fingerprint}
              </dd>
            </div>
            {balanceBtc != null ? (
              <div className="flex justify-between gap-3">
                <dt className="captain-type-meta text-muted-foreground">
                  {copy.balance}
                </dt>
                <dd className="font-mono text-sm tabular-nums text-foreground">
                  {balanceBtc}
                </dd>
              </div>
            ) : null}
            <div className="flex justify-between gap-3">
              <dt className="captain-type-meta text-muted-foreground">
                {copy.indexerLabel}
              </dt>
              <dd className="min-w-0 truncate text-right captain-type-meta text-muted-foreground">
                {connection.indexerDisplayHost
                  ? copy.indexerCustom(connection.indexerDisplayHost)
                  : chain === "xbt"
                    ? copy.indexerXbt
                    : copy.indexerPlatform}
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
            {lastErrorDisplay ? (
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
              disabled={busy}
              onClick={() => void onSync()}
            >
              {copy.syncNow}
            </AccountsHubActionButton>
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
          </div>
        </div>
      )}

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
                {copy.wipeImportsLabel}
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

      <BtcWatchConnectSheet
        open={connectOpen}
        accountId={accountId}
        chain={chain}
        onOpenChange={setConnectOpen}
        onConnected={() => {
          void refresh();
          notifyAccountsChanged();
        }}
      />
    </div>
  );
}
