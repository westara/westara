"use client";

import { Loader2, RefreshCw, Unplug } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountsHubActionButton } from "@/components/captain/accounts-hub-action-button";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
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
import { useImportCopy } from "@/hooks/use-import-copy";
import { useWealthapiConnectCopy } from "@/hooks/use-wealthapi-connect-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import type { CaptainStatusTone } from "@/lib/captain/core/status-pill-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { runWealthapiConnectHolenSync } from "@/lib/captain/wealthapi-connect/wealthapi-connect-holen-shared";
import {
  WEALTHAPI_CONNECT_HELP_HREF,
  type WealthapiConnectConnectionPublic,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type Props = {
  accountId: string;
  onAccountsChanged?: () => void;
  embedded?: boolean;
  hideChrome?: boolean;
};

export function WealthapiConnectStatus({
  accountId,
  onAccountsChanged,
  embedded = false,
  hideChrome = false,
}: Props) {
  const copy = useWealthapiConnectCopy();
  const importCopy = useImportCopy();
  const formatLocale = useFormatLocale();
  const { toastCaptainError } = useCaptainErrorToast();
  const [connection, setConnection] =
    useState<WealthapiConnectConnectionPublic | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [wipeImports, setWipeImports] = useState(false);
  const onAccountsChangedRef = useRef(onAccountsChanged);

  useEffect(() => {
    onAccountsChangedRef.current = onAccountsChanged;
  }, [onAccountsChanged]);

  const refresh = useCallback(async () => {
    try {
      const data = await captainFetchJson<{
        enabled?: boolean;
        syncEnabled?: boolean;
        connection?: WealthapiConnectConnectionPublic | null;
      }>(
        withHouseholdPersonQuery(
          `/api/wealthapi-connect/status?accountId=${encodeURIComponent(accountId)}`,
        ),
      );
      setEnabled(Boolean(data.enabled));
      setSyncEnabled(data.syncEnabled !== false);
      setConnection(data.connection ?? null);
    } catch {
      setConnection(null);
    } finally {
      setLoading(false);
    }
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

  if (loading || (!enabled && !connection)) return null;
  if (!connection) return null;

  const live = connection;
  const tone: CaptainStatusTone =
    live.status === "active" ? "ok" : live.status === "error" ? "warn" : "idle";
  const label =
    live.status === "active"
      ? copy.connected
      : live.status === "pending"
        ? copy.pending
        : copy.error;

  async function onHolen() {
    await withBusy(setBusy, async () => {
      try {
        const result = await runWealthapiConnectHolenSync([live]);
        if (result.anyPartial) {
          toast.message(copy.toastSyncedPartial(result.imported));
        } else {
          toast.success(copy.toastSynced(result.imported));
        }
        if (live.openQtyGap) toast.message(copy.skipGap);
        await refresh();
        onAccountsChangedRef.current?.();
        dispatchAccountsRowsRefresh();
      } catch (err) {
        toastCaptainError(copy.toastSyncFailed, err);
      }
    });
  }

  async function onDisconnect() {
    await withBusy(setBusy, async () => {
      try {
        await captainFetchJson(
          withHouseholdPersonQuery("/api/wealthapi-connect/disconnect"),
          {
            method: "POST",
            body: JSON.stringify({
              accountId,
              wipeImportedHistory: wipeImports,
            }),
          },
        );
        setDisconnectOpen(false);
        await refresh();
        onAccountsChangedRef.current?.();
        dispatchAccountsRowsRefresh();
      } catch (err) {
        toastCaptainError(copy.toastConnectFailed, err);
      }
    });
  }

  return (
    <div className={embedded ? "space-y-3" : "space-y-2"}>
      <div className="flex flex-wrap items-center gap-2">
        {hideChrome ? null : (
          <>
            <CaptainStatusPill tone={tone} label={label} compact />
            <span className="captain-type-meta text-muted-foreground">
              {live.brandLabel}
            </span>
          </>
        )}
        {live.lastSyncedAt ? (
          <span className="captain-type-meta text-muted-foreground">
            {copy.lastSynced(formatDateTime(live.lastSyncedAt, formatLocale))}
          </span>
        ) : (
          <span className="captain-type-meta text-muted-foreground">
            {copy.neverSynced}
          </span>
        )}
      </div>
      <div className="accounts-hub-watch-tools">
        {syncEnabled && !live.cashShell ? (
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
            onClick={() => void onHolen()}
          >
            {copy.holen}
          </AccountsHubActionButton>
        ) : null}
        {!live.cashShell ? (
          <AccountsHubActionButton
            type="button"
            actionVariant="tertiary"
            leading={<Unplug className="size-3" aria-hidden />}
            disabled={busy}
            onClick={() => setDisconnectOpen(true)}
          >
            {copy.disconnect}
          </AccountsHubActionButton>
        ) : null}
      </div>

      <CaptainHelpTopicLink
        href={WEALTHAPI_CONNECT_HELP_HREF}
        label={importCopy.quickImport.helpLink}
        ariaLabel={importCopy.quickImport.helpLinkAria}
      />

      <AlertDialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.disconnect}</AlertDialogTitle>
            <AlertDialogDescription>
              {copy.disconnectConfirm}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={wipeImports}
              onChange={(e) => setWipeImports(e.target.checked)}
            />
            {copy.wipeLabel}
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={CAPTAIN_DIALOG_ACTION_CLASS}
              onClick={() => void onDisconnect()}
            >
              {copy.disconnect}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
