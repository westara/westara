"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BankAisIntegrationsBankSheet } from "@/components/captain/bank-ais/bank-ais-integrations-bank-sheet";
import { ConnectionsCatalog } from "@/components/captain/connections/connections-catalog";
import { IntegrationsDepotRows } from "@/components/captain/integrations/integrations-depot-rows";
import { IntegrationsSettingsNavRow } from "@/components/captain/integrations/integrations-settings-nav-row";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIntegrationsCopy } from "@/hooks/use-integrations-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  noteBankAisHolenProgress,
  runBankAisActualsSync,
  seedBankAisHolenLines,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import {
  bankAisVendorGroupHasPendingDisconnect,
  bankAisVendorGroupShouldShowOnIntegrationen,
} from "@/lib/captain/bank-ais/bank-ais-disconnect-shared";
import {
  runBankAisHolenSync,
  showBankAisHolenResultToast,
} from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import {
  bankAisScopeTitles,
  postBankAisAddScopes,
  postBankAisRemoveScopes,
} from "@/lib/captain/bank-ais/bank-ais-scope-actions-client";
import {
  type BankAisConnectionRow,
  type BankAisConnectScope,
  type BankAisPlatformStatus,
  type BankAisVendorGroup,
  bankAisAddMoreScopes,
  bankAisHolenConnectionIds,
  bankAisRemoteFeedsActuals,
  bankAisRemoteFeedsLogbook,
  bankAisVendorGroupAddMoreTargetId,
  bankAisVendorGroupHasRelinkableRevoked,
  groupBankAisVendorGroups,
  hideSupersededBankAisVendorGroups,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { readBankAisStatusShared } from "@/lib/captain/bank-ais/bank-ais-status-read-shared";
import {
  BANK_AIS_OPEN_BANK_QUERY,
  bankAisAddedScopeSplit,
  bankAisDisplayBankName,
  bankAisSyncCtaTone,
  bankAisVendorGroupAttentionKind,
  dispatchBankAisConnect,
  dispatchBankAisMap,
  dispatchBankAisRulesSuggest,
  formatBankAisIntegrationsIdentity,
  formatBankAisSyncWhisper,
  formatBankAisVendorGroupActionLabel,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusyKey } from "@/lib/react/with-busy-shared";

type OpenBankingIntegrationTeaserProps = {
  initialStatus?: BankAisPlatformStatus | null;
  /** Server render instant. Sync whispers use it so SSR and hydration match. */
  syncNowIso: string;
};

function holenIdsForGroup(
  group: BankAisVendorGroup<BankAisConnectionRow>,
  syncProviders: readonly string[] | null | undefined,
): string[] {
  const candidates = group.connections.filter((row) => {
    if (row.status !== "linked") return false;
    if (row.disconnectScheduledAt) return false;
    if (!row.accountId?.trim()) return false;
    if (row.remoteKind === "loan" || row.remoteKind === "membership") {
      return false;
    }
    return true;
  });
  return bankAisHolenConnectionIds(
    candidates.map((row) => row.id),
    candidates,
    syncProviders,
  );
}

/**
 * Integrations manage-only — picker lives in BankAisConnectSheet.
 * One row per bank login, not per remote product.
 */
export function OpenBankingIntegrationTeaser({
  initialStatus = null,
  syncNowIso,
}: OpenBankingIntegrationTeaserProps) {
  const copy = useIntegrationsCopy();
  const bankCopy = useBankAisCopy();
  const searchParams = useSearchParams();
  const aisBank = searchParams.get(BANK_AIS_OPEN_BANK_QUERY);
  const { toastCaptainError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const syncNow = useMemo(() => new Date(syncNowIso), [syncNowIso]);
  const [status, setStatus] = useState<BankAisPlatformStatus>(
    initialStatus ?? {
      configured: false,
      entitled: false,
      connections: [],
    },
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [dismissedAisBank, setDismissedAisBank] = useState<string | null>(null);

  const [wipeBatches, setWipeBatches] = useState<
    {
      originConnectionId: string | null;
      vendorConnectionId: string | null;
      restoredAt: string | null;
    }[]
  >([]);
  const addLock = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void readBankAisStatusShared(
      withHouseholdPersonQuery("/api/bank-ais/status"),
    )
      .then((next) => {
        if (cancelled) return;
        setStatus({
          ...next,
          connections: next.connections ?? [],
        });
      })
      .catch(() => {
        // Keep the SSR snapshot — empty catch must not wipe linked logins.
      });
    void captainFetchJson<{
      batches: {
        originConnectionId: string | null;
        vendorConnectionId: string | null;
        restoredAt: string | null;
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
  }, []);

  const groups = useMemo(() => {
    const grouped = groupBankAisVendorGroups(status.connections, {
      includeDisconnected: true,
    });
    const visible = hideSupersededBankAisVendorGroups(grouped);
    const visibleIds = new Set(visible.map((group) => group.id));
    return grouped.filter((group) => {
      const live = group.connections.some((row) => row.status !== "revoked");
      if (live) return visibleIds.has(group.id);
      return bankAisVendorGroupShouldShowOnIntegrationen(group, wipeBatches);
    });
  }, [status.connections, wipeBatches]);

  const requestedBankId = aisBank?.trim() || null;
  const requestedGroupId =
    requestedBankId && requestedBankId !== dismissedAisBank
      ? (groups.find(
          (group) =>
            group.id === requestedBankId ||
            group.connections.some((row) => row.id === requestedBankId),
        )?.id ?? null)
      : null;
  const visibleGroupId = openGroupId ?? requestedGroupId;

  const hasGroups = groups.length > 0;
  const canAdd =
    (status.connectsEnabled ?? status.configured) && status.entitled;

  async function refreshStatus() {
    const next = await captainFetchJson<BankAisPlatformStatus>(
      withHouseholdPersonQuery("/api/bank-ais/status"),
    );
    setStatus(next);
    try {
      const data = await captainFetchJson<{
        batches: {
          originConnectionId: string | null;
          vendorConnectionId: string | null;
          restoredAt: string | null;
        }[];
      }>(withHouseholdPersonQuery("/api/bank-ais/wipe-batches"));
      setWipeBatches(data.batches ?? []);
    } catch {
      setWipeBatches([]);
    }
  }

  async function disconnect(groupId: string) {
    await withBusyKey(setBusyId, `disconnect:${groupId}`, async () => {
      try {
        const removed = await captainFetchJson<{ vendorRevoked?: boolean }>(
          withHouseholdPersonQuery(`/api/bank-ais/connections/${groupId}`),
          {
            method: "DELETE",
          },
        );
        await refreshStatus();
        if (removed.vendorRevoked === false) {
          toast.message(bankCopy.disconnectPendingHint);
          return;
        }
        toast.success(bankCopy.toastDisconnectScheduled);
      } catch (err) {
        toastCaptainError(bankCopy.toastDisconnectFailed, err);
      }
    });
  }

  async function addScopes(
    connectionId: string,
    scopes: BankAisConnectScope[],
    options?: { consentRefresh?: boolean },
  ) {
    if (scopes.length === 0 || addLock.current || busyId) return;
    const types = bankAisScopeTitles(scopes, bankCopy.scopeTitle);
    addLock.current = true;
    try {
      return await withBusyKey(setBusyId, `add:${connectionId}`, async () => {
        try {
          const data = await postBankAisAddScopes({
            connectionId,
            scopes,
            returnTo: "integrations",
            consentRefresh: options?.consentRefresh,
          });
          if (data.link) {
            toast.message(bankCopy.toastScopesOpened(types));
            window.location.assign(data.link);
            return;
          }
          if (data.pendingRemove) {
            toast.message(bankCopy.toastPendingRemove);
            return;
          }
          if (data.vendorUnavailable) {
            toast.message(bankCopy.toastVendorUnavailable);
            return;
          }
          if (data.consentCannotAdd) {
            return data;
          }
          if (data.stillImporting) {
            toast.message(bankCopy.toastStillImporting(types));
            return;
          }
          if (data.needsSignIn) {
            toast.message(bankCopy.toastAddScopeNeedsSignIn(types));
            return;
          }
          if (data.unavailable || data.completed) {
            await refreshStatus();
            const split = bankAisAddedScopeSplit({
              requested: scopes,
              absentScopes: data.absentScopes,
              unavailable: data.unavailable === true,
            });
            if (split.connected.length > 0) {
              toast.message(
                bankCopy.toastScopesConnected(
                  bankAisScopeTitles(split.connected, bankCopy.scopeTitle),
                ),
              );
              dispatchBankAisMap({ connectionId, returnTo: "integrations" });
            }
            if (split.absent.length > 0) {
              toast.message(
                bankCopy.toastAddScopeUnavailable(
                  bankAisScopeTitles(split.absent, bankCopy.scopeTitle),
                ),
              );
            }
            return;
          }
          toast.error(bankCopy.toastNoLink);
        } catch (err) {
          if (
            err instanceof CaptainFetchError &&
            (err.code === "VENDOR_UNAVAILABLE" ||
              err.code === "VENDOR_REJECTED")
          ) {
            toast.message(bankCopy.toastVendorUnavailable);
            return;
          }
          toastCaptainError(bankCopy.toastAddScopeFailed(types), err);
        }
      });
    } finally {
      addLock.current = false;
    }
  }

  async function removeScopes(
    connectionId: string,
    scopes: BankAisConnectScope[],
  ) {
    if (scopes.length === 0 || busyId) return false;
    const types = bankAisScopeTitles(scopes, bankCopy.scopeTitle);
    return withBusyKey(setBusyId, `remove:${connectionId}`, async () => {
      try {
        const data = await postBankAisRemoveScopes({ connectionId, scopes });
        if (data.refused === "last_type" || data.refused === "last_account") {
          toast.message(bankCopy.toastRemoveLastType);
          return false;
        }
        if (data.refused === "unsupported") {
          toast.message(bankCopy.toastRemoveUnsupported);
          return false;
        }
        if (data.refused === "busy") {
          toast.message(bankCopy.toastStillImporting(types));
          return false;
        }
        await refreshStatus();
        if ((data.failed?.length ?? 0) > 0) {
          toast.message(bankCopy.toastRemovePartial);
          return false;
        }
        toast.message(bankCopy.toastRemoveDone(types));
        return true;
      } catch (err) {
        toastCaptainError(bankCopy.toastRemoveFailed(types), err);
        return false;
      }
    });
  }

  async function holen(groupId: string) {
    const group = groups.find((row) => row.id === groupId);
    if (!group) return;
    const ids = holenIdsForGroup(group, status.syncProviders);
    if (ids.length === 0) return;
    await runBankAisActualsSync(async () => {
      seedBankAisHolenLines(
        group.connections
          .filter((row) => ids.includes(row.id))
          .map((row) => ({
            id: row.id,
            label:
              row.remoteDisplayName?.trim() ||
              row.institutionName?.trim() ||
              group.institutionName?.trim() ||
              bankCopy.syncNow,
          })),
      );
      try {
        const result = await runBankAisHolenSync({
          connectionIds: ids,
          collectActualsIds: true,
          onProgress: noteBankAisHolenProgress,
        });
        if (result.failedCount === ids.length && result.lastError) {
          toastCaptainError(bankCopy.toastSyncFailed, result.lastError);
        } else {
          showBankAisHolenResultToast(result, bankCopy, toastCaptainError);
        }
        dispatchBankAisRulesSuggest(result.createdIds);
        await refreshStatus();
      } catch (err) {
        toastCaptainError(bankCopy.toastSyncFailed, err);
      }
    });
  }

  async function renew(groupId: string) {
    await withBusyKey(setBusyId, `renew:${groupId}`, async () => {
      try {
        const data = await captainFetchJson<{
          link?: string | null;
          completed?: boolean;
        }>(
          withHouseholdPersonQuery(
            `/api/bank-ais/connections/${groupId}/reauth`,
          ),
          {
            method: "POST",
            body: JSON.stringify({ returnTo: "integrations" }),
          },
        );
        if (data.link) {
          window.location.assign(data.link);
          return;
        }
        if (data.completed) {
          await refreshStatus();
          return;
        }
        toast.error(bankCopy.toastNoLink);
      } catch (err) {
        toastCaptainError(bankCopy.toastRenewFailed, err);
      }
    });
  }

  const openGroup = groups.find((group) => group.id === visibleGroupId) ?? null;
  const openAttention = openGroup
    ? bankAisVendorGroupAttentionKind(openGroup.connections)
    : null;
  const openAttentionLabel =
    openAttention === "expired"
      ? bankCopy.consentExpired
      : openAttention === "signIn"
        ? bankCopy.renewAccess
        : openAttention === "reauth"
          ? bankCopy.reauthSoon
          : openAttention === "error"
            ? bankCopy.statusLabel("error")
            : null;
  const openLastSynced = openGroup?.lastSyncedAt
    ? formatDateTime(openGroup.lastSyncedAt, formatLocale)
    : null;
  const openPendingDisconnect = Boolean(
    openGroup && bankAisVendorGroupHasPendingDisconnect(openGroup.connections),
  );
  const openAddMoreTargetId =
    openGroup && !openAttention && !openPendingDisconnect
      ? bankAisVendorGroupAddMoreTargetId(openGroup.connections)
      : null;
  const openMapOrigin = openGroup
    ? (openGroup.connections.find((row) => row.id === openAddMoreTargetId) ??
      openGroup.connections[0] ??
      null)
    : null;
  const openShowRelink =
    openMapOrigin != null &&
    !openPendingDisconnect &&
    bankAisVendorGroupHasRelinkableRevoked(openMapOrigin, status.connections);
  const openAddMoreScopes =
    openAddMoreTargetId && openGroup
      ? bankAisAddMoreScopes(openGroup.connections)
      : [];
  const openActionBusy =
    openAddMoreTargetId != null &&
    (busyId === `add:${openAddMoreTargetId}` ||
      busyId === `remove:${openAddMoreTargetId}`);
  const openHolenIds = openGroup
    ? holenIdsForGroup(openGroup, status.syncProviders)
    : [];
  const openShowHolen =
    openHolenIds.length > 0 &&
    openAttention !== "expired" &&
    openAttention !== "error";
  const openHolenTone = bankAisSyncCtaTone({
    cashIds: openHolenIds.filter((id) => {
      const row = openGroup?.connections.find((item) => item.id === id);
      return bankAisRemoteFeedsActuals(row?.remoteKind);
    }),
    depotIds: openHolenIds.filter((id) => {
      const row = openGroup?.connections.find((item) => item.id === id);
      return bankAisRemoteFeedsLogbook(row?.remoteKind);
    }),
  });
  const openHolenLabel =
    openHolenTone === "depot"
      ? bankCopy.syncDepotNow
      : openHolenTone === "bank"
        ? bankCopy.syncBankNow
        : bankCopy.syncNow;

  return (
    <section
      id="brokers"
      aria-label={copy.openBanking.connectionsTitle}
      className="scroll-mt-28"
    >
      <ProfileSettingsGroup
        id="open-banking"
        title={copy.openBanking.connectionsTitle}
        hint={copy.openBanking.hint}
        hintAria={copy.openBanking.hint}
      >
        <ConnectionsCatalog
          aisRows={status.connections}
          entitled={status.entitled}
          connectProviders={status.connectProviders ?? []}
          finapiAccessSandbox={status.accessSandbox === true}
          nowIso={syncNowIso}
          onChanged={() => {
            void refreshStatus();
          }}
        />
        {status.accessSandbox ? (
          <p className="captain-type-meta px-4 pt-3 text-pretty text-muted-foreground">
            {bankCopy.accessSandboxNote}
          </p>
        ) : null}

        {!status.entitled && status.configured ? (
          <ProfileSettingsRow label={copy.openBanking.title}>
            <Link
              href={`${SETTINGS_BILLING_PATH}?plan=solo&source=integrations_open_banking`}
              className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {copy.openBanking.notEntitled}
            </Link>
          </ProfileSettingsRow>
        ) : null}

        {hasGroups
          ? groups.map((group) => {
              const legalName =
                group.institutionName?.trim() || copy.openBanking.title;
              const shortName =
                bankAisDisplayBankName(legalName).short || legalName;
              const attention = bankAisVendorGroupAttentionKind(
                group.connections,
              );
              const whisper = formatBankAisSyncWhisper(
                group.lastSyncedAt,
                syncNow,
                formatLocale,
                { justNow: bankCopy.syncJustNow },
              );
              const attentionLabel =
                attention === "expired"
                  ? bankCopy.consentExpired
                  : attention === "signIn"
                    ? bankCopy.renewAccess
                    : attention === "reauth"
                      ? bankCopy.reauthSoon
                      : attention === "error"
                        ? bankCopy.statusLabel("error")
                        : null;
              const identity = formatBankAisIntegrationsIdentity({
                connections: group.connections,
                peopleCount: bankCopy.peopleCount,
              });
              const subtitle = [identity, whisper]
                .filter((part): part is string => Boolean(part))
                .join(" · ");
              const actionLabel = formatBankAisVendorGroupActionLabel(
                shortName,
                group.connections,
              );
              return (
                <IntegrationsSettingsNavRow
                  key={group.id}
                  title={shortName}
                  subtitle={subtitle}
                  status={attentionLabel}
                  attention={attentionLabel != null}
                  ariaLabel={bankCopy.manageBankAria(actionLabel)}
                  onClick={() => setOpenGroupId(group.id)}
                />
              );
            })
          : null}

        <IntegrationsDepotRows />

        {canAdd ? (
          <button
            type="button"
            className="profile-settings-row captain-touch captain-focus-ring flex w-full min-h-11 items-center text-left sm:min-h-[3.25rem]"
            onClick={() => dispatchBankAisConnect({ returnTo: "integrations" })}
          >
            <span className="captain-type-meta font-medium text-[var(--captain-gold-dim)]">
              {copy.openBanking.addBank}
            </span>
          </button>
        ) : null}
      </ProfileSettingsGroup>

      <BankAisIntegrationsBankSheet
        open={openGroup != null}
        onOpenChange={(next) => {
          if (!next) {
            setOpenGroupId(null);
            if (requestedBankId) setDismissedAisBank(requestedBankId);
          }
        }}
        group={openGroup}
        copy={bankCopy}
        fallbackTitle={copy.openBanking.title}
        lastSynced={openLastSynced}
        attentionLabel={openAttentionLabel}
        addMoreTargetId={openAddMoreTargetId}
        addMoreScopes={openAddMoreScopes}
        showRelink={openShowRelink}
        showRenew={openAttentionLabel != null && !openPendingDisconnect}
        showHolen={openShowHolen && !openPendingDisconnect}
        holenLabel={openHolenLabel}
        busyScope={null}
        actionBusy={openActionBusy}
        holenBusy={openGroup ? busyId === `holen:${openGroup.id}` : false}
        accessSandbox={status.accessSandbox === true}
        renewBusy={openGroup ? busyId === `renew:${openGroup.id}` : false}
        disconnectBusy={
          openGroup ? busyId === `disconnect:${openGroup.id}` : false
        }
        onAddScopes={(scopes, options) => {
          if (!openAddMoreTargetId || busyId) return;
          return addScopes(openAddMoreTargetId, scopes, options);
        }}
        onRemoveScopes={(scopes) => {
          if (!openAddMoreTargetId || busyId) return false;
          return removeScopes(openAddMoreTargetId, scopes);
        }}
        onRelink={() => {
          if (!openMapOrigin) return;
          dispatchBankAisMap({
            connectionId: openMapOrigin.id,
            returnTo: "integrations",
          });
        }}
        onHolen={() => {
          if (!openGroup) return;
          void holen(openGroup.id);
        }}
        onRenew={() => {
          if (!openGroup) return;
          void renew(openGroup.id);
        }}
        onDisconnect={() => {
          if (!openGroup) return;
          void disconnect(openGroup.id);
        }}
      />
    </section>
  );
}
