"use client";

/**
 * Bank section on cash account detail — quiet meta; gold only for Connect / Renew.
 */

import { Combine, Landmark, Link2, Loader2, Unplug } from "lucide-react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { AccountsHubActionButton } from "@/components/captain/accounts-hub-action-button";
import { BankAisAccountFetchButtons } from "@/components/captain/bank-ais/bank-ais-account-fetch-buttons";
import { BankAisConnectScopeList } from "@/components/captain/bank-ais/bank-ais-connect-scope-list";
import { BankAisConnectSheet } from "@/components/captain/bank-ais/bank-ais-connect-sheet";
import { BankAisSafetyDisclosure } from "@/components/captain/bank-ais/bank-ais-safety-disclosure";
import { BankAisStatusDialogs } from "@/components/captain/bank-ais/bank-ais-status-dialogs";
import { EtoroConnectStatus } from "@/components/captain/etoro-connect/etoro-connect-status";
import { IbkrConnectStatus } from "@/components/captain/ibkr-connect/ibkr-connect-status";
import { PlanUpgradeRescueCard } from "@/components/captain/plan-upgrade-rescue-card";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { WealthapiConnectStatus } from "@/components/captain/wealthapi-connect/wealthapi-connect-status";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useBankAisHolenSession } from "@/hooks/use-bank-ais-holen-session";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useHasFeature } from "@/hooks/use-entitlements";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  buildPlanUpgradeRescuePanel,
  type PlanUpgradeRescuePanel,
  planUpgradeRescueFromApiError,
} from "@/lib/billing/plan-upgrade-rescue-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { formatBankAisRemoteHeading } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";

import {
  bankAisChromeConfigured,
  bankAisChromeEntitled,
  bankAisHubConnectOffer,
} from "@/lib/captain/bank-ais/bank-ais-chrome-shared";
import {
  bankAisDepotTapeDisplayNote,
  bankAisDepotTapeIsIncompleteHistory,
  parseBankAisDepotTapeLastError,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import {
  bankAisScopeTitles,
  postBankAisAddScopes,
  postBankAisRemoveScopes,
} from "@/lib/captain/bank-ais/bank-ais-scope-actions-client";
import {
  aggregationConnectScopeFromAccountType,
  type BankAisConnectionRow,
  type BankAisConnectScope,
  type BankAisPlatformStatus,
  bankAisAddMoreScopes,
  bankAisDisplayError,
  bankAisDuplicateLinksByAccount,
  bankAisIsSameVendorGroup,
  bankAisLinkedScopes,
  bankAisManualHubBankAction,
  bankAisOffersAccountTypeChanges,
  bankAisProviderAllowsHolen,
  bankAisRelinkTargetForManualAccount,
  bankAisScopesNotOnLogin,
  bankAisVendorGroupAddMoreTargetId,
  bankAisVendorGroupHasRelinkableRevoked,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  BANK_AIS_TROUBLESHOOT_HELP_HREF,
  bankAisAddedScopeSplit,
  bankAisConnectionForAccount,
  bankAisConnectionsForAccount,
  bankAisConnectRescueSource,
  bankAisHubPresentation,
  collapseBankAisDisplayRemotes,
  dispatchBankAisMap,
  findAisDuplicateCashSiblings,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import { importWizardHref } from "@/lib/captain/import/import-wizard-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy, withBusyKey } from "@/lib/react/with-busy-shared";

type BankAisStatusProps = {
  accountId: string;
  onConnectionChange?: (connected: boolean | null) => void;
  /** Opens the previewed merge. One partner, or null when several match. */
  onRequestMerge?: (partnerAccountId: string | null) => void;
  mergeActionLabel?: string;
  /** Always-available merge row. Hidden when a twin row is already showing. */
  onMergeAccounts?: () => void;
  mergeAccountsLabel?: string;
  /** Refetch Accounts table after link status changes (disconnect, sync). */
  onAccountsChanged?: () => void;
  /** SSR AIS snapshot — gold Bank verbinden must not wait on a client fetch. */
  initialAis?: BankAisPlatformStatus | null;
  /**
   * Hub row already loaded in the sheet — Relink / connect scope must not
   * wait on a second accounts list (cash default while `hostAccount` is missing).
   */
  hostAccount?: AccountSettingsRow | null;
};

export function BankAisStatus({
  accountId,
  onConnectionChange,
  onRequestMerge,
  mergeActionLabel,
  onMergeAccounts,
  mergeAccountsLabel,
  onAccountsChanged,
  initialAis = null,
  hostAccount: hostAccountProp = null,
}: BankAisStatusProps) {
  const copy = useBankAisCopy();
  const holenSession = useBankAisHolenSession();
  const planEntitled = useHasFeature("bank_open_banking");
  const locale = useLocale();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const [status, setStatus] = useState<BankAisPlatformStatus | null>(
    initialAis,
  );
  const [cashAccounts, setCashAccounts] = useState<AccountSettingsRow[]>([]);
  const [loading, setLoading] = useState(initialAis == null);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [etoroLive, setEtoroLive] = useState(false);
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [rescue, setRescue] = useState<PlanUpgradeRescuePanel | null>(null);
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
    onConnectionChangeRef.current?.(null);
    await withBusy(
      setLoading,
      async () => {
        try {
          const [data, accountsRes, etoroRes] = await Promise.all([
            captainFetchJson<BankAisPlatformStatus>("/api/bank-ais/status"),
            captainFetchJson<{ accounts?: AccountSettingsRow[] }>(
              withHouseholdPersonQuery("/api/settings/accounts"),
            ),
            captainFetchJson<{
              enabled?: boolean;
              connection?: { id?: string } | null;
            }>(
              withHouseholdPersonQuery(
                `/api/etoro-connect/status?accountId=${encodeURIComponent(forAccountId)}`,
              ),
            ).catch(() => ({ enabled: false, connection: null })),
          ]);
          if (accountIdRef.current !== forAccountId) return;
          setStatus({
            ...data,
            connections: data.connections ?? [],
          });
          setCashAccounts(accountsRes.accounts ?? []);
          const etoroIsLive = Boolean(etoroRes.connection);
          setEtoroLive(etoroIsLive);
          const row = bankAisConnectionForAccount(
            data.connections ?? [],
            forAccountId,
          );
          onConnectionChangeRef.current?.(
            (row != null && row.status !== "revoked") || etoroIsLive,
          );
        } catch {
          if (accountIdRef.current !== forAccountId) return;
          setEtoroLive(false);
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
      onConnectionChangeRef.current?.(null);
    };
  }, [refresh]);

  const remotes = bankAisConnectionsForAccount(
    status?.connections ?? [],
    accountId,
  );
  const connection: BankAisConnectionRow | null = remotes[0] ?? null;
  const vendorGroup = connection
    ? (status?.connections ?? []).filter(
        (row) =>
          row.status !== "revoked" && bankAisIsSameVendorGroup(connection, row),
      )
    : [];
  const showMatchAccounts =
    remotes.length > 1 ||
    Boolean(
      connection &&
        bankAisVendorGroupHasRelinkableRevoked(
          connection,
          status?.connections ?? [],
        ),
    );
  const hub = bankAisHubPresentation(connection);
  const tapeNote = bankAisDepotTapeDisplayNote(connection?.lastError, locale);
  const incompleteTape = bankAisDepotTapeIsIncompleteHistory(
    parseBankAisDepotTapeLastError(connection?.lastError),
  );
  const rawDisplayError =
    tapeNote ?? bankAisDisplayError(connection?.lastError);
  const displayError = rawDisplayError ? localizeError(rawDisplayError) : null;
  const canRenew =
    hub.kind === "reauth" ||
    hub.kind === "signIn" ||
    hub.kind === "expired" ||
    hub.kind === "error";
  const addMoreTargetId =
    !canRenew && hub.kind === "linked"
      ? bankAisVendorGroupAddMoreTargetId(vendorGroup)
      : null;
  const addMoreScopes = addMoreTargetId
    ? bankAisAddMoreScopes(vendorGroup)
    : [];
  const linkedScopes = new Set(
    addMoreTargetId ? bankAisLinkedScopes(vendorGroup) : [],
  );
  const leftoverScopes = new Set(addMoreScopes);
  const notIncludedScopes = new Set(
    addMoreTargetId ? bankAisScopesNotOnLogin(vendorGroup) : [],
  );
  const hostAccount =
    cashAccounts.find((row) => row.id === accountId) ??
    (hostAccountProp?.id === accountId ? hostAccountProp : null);
  const relink =
    hub.kind === "none"
      ? bankAisRelinkTargetForManualAccount({
          account: {
            id: accountId,
            accountType: hostAccount?.accountType,
            hasBankLink: hostAccount?.hasBankLink,
            connectionStatus: hostAccount?.connectionStatus,
            institutionName: hostAccount?.institutionName,
            iban: hostAccount?.iban,
            ibanLast4: hostAccount?.ibanLast4,
          },
          connections: status?.connections ?? [],
        })
      : null;
  const hubBankAction = bankAisManualHubBankAction(relink);
  const connectOffer = bankAisHubConnectOffer({
    configured: bankAisChromeConfigured(
      status?.configured,
      Boolean(initialAis?.configured),
    ),
    entitled: bankAisChromeEntitled(
      status?.entitled,
      Boolean(initialAis?.entitled),
      planEntitled,
    ),
  });
  const connectScope = aggregationConnectScopeFromAccountType(
    hostAccount?.accountType,
  );
  const skipActualsSync =
    connection?.remoteKind === "loan" ||
    connection?.remoteKind === "membership";
  const holenEnabled = bankAisProviderAllowsHolen(
    connection?.provider,
    status?.syncProviders,
  );
  const depotSync = connection?.remoteKind === "depot";
  const cashRows = cashAccounts.filter(
    (row) =>
      row.accountType === "bank_cash" || row.accountType === "credit_card",
  );
  const selfCash = cashRows.find((row) => row.id === accountId);
  const duplicateLinks = bankAisDuplicateLinksByAccount(
    status?.connections ?? [],
  );
  const siblings = selfCash
    ? findAisDuplicateCashSiblings({
        accountId,
        ibanLast4: selfCash.ibanLast4,
        iban: selfCash.iban,
        currency: selfCash.nativeCurrency,
        cash: cashRows.map((row) => ({
          ...row,
          aisLinks: duplicateLinks.get(row.id) ?? [],
        })),
      })
    : [];
  const mergeCandidates = selfCash
    ? [
        selfCash,
        ...siblings.flatMap((row) => {
          const match = cashRows.find((item) => item.id === row.id);
          return match ? [match] : [];
        }),
      ]
    : [];
  const anyTwinHasBankLink = mergeCandidates.some(
    (row) =>
      Boolean(bankAisConnectionForAccount(status?.connections ?? [], row.id)) ||
      row.hasBankLink === true,
  );
  const showMerge =
    Boolean(onRequestMerge) &&
    siblings.length > 0 &&
    (Boolean(connection) || anyTwinHasBankLink);
  const isManyMerge = mergeCandidates.length > 2;
  const firstOtherName = siblings[0]?.name ?? "";
  const mergeLabel =
    mergeActionLabel ??
    (isManyMerge
      ? copy.mergeUseThese(mergeCandidates.length)
      : copy.mergeUseThis);

  function requestMerge() {
    onRequestMerge?.(siblings.length === 1 ? (siblings[0]?.id ?? null) : null);
  }

  function renderMergeRow() {
    if (showMerge) {
      return (
        <div className="accounts-hub-merge-hint space-y-1.5">
          <p className="captain-type-meta leading-snug text-muted-foreground">
            {isManyMerge
              ? copy.mergeDuplicateHintMany(mergeCandidates.length)
              : copy.mergeDuplicateHint(firstOtherName)}
          </p>
          <AccountsHubActionButton
            type="button"
            actionVariant="tertiary"
            className="accounts-hub-merge"
            leading={<Combine className="size-4" aria-hidden />}
            disabled={busy}
            onClick={requestMerge}
          >
            {mergeLabel}
          </AccountsHubActionButton>
        </div>
      );
    }
    if (!onMergeAccounts || !mergeAccountsLabel) return null;
    return (
      <AccountsHubActionButton
        type="button"
        actionVariant="tertiary"
        className="accounts-hub-merge"
        leading={<Combine className="size-4" aria-hidden />}
        data-testid="account-hub-merge"
        onClick={onMergeAccounts}
      >
        {mergeAccountsLabel}
      </AccountsHubActionButton>
    );
  }

  async function addScopes(
    connectionId: string,
    scopes: BankAisConnectScope[],
    options?: { consentRefresh?: boolean },
  ) {
    if (scopes.length === 0) return;
    const types = bankAisScopeTitles(scopes, copy.scopeTitle);
    setRescue(null);
    return withBusyKey(setBusyId, `add:${connectionId}`, async () => {
      try {
        const data = await postBankAisAddScopes({
          connectionId,
          scopes,
          returnTo: "accounts",
          consentRefresh: options?.consentRefresh,
        });
        if (data.link) {
          toast.message(copy.toastScopesOpened(types));
          window.location.assign(data.link);
          return;
        }
        if (data.pendingRemove) {
          toast.message(copy.toastPendingRemove);
          return;
        }
        if (data.vendorUnavailable) {
          toast.message(copy.toastVendorUnavailable);
          return;
        }
        if (data.consentCannotAdd) {
          return data;
        }
        if (data.stillImporting) {
          toast.message(copy.toastStillImporting(types));
          return;
        }
        if (data.needsSignIn) {
          toast.message(copy.toastAddScopeNeedsSignIn(types));
          return;
        }
        if (data.unavailable || data.completed) {
          await refresh();
          const split = bankAisAddedScopeSplit({
            requested: scopes,
            absentScopes: data.absentScopes,
            unavailable: data.unavailable === true,
          });
          if (split.connected.length > 0) {
            toast.message(
              copy.toastScopesConnected(
                bankAisScopeTitles(split.connected, copy.scopeTitle),
              ),
            );
            notifyAccountsChanged();
            dispatchBankAisMap({ connectionId, returnTo: "accounts" });
          }
          if (split.absent.length > 0) {
            toast.message(
              copy.toastAddScopeUnavailable(
                bankAisScopeTitles(split.absent, copy.scopeTitle),
              ),
            );
          }
          return;
        }
        toast.error(copy.toastNoLink);
      } catch (err) {
        if (
          err instanceof CaptainFetchError &&
          (err.code === "VENDOR_UNAVAILABLE" || err.code === "VENDOR_REJECTED")
        ) {
          toast.message(copy.toastVendorUnavailable);
          return;
        }
        if (err instanceof CaptainFetchError) {
          const panel = planUpgradeRescueFromApiError({
            error: err.message,
            code: err.code,
            quota: err.quota,
            feature: err.feature,
          });
          if (panel) {
            setRescue(panel);
            return;
          }
        }
        toastCaptainError(copy.toastAddScopeFailed(types), err);
      }
    });
  }

  async function removeScopes(
    connectionId: string,
    scopes: BankAisConnectScope[],
  ) {
    if (scopes.length === 0) return false;
    const types = bankAisScopeTitles(scopes, copy.scopeTitle);
    return withBusyKey(setBusyId, `remove:${connectionId}`, async () => {
      try {
        const data = await postBankAisRemoveScopes({ connectionId, scopes });
        if (data.refused === "last_type" || data.refused === "last_account") {
          toast.message(copy.toastRemoveLastType);
          return false;
        }
        if (data.refused === "unsupported") {
          toast.message(copy.toastRemoveUnsupported);
          return false;
        }
        if (data.refused === "busy") {
          toast.message(copy.toastStillImporting(types));
          return false;
        }
        await refresh();
        notifyAccountsChanged();
        if ((data.failed?.length ?? 0) > 0) {
          toast.message(copy.toastRemovePartial);
          return false;
        }
        toast.message(copy.toastRemoveDone(types));
        return true;
      } catch (err) {
        toastCaptainError(copy.toastRemoveFailed(types), err);
        return false;
      }
    });
  }

  async function onRenew() {
    if (!connection) return;
    setRescue(null);
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{
          link?: string | null;
          completed?: boolean;
        }>(`/api/bank-ais/connections/${connection.id}/reauth`, {
          method: "POST",
          body: JSON.stringify({
            returnTo: "accounts",
          }),
        });
        if (data.link) {
          window.location.assign(data.link);
          return;
        }
        if (data.completed) {
          await refresh();
          return;
        }
        toast.error(copy.toastNoLink);
      } catch (err) {
        if (err instanceof CaptainFetchError) {
          const panel = planUpgradeRescueFromApiError({
            error: err.message,
            code: err.code,
            quota: err.quota,
            feature: err.feature,
          });
          if (panel) {
            setRescue(panel);
            return;
          }
        }
        toastCaptainError(copy.toastRenewFailed, err);
      }
    });
  }

  async function confirmUnlink() {
    if (!connection) return;
    await withBusy(setBusy, async () => {
      try {
        await captainFetchJson(
          withHouseholdPersonQuery(
            `/api/bank-ais/connections/${connection.id}/unlink-account`,
          ),
          {
            method: "POST",
            body: JSON.stringify({ accountId }),
          },
        );
        toast.message(copy.toastUnlinked);
        setUnlinkOpen(false);
        await refresh();
        notifyAccountsChanged();
      } catch (err) {
        toastCaptainError(copy.toastDisconnectFailed, err);
      }
    });
  }

  if (loading && !(status && hostAccount)) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 captain-type-meta text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          {copy.loading}
        </div>
        {renderMergeRow()}
      </div>
    );
  }

  const statusLabel =
    hub.kind === "none"
      ? null
      : hub.kind === "reauth"
        ? copy.reauthSoon
        : hub.kind === "signIn"
          ? copy.renewAccess
          : hub.kind === "expired"
            ? copy.consentExpired
            : hub.kind === "error"
              ? copy.statusLabel("error")
              : connection
                ? copy.statusLabel(connection.status)
                : null;

  const calmLink = hub.kind === "linked";
  const displayRemotes = collapseBankAisDisplayRemotes(remotes);
  const syncLine =
    remotes.length > 0
      ? connection?.lastSyncedAt
        ? copy.syncedAt(formatDateTime(connection.lastSyncedAt, formatLocale))
        : copy.neverSynced
      : null;

  return (
    <div className="space-y-3">
      {calmLink ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="bridge-section-label">{copy.sectionTitle}</p>
          {statusLabel ? (
            <CaptainStatusPill tone={hub.tone} label={statusLabel} compact />
          ) : null}
        </div>
      )}

      {rescue ? (
        <PlanUpgradeRescueCard
          panel={rescue}
          onDismiss={() => setRescue(null)}
        />
      ) : null}

      {hub.kind === "none" && !etoroLive ? (
        <div className="space-y-2.5">
          {renderMergeRow()}
          {hubBankAction === "connect" && connectOffer === "unavailable" ? (
            <p className="captain-type-meta leading-relaxed text-muted-foreground">
              {copy.connectDescription}
            </p>
          ) : hubBankAction === "connect" && connectOffer === "upgrade" ? (
            <PlanUpgradeRescueCard
              panel={buildPlanUpgradeRescuePanel({
                kind: "bank_open_banking",
                highlightPlan: "saas_pro",
                source: bankAisConnectRescueSource("accounts"),
              })}
              persistent
            />
          ) : hubBankAction === "connect" ? (
            <BankAisSafetyDisclosure
              providers={
                (status?.connections.length ?? 0) > 0
                  ? status?.connections.map((row) => row.provider)
                  : (status?.connectProviders ?? [])
              }
            />
          ) : null}
          {hubBankAction === "link" && relink ? (
            <AccountsHubActionButton
              type="button"
              actionVariant="tertiary"
              leading={<Link2 className="size-3" aria-hidden />}
              onClick={() =>
                dispatchBankAisMap({
                  connectionId: relink.connectionId,
                  preferredAccountId: accountId,
                  returnTo: "accounts",
                })
              }
            >
              {copy.relinkCta}
            </AccountsHubActionButton>
          ) : hubBankAction === "connect" && connectOffer === "connect" ? (
            <AccountsHubActionButton
              type="button"
              actionVariant="primary"
              leading={<Landmark className="size-4" aria-hidden />}
              onClick={() => setConnectOpen(true)}
            >
              {copy.connectCta}
            </AccountsHubActionButton>
          ) : null}
        </div>
      ) : (
        <div className={calmLink ? "space-y-2" : "space-y-3"}>
          {displayRemotes.length > 0 ? (
            <ul className="space-y-1">
              {displayRemotes.map((row, index) => {
                const heading = formatBankAisRemoteHeading({
                  displayName: row.remoteDisplayName,
                  kindLabel: copy.kindLabel(row.remoteKind),
                  ibanMasked: row.ibanMasked,
                  institutionName: row.institutionName,
                  holderName: row.remoteHolderName,
                  includeHolder: false,
                });
                const metaParts = [
                  ...(heading.meta ? heading.meta.split(" · ") : []),
                  index === displayRemotes.length - 1 ? syncLine : null,
                ].filter((part): part is string => Boolean(part));
                return (
                  <li key={row.id} className="min-w-0">
                    <p className="text-[0.9375rem] font-medium leading-snug text-pretty text-foreground sm:truncate sm:text-sm">
                      {heading.title || copy.title}
                    </p>
                    {metaParts.length > 0 ? (
                      <p className="captain-type-meta flex flex-wrap text-muted-foreground">
                        {metaParts.map((part, partIndex) => (
                          <span key={part} className="whitespace-nowrap">
                            {partIndex > 0 ? " · " : null}
                            {part}
                          </span>
                        ))}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {etoroLive ? (
            <EtoroConnectStatus
              embedded
              accountId={accountId}
              onAccountsChanged={() => {
                void refresh();
                notifyAccountsChanged();
              }}
            />
          ) : null}
          <WealthapiConnectStatus
            embedded
            accountId={accountId}
            onAccountsChanged={() => {
              void refresh();
              notifyAccountsChanged();
            }}
          />
          <IbkrConnectStatus
            embedded
            accountId={accountId}
            onAccountsChanged={() => {
              void refresh();
              notifyAccountsChanged();
            }}
          />
          {remotes.length > 0 ? (
            <>
              {displayError ? (
                <div className="space-y-1">
                  <p className="captain-type-meta leading-snug text-amber-800 dark:text-amber-200">
                    {displayError}
                  </p>
                  {incompleteTape ? (
                    <Link
                      href={importWizardHref("logbook")}
                      className="captain-touch captain-focus-ring inline-flex min-h-11 items-center captain-type-meta text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
                    >
                      {copy.depotTapeImport}
                    </Link>
                  ) : tapeNote ? null : (
                    <Link
                      href={BANK_AIS_TROUBLESHOOT_HELP_HREF}
                      className="captain-touch captain-focus-ring inline-flex min-h-11 items-center captain-type-meta text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
                    >
                      {copy.troubleshootHelpLink}
                    </Link>
                  )}
                </div>
              ) : null}

              {bankAisOffersAccountTypeChanges(connection?.provider) &&
              addMoreTargetId &&
              (leftoverScopes.size > 0 || notIncludedScopes.size > 0) ? (
                <BankAisConnectScopeList
                  copy={copy}
                  linkedScopes={linkedScopes}
                  leftoverScopes={leftoverScopes}
                  notIncludedScopes={notIncludedScopes}
                  notIncludedLabel={(scope) =>
                    copy.toastAddScopeUnavailable(copy.scopeTitle(scope))
                  }
                  canAdd
                  canRemove
                  disconnectPending={Boolean(connection?.disconnectScheduledAt)}
                  collapsible
                  busy={busy || busyId != null}
                  onAddScopes={(scopes, options) =>
                    addScopes(addMoreTargetId, scopes, options)
                  }
                  onRemoveScopes={(scopes) =>
                    removeScopes(addMoreTargetId, scopes)
                  }
                />
              ) : null}

              <div className="accounts-hub-watch-tools accounts-hub-watch-tools--start accounts-hub-watch-tools--stack">
                {showMatchAccounts ? (
                  <AccountsHubActionButton
                    type="button"
                    actionVariant="tertiary"
                    leading={<Landmark className="size-4" aria-hidden />}
                    disabled={busy}
                    onClick={() =>
                      dispatchBankAisMap({
                        connectionId: remotes[0]?.id ?? connection?.id ?? "",
                        returnTo: "accounts",
                      })
                    }
                  >
                    {copy.mapChooseAccounts}
                  </AccountsHubActionButton>
                ) : null}
                {(hub.kind === "linked" || hub.kind === "signIn") &&
                !skipActualsSync &&
                holenEnabled &&
                connection ? (
                  <BankAisAccountFetchButtons
                    connection={connection}
                    copy={copy}
                    depotSync={depotSync}
                    busy={busy || holenSession.busy}
                    onRefreshed={async () => {
                      await refresh();
                      notifyAccountsChanged();
                    }}
                  />
                ) : null}
                {canRenew ? (
                  <AccountsHubActionButton
                    type="button"
                    actionVariant="primary"
                    leading={
                      busy ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Landmark className="size-4" aria-hidden />
                      )
                    }
                    disabled={busy}
                    onClick={() => void onRenew()}
                  >
                    {copy.renewAccess}
                  </AccountsHubActionButton>
                ) : null}
                {renderMergeRow()}
                <AccountsHubActionButton
                  type="button"
                  actionVariant="tertiary"
                  leading={<Unplug className="size-4" aria-hidden />}
                  disabled={busy}
                  data-testid="bank-ais-unlink"
                  onClick={() => setUnlinkOpen(true)}
                >
                  {copy.unlink}
                </AccountsHubActionButton>
              </div>
            </>
          ) : (
            renderMergeRow()
          )}
        </div>
      )}

      <BankAisStatusDialogs
        copy={copy}
        busy={busy}
        unlinkOpen={unlinkOpen}
        onUnlinkOpenChange={setUnlinkOpen}
        onConfirmUnlink={() => void confirmUnlink()}
      />

      <BankAisConnectSheet
        open={connectOpen}
        onOpenChange={setConnectOpen}
        returnTo="accounts"
        accountId={accountId}
        initialStatus={status}
        initialScope={connectScope}
        onEtoroConnected={() => {
          void refresh();
          notifyAccountsChanged();
        }}
        onIbkrConnected={() => {
          void refresh();
          notifyAccountsChanged();
        }}
      />
    </div>
  );
}
