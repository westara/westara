"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { ProfileSettingsRow } from "@/components/captain/profile-section-card";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { signInWithOauth } from "@/lib/auth/auth-oauth-signin-client";
import type { OauthUnlinkProvider } from "@/lib/auth/oauth-unlink-policy-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";

type ConnectedAccount = {
  provider: OauthUnlinkProvider;
  providerAccountId: string;
};

type ConnectedAccountsPayload = {
  accounts: ConnectedAccount[];
  googleEnabled: boolean;
  appleEnabled: boolean;
};

const QUERY_KEY = ["settings", "connected-accounts"] as const;

export function ConnectedAccountsSettings() {
  const copy = useProfileCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [busy, setBusy] = useState<OauthUnlinkProvider | null>(null);
  const [unlinkProvider, setUnlinkProvider] =
    useState<OauthUnlinkProvider | null>(null);

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const result = await captainFetchJson<ConnectedAccountsPayload>(
        "/api/settings/connected-accounts",
      );
      return {
        accounts: result.accounts ?? [],
        googleEnabled: result.googleEnabled === true,
        appleEnabled: result.appleEnabled === true,
      };
    },
  });

  const data = query.data;
  if (!data) return null;
  if (!data.googleEnabled && !data.appleEnabled && data.accounts.length === 0) {
    return null;
  }

  const linked = new Set(data.accounts.map((row) => row.provider));

  async function connect(provider: OauthUnlinkProvider) {
    setBusy(provider);
    try {
      await captainFetchJson("/api/settings/connected-accounts/link", {
        method: "POST",
        body: JSON.stringify({ provider }),
      });
      const result = await signInWithOauth({
        provider,
        callbackUrl: "/settings/security",
      });
      if (!result.ok) {
        await captainFetchJson("/api/settings/connected-accounts/link", {
          method: "DELETE",
        }).catch(() => undefined);
        toastCaptainError(
          copy.connectedAccounts.toasts.linkFailed,
          new Error(result.errorCode),
        );
        setBusy(null);
      }
    } catch (err) {
      await captainFetchJson("/api/settings/connected-accounts/link", {
        method: "DELETE",
      }).catch(() => undefined);
      setBusy(null);
      toastCaptainError(copy.connectedAccounts.toasts.linkFailed, err);
    }
  }

  async function unlink(provider: OauthUnlinkProvider) {
    setBusy(provider);
    try {
      await captainFetchJson("/api/settings/connected-accounts", {
        method: "DELETE",
        body: JSON.stringify({ provider }),
      });
      captainToast.success(copy.connectedAccounts.toasts.unlinked);
      setUnlinkProvider(null);
      await query.refetch();
    } catch (err) {
      toastCaptainError(copy.connectedAccounts.toasts.unlinkFailed, err);
    } finally {
      setBusy(null);
    }
  }

  const googleVisible = data.googleEnabled || linked.has("google");

  function row(provider: OauthUnlinkProvider, enabled: boolean) {
    if (!enabled && !linked.has(provider)) return null;
    const label =
      provider === "google"
        ? copy.connectedAccounts.google
        : copy.connectedAccounts.apple;
    const isLinked = linked.has(provider);
    const description =
      !isLinked && provider === "google"
        ? copy.connectedAccounts.googleHint
        : undefined;
    const anchorId =
      provider === "google" || !googleVisible
        ? "profile-connected-accounts"
        : undefined;
    return (
      <ProfileSettingsRow
        key={provider}
        id={anchorId}
        label={label}
        description={description}
      >
        <div className="flex items-center justify-end gap-3">
          {isLinked ? (
            <>
              <CaptainStatusPill
                tone="ok"
                label={copy.connectedAccounts.connected}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="captain-touch h-9"
                disabled={busy !== null}
                onClick={() => setUnlinkProvider(provider)}
              >
                {copy.connectedAccounts.disconnect}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="captain-button-outline captain-touch h-9"
              disabled={busy !== null}
              onClick={() => void connect(provider)}
            >
              {busy === provider
                ? copy.connectedAccounts.connecting
                : copy.connectedAccounts.connect}
            </Button>
          )}
        </div>
      </ProfileSettingsRow>
    );
  }

  const unlinkLabel =
    unlinkProvider === "apple"
      ? copy.connectedAccounts.apple
      : copy.connectedAccounts.google;

  return (
    <>
      {row("google", data.googleEnabled)}
      {row("apple", data.appleEnabled)}
      <CaptainConfirmDialog
        open={unlinkProvider !== null}
        onOpenChange={(open) => {
          if (!open) setUnlinkProvider(null);
        }}
        title={copy.connectedAccounts.confirmUnlinkTitle(unlinkLabel)}
        description={copy.connectedAccounts.confirmUnlinkDesc}
        confirmLabel={copy.connectedAccounts.confirmUnlink}
        cancelLabel={copy.common.cancel}
        onConfirm={() => {
          if (unlinkProvider) void unlink(unlinkProvider);
        }}
        loading={busy !== null}
        variant="destructive"
      />
    </>
  );
}
