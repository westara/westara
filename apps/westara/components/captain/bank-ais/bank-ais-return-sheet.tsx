"use client";

import { useRouter } from "next/navigation";
import { getSession, useSession } from "next-auth/react";
import { useLocale } from "next-intl";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { BankAisConnectSheet } from "@/components/captain/bank-ais/bank-ais-connect-sheet";
import { BankAisReturnSheetBody } from "@/components/captain/bank-ais/bank-ais-return-sheet-body";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useBankAisHolenSession } from "@/hooks/use-bank-ais-holen-session";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import {
  bankAisInferSelfHolderKeys,
  groupBankAisRemotesByHolder,
  usableAisOwnerLabel,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  getBankAisActualsSyncBusy,
  getBankAisActualsSyncBusyServer,
  noteBankAisHolenProgress,
  seedBankAisHolenLines,
  startBankAisActualsSync,
  subscribeBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import {
  bankAisFetchJobLive,
  fetchBankAisConnectCompleteOnce,
} from "@/lib/captain/bank-ais/bank-ais-connect-progress-store-shared";
import {
  runBankAisHolenSync,
  showBankAisHolenResultToast,
} from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import {
  type AisMapGrokSuggestion,
  applyAisMapGrokSuggestions,
  buildAisMapSuggestRemotes,
} from "@/lib/captain/bank-ais/bank-ais-map-suggest-shared";
import {
  type BankAisConnectionRow,
  type BankAisConnectScope,
  type BankAisPlatformStatus,
  bankAisAddMoreScopes,
  bankAisGroupMayRematch,
  bankAisGroupNeedsAccountMap,
  bankAisLinkedScopes,
  bankAisMapSheetConnections,
  bankAisRemoteFeedsActuals,
  bankAisRemoteFeedsLogbook,
  bankAisScopesNotOnLogin,
  listBankAisOriginSiblings,
  listBankAisReturnSyncBanks,
  mergeBankAisConnectionRows,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import type { BankAisTypedAccountRow } from "@/lib/captain/bank-ais/bank-ais-typed-account-shared";
import {
  accountCanAppearInBankAisMap,
  type BankAisMapDraft,
  type BankAisReturnQuery,
  type BankAisReturnTo,
  buildBankAisMapDraftWithCash,
  clearStoredBankAisScopeQueue,
  dispatchBankAisRulesSuggest,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";

type BankAisReturnSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  result: BankAisReturnQuery | null;
  returnTo?: BankAisReturnTo;
  initialStatus?: BankAisPlatformStatus | null;
  /** Konto / overflow rematch — show assign even for an intentional share. */
  rematch?: boolean;
  /** Accounts row that opened Zuweisen — prefer that host on a matching remote. */
  preferredAccountId?: string | null;
};

type CashAccountOption = BankAisTypedAccountRow & {
  name: string;
  accountType: string;
};

const FLOW_STEP_IDS = ["connect", "map", "sync"] as const;
type BankAisFlowStepId = (typeof FLOW_STEP_IDS)[number];

function BankAisFlowStepper({
  current,
  labels,
  ariaLabel,
}: {
  current: BankAisFlowStepId;
  labels: Record<BankAisFlowStepId, string>;
  ariaLabel: string;
}) {
  const currentIdx = FLOW_STEP_IDS.indexOf(current);
  return (
    <ol
      className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pt-2 captain-type-meta text-muted-foreground"
      aria-label={ariaLabel}
    >
      {FLOW_STEP_IDS.map((id, index) => {
        const done = index < currentIdx;
        const active = id === current;
        return (
          <li key={id} className="flex items-center gap-x-1.5">
            {index > 0 ? (
              <span className="text-muted-foreground/45" aria-hidden>
                ·
              </span>
            ) : null}
            <span
              className={cn(
                active && "font-medium text-foreground",
                done && "text-muted-foreground",
                !done && !active && "text-muted-foreground/55",
              )}
              aria-current={active ? "step" : undefined}
            >
              {labels[id]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function BankAisReturnSheet({
  open,
  onOpenChange,
  result,
  returnTo = "accounts",
  initialStatus = null,
  rematch = false,
  preferredAccountId = null,
}: BankAisReturnSheetProps) {
  const copy = useBankAisCopy();
  const locale = useLocale();
  const router = useRouter();
  const isMobile = useIsMobile();
  const { data: session } = useSession();
  const viewerUserId = session?.user?.id ?? null;
  const viewerUserIdRef = useRef(viewerUserId);
  useEffect(() => {
    viewerUserIdRef.current = viewerUserId;
  }, [viewerUserId]);
  /**
   * Back from the bank the page loads fresh and the session may still be on
   * its way. Without the viewer a partner's typed account could be offered.
   */
  const loadViewerUserId = useCallback(
    async () =>
      viewerUserIdRef.current ?? (await getSession())?.user?.id ?? null,
    [],
  );
  const { toastCaptainError } = useCaptainErrorToast();
  const [retryOpen, setRetryOpen] = useState(false);
  const [connections, setConnections] = useState<BankAisConnectionRow[]>([]);
  const [cashAccounts, setCashAccounts] = useState<CashAccountOption[]>([]);
  const [actorHolderName, setActorHolderName] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, BankAisMapDraft>>({});
  const [busy, setBusy] = useState(false);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapLoadFailed, setMapLoadFailed] = useState(false);
  const [mapReload, setMapReload] = useState(0);
  const [settledFor, setSettledFor] = useState<string | null>(null);
  const [mapApplied, setMapApplied] = useState(false);
  const [didFetchActuals, setDidFetchActuals] = useState(false);
  const holenSession = useBankAisHolenSession();
  const [grokSuggestedIds, setGrokSuggestedIds] = useState<string[]>([]);
  const syncBusy = useSyncExternalStore(
    subscribeBankAisActualsSync,
    getBankAisActualsSyncBusy,
    getBankAisActualsSyncBusyServer,
  );
  const editedRemoteIdsRef = useRef(new Set<string>());
  const draftRef = useRef(draft);
  const completeGenRef = useRef(0);
  const autoCompleteStartedRef = useRef<string | null>(null);
  const outcome = result?.outcome ?? "error";
  const connectionId = result?.connectionId ?? null;
  const ok = outcome === "linked" || outcome === "ok";
  const siblings = useMemo(
    () =>
      listBankAisOriginSiblings(connections, connectionId, {
        includeRevokedSiblings: rematch,
      }),
    [connections, connectionId, rematch],
  );
  const syncBanks = useMemo(
    () => listBankAisReturnSyncBanks(connections, connectionId),
    [connections, connectionId],
  );

  const resetMapState = useCallback(() => {
    completeGenRef.current += 1;
    autoCompleteStartedRef.current = null;
    setConnections([]);
    setDraft({});
    setCashAccounts([]);
    setActorHolderName(null);
    setMapLoading(false);
    setMapLoadFailed(false);
    setBusy(false);
    setSettledFor(null);
    setMapApplied(false);
    setDidFetchActuals(false);
    setGrokSuggestedIds([]);
    editedRemoteIdsRef.current = new Set();
    draftRef.current = {};
  }, []);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const closeSheet = useCallback(() => {
    if (connectionId) clearStoredBankAisScopeQueue(connectionId);
    if (!bankAisFetchJobLive()) resetMapState();
    onOpenChange(false);
  }, [connectionId, onOpenChange, resetMapState]);

  useEffect(() => {
    if (!open) {
      if (bankAisFetchJobLive()) return;
      // Controlled sheet: parent can close without Sheet onOpenChange.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset local map when closed
      resetMapState();
      return;
    }
    if (!ok || !connectionId) return;
    void mapReload;
    const seed = bankAisMapSheetConnections(
      initialStatus?.connections ?? [],
      connectionId,
      rematch,
    );
    if (seed.length > 0) setConnections(seed);
    let cancelled = false;
    setMapLoading(true);
    setMapLoadFailed(false);
    void (async () => {
      try {
        const [status, accountsRes, profileRes, actorUserId] =
          await Promise.all([
            captainFetchJson<BankAisPlatformStatus>("/api/bank-ais/status"),
            captainFetchJson<{ accounts?: CashAccountOption[] }>(
              withHouseholdPersonQuery("/api/settings/accounts"),
            ),
            captainFetchJson<{ profile?: { displayName?: string | null } }>(
              "/api/settings/profile",
            ).catch(() => ({ profile: null })),
            loadViewerUserId(),
          ]);
        if (cancelled) return;
        const origin =
          status.connections.find((row) => row.id === connectionId) ?? null;
        const inventory = bankAisMapSheetConnections(
          status.connections,
          connectionId,
          rematch,
        );
        const group = listBankAisOriginSiblings(inventory, connectionId, {
          includeRevokedSiblings: rematch,
        });
        const cash = (accountsRes.accounts ?? []).filter((account) =>
          accountCanAppearInBankAisMap(account.accountType),
        );
        const revoked = origin
          ? status.connections.filter(
              (row) =>
                row.status === "revoked" &&
                row.institutionId === origin.institutionId,
            )
          : [];
        const actorName = usableAisOwnerLabel(profileRes.profile?.displayName);
        setActorHolderName(actorName);
        setCashAccounts(cash);
        setConnections(inventory);
        const initialDraft = buildBankAisMapDraftWithCash(group, cash, {
          revoked,
          actorHolders: actorName ? [actorName] : [],
          preferredAccountId,
          actorUserId,
        });
        setDraft(initialDraft);
        draftRef.current = initialDraft;
        setGrokSuggestedIds([]);
        setMapLoadFailed(false);
        setMapLoading(false);
        if (connectionId) clearStoredBankAisScopeQueue(connectionId);
        if (!connectionId) return;
        if (buildAisMapSuggestRemotes(group, initialDraft).length === 0) {
          return;
        }
        try {
          const suggest = await captainFetchJson<{
            suggestions?: AisMapGrokSuggestion[];
          }>(`/api/bank-ais/connections/${connectionId}/map-suggest`, {
            method: "POST",
            body: JSON.stringify({
              locale: locale === "de" ? "de" : "en",
            }),
          });
          if (cancelled) return;
          const suggestions = suggest.suggestions ?? [];
          if (suggestions.length === 0) return;
          const applied = applyAisMapGrokSuggestions(
            draftRef.current,
            suggestions,
            cash,
            group,
            undefined,
            editedRemoteIdsRef.current,
          );
          setDraft(applied.draft);
          draftRef.current = applied.draft;
          setGrokSuggestedIds(applied.appliedIds);
        } catch {
          // Local draft stays — Grok is optional
        }
      } catch (err) {
        if (!cancelled) {
          setConnections([]);
          setDraft({});
          setCashAccounts([]);
          setMapLoadFailed(true);
          toastCaptainError(copy.toastMapLoadFailed, err);
        }
      } finally {
        if (!cancelled) setMapLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    ok,
    connectionId,
    mapReload,
    copy.toastMapLoadFailed,
    loadViewerUserId,
    toastCaptainError,
    resetMapState,
    locale,
    initialStatus,
    rematch,
    preferredAccountId,
  ]);

  const assignmentOpen = useMemo(
    () => bankAisGroupNeedsAccountMap(siblings),
    [siblings],
  );
  const needsMap =
    assignmentOpen ||
    (rematch && !mapApplied && bankAisGroupMayRematch(siblings));
  const leftoverScopes = useMemo(
    () => bankAisAddMoreScopes(siblings),
    [siblings],
  );
  const linkedScopes = useMemo(
    () => new Set(bankAisLinkedScopes(siblings)),
    [siblings],
  );
  const leftoverScopeSet = useMemo(
    () => new Set(leftoverScopes),
    [leftoverScopes],
  );
  const notIncludedScopes = useMemo(
    () => new Set(bankAisScopesNotOnLogin(siblings)),
    [siblings],
  );
  const rematchAddMore =
    rematch && !needsMap && !mapApplied && leftoverScopes.length > 0;
  const rematchLoading = rematch && mapLoading && !needsMap;
  const recapBanks = rematch ? syncBanks.slice(0, 1) : syncBanks;

  const actorHolders = useMemo(() => {
    const name =
      usableAisOwnerLabel(actorHolderName) ??
      usableAisOwnerLabel(session?.user?.name);
    return name ? [name] : [];
  }, [actorHolderName, session?.user?.name]);

  const holderGroups = useMemo(() => {
    const keys = bankAisInferSelfHolderKeys({
      remoteHolders: siblings.map((row) => row.remoteHolderName),
      accountOwners: cashAccounts.map((row) => row.ownerLabel),
      actorHolders,
    });
    return groupBankAisRemotesByHolder(siblings, keys);
  }, [siblings, cashAccounts, actorHolders]);

  const connecting =
    outcome === "pending" &&
    !needsMap &&
    Boolean(connectionId) &&
    (busy || settledFor !== connectionId);
  const assigning = mapLoading || needsMap;
  const hasMappedActuals = siblings.some(
    (row) =>
      Boolean(row.accountId?.trim()) &&
      bankAisRemoteFeedsActuals(row.remoteKind),
  );
  const hasMappedLogbook = siblings.some(
    (row) =>
      Boolean(row.accountId?.trim()) &&
      bankAisRemoteFeedsLogbook(row.remoteKind),
  );
  const depotOnlyMapped = hasMappedLogbook && !hasMappedActuals;
  const bankReady =
    ok ||
    (outcome === "pending" &&
      Boolean(connectionId) &&
      settledFor === connectionId &&
      !connecting &&
      !mapLoadFailed);
  const showSynced =
    bankReady && !assigning && !rematchAddMore && !mapLoading && !connecting;

  const title = mapLoadFailed
    ? copy.toastMapLoadFailed
    : rematchLoading
      ? copy.loading
      : rematchAddMore
        ? copy.relinkAddMoreTitle
        : assigning
          ? copy.mapTitle
          : connecting
            ? copy.returnConnecting
            : showSynced
              ? outcome === "ok"
                ? copy.returnOkTitle
                : copy.returnTitle
              : outcome === "linked"
                ? copy.returnTitle
                : outcome === "ok"
                  ? copy.returnOkTitle
                  : outcome === "pending"
                    ? copy.returnPendingTitle
                    : outcome === "signin"
                      ? copy.returnSigninTitle
                      : copy.returnErrorTitle;

  const body = mapLoadFailed
    ? copy.returnErrorBody
    : rematchLoading
      ? copy.loading
      : rematchAddMore
        ? copy.relinkAddMoreBody
        : assigning
          ? copy.mapDescription
          : connecting
            ? copy.syncWait
            : showSynced
              ? outcome === "ok"
                ? copy.returnOkBody
                : depotOnlyMapped
                  ? copy.returnLinkedBodyDepot
                  : copy.returnLinkedBody
              : outcome === "ok"
                ? copy.returnOkBody
                : outcome === "linked"
                  ? depotOnlyMapped
                    ? copy.returnLinkedBodyDepot
                    : copy.returnLinkedBody
                  : outcome === "pending"
                    ? copy.returnPendingBody
                    : outcome === "signin"
                      ? copy.returnSigninBody
                      : copy.returnErrorBody;

  const showCashLookback = siblings.some(
    (row) =>
      row.remoteKind === "cash" ||
      row.remoteKind === "savings" ||
      row.remoteKind === "bausparen" ||
      row.remoteKind === "card",
  );
  const feedRows = useMemo(
    () =>
      siblings.filter(
        (row) =>
          Boolean(row.accountId?.trim()) &&
          bankAisRemoteFeedsActuals(row.remoteKind),
      ),
    [siblings],
  );
  const logbookRows = useMemo(
    () =>
      siblings.filter(
        (row) =>
          Boolean(row.accountId?.trim()) &&
          bankAisRemoteFeedsLogbook(row.remoteKind),
      ),
    [siblings],
  );
  const needsFirstFetch =
    !didFetchActuals &&
    (feedRows.some((row) => !row.lastSyncedAt) ||
      logbookRows.some((row) => !row.lastSyncedAt));
  const syncIds = useMemo(() => {
    const ids = new Set<string>();
    for (const row of feedRows) {
      if (row.id) ids.add(row.id);
    }
    for (const row of logbookRows) {
      if (row.id) ids.add(row.id);
    }
    if (ids.size === 0 && connectionId && feedRows.length > 0) {
      ids.add(connectionId);
    }
    return [...ids];
  }, [connectionId, feedRows, logbookRows]);

  const holenLabelFor = useCallback(
    (id: string) => {
      const row = siblings.find((item) => item.id === id);
      return (
        row?.remoteDisplayName?.trim() ||
        row?.institutionName?.trim() ||
        copy.scopeTitle(
          (row?.remoteKind as BankAisConnectScope | null) ?? "cash",
        )
      );
    },
    [copy, siblings],
  );

  const onFetchActuals = useCallback(() => {
    if (syncIds.length === 0) return;
    const failedLabels: string[] = [];
    startBankAisActualsSync(async () => {
      seedBankAisHolenLines(
        syncIds.map((id) => ({ id, label: holenLabelFor(id) })),
      );
      const result = await runBankAisHolenSync({
        connectionIds: syncIds,
        collectActualsIds: true,
        onProgress: (event) => {
          if (event.phase === "failed") {
            failedLabels.push(holenLabelFor(event.connectionId));
          }
          noteBankAisHolenProgress(event);
        },
      });
      if (failedLabels.length > 0) {
        toast.message(copy.toastDownloadFailed(failedLabels.join(", ")));
      }
      if (result.okCount > 0) {
        setDidFetchActuals(true);
        showBankAisHolenResultToast(result, copy, toastCaptainError);
        dispatchBankAisRulesSuggest(result.createdIds);
        dispatchAccountsRowsRefresh();
        router.refresh();
      } else if (result.lastError) {
        toastCaptainError(copy.toastSyncFailed, result.lastError);
      }
    });
  }, [copy, holenLabelFor, router, syncIds, toastCaptainError]);

  const holenAutoKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      holenAutoKeyRef.current = null;
      return;
    }
    if (!showSynced || syncBusy || !needsFirstFetch || syncIds.length === 0) {
      return;
    }
    const key = `${connectionId ?? ""}:${syncIds.join(",")}`;
    if (holenAutoKeyRef.current === key) return;
    holenAutoKeyRef.current = key;
    onFetchActuals();
  }, [
    connectionId,
    needsFirstFetch,
    onFetchActuals,
    open,
    showSynced,
    syncBusy,
    syncIds,
  ]);

  const flowStep: BankAisFlowStepId | null =
    rematchAddMore || rematchLoading
      ? null
      : connecting
        ? "connect"
        : assigning || mapLoadFailed
          ? "map"
          : showSynced
            ? "sync"
            : null;

  const retryComplete = useCallback(async () => {
    if (!connectionId) return;
    const gen = completeGenRef.current + 1;
    completeGenRef.current = gen;
    const pollId = window.setInterval(() => {
      void captainFetchJson<BankAisPlatformStatus>("/api/bank-ais/status")
        .then((status) => {
          if (completeGenRef.current !== gen) return;
          setConnections(
            bankAisMapSheetConnections(
              status.connections,
              connectionId,
              rematch,
            ),
          );
        })
        .catch(() => {});
    }, 2_000);
    try {
      const data = await fetchBankAisConnectCompleteOnce(
        connectionId,
        async () => {
          const [complete, accountsRes] = await Promise.all([
            captainFetchJson<{
              connections?: BankAisConnectionRow[];
              createdIds?: string[];
              link?: string | null;
            }>(`/api/bank-ais/connections/${connectionId}/complete`, {
              method: "POST",
            }),
            captainFetchJson<{ accounts?: CashAccountOption[] }>(
              withHouseholdPersonQuery("/api/settings/accounts"),
            ),
          ]);
          return {
            connections: complete.connections ?? [],
            createdIds: complete.createdIds ?? [],
            link: complete.link ?? null,
            accounts: accountsRes.accounts ?? [],
          };
        },
      );
      if (completeGenRef.current !== gen) return;
      if (data.link) {
        window.location.assign(data.link);
        return;
      }
      const rows = data.connections ?? [];
      const cash = (data.accounts ?? []).filter((account) =>
        accountCanAppearInBankAisMap(account.accountType),
      );
      dispatchBankAisRulesSuggest(data.createdIds ?? []);
      if ((data.createdIds ?? []).length > 0) {
        dispatchAccountsRowsRefresh();
      }
      setCashAccounts(cash);
      setConnections((current) => {
        const prior =
          current.length > 0
            ? current
            : bankAisMapSheetConnections(
                initialStatus?.connections ?? [],
                connectionId,
                rematch,
              );
        return mergeBankAisConnectionRows(prior, rows);
      });
      if (bankAisGroupNeedsAccountMap(rows)) {
        const actorUserId = await loadViewerUserId();
        if (completeGenRef.current !== gen) return;
        setDraft(
          buildBankAisMapDraftWithCash(rows, cash, {
            actorHolders,
            preferredAccountId,
            actorUserId,
          }),
        );
      }
    } catch (err) {
      if (completeGenRef.current !== gen) return;
      toastCaptainError(copy.toastConnectFailed, err);
    } finally {
      window.clearInterval(pollId);
      if (completeGenRef.current === gen) {
        setSettledFor(connectionId);
        setBusy(false);
      }
    }
  }, [
    actorHolders,
    connectionId,
    copy.toastConnectFailed,
    initialStatus,
    loadViewerUserId,
    preferredAccountId,
    rematch,
    toastCaptainError,
  ]);

  useEffect(() => {
    if (outcome !== "pending" || !connectionId) return;
    if (autoCompleteStartedRef.current === connectionId) return;
    autoCompleteStartedRef.current = connectionId;
    void retryComplete();
  }, [outcome, connectionId, retryComplete]);

  async function submitMap() {
    if (!connectionId) return;
    setBusy(true);
    try {
      const mapped = await captainFetchJson<{ createdIds?: string[] }>(
        `/api/bank-ais/connections/${connectionId}/map`,
        {
          method: "POST",
          body: JSON.stringify({
            items: siblings.map((row) => {
              const item = draft[row.id];
              const action = item?.action ?? "skip";
              const accountId =
                action === "link" ? item?.accountId?.trim() || null : null;
              return {
                connectionId: row.id,
                action,
                ...(action === "link" && accountId ? { accountId } : {}),
              };
            }),
          }),
        },
      );
      dispatchBankAisRulesSuggest(mapped.createdIds ?? []);
      dispatchAccountsRowsRefresh();
      setMapApplied(true);
      try {
        const status = await captainFetchJson<BankAisPlatformStatus>(
          "/api/bank-ais/status",
        );
        const origin =
          status.connections.find((row) => row.id === connectionId) ??
          status.connections[0] ??
          null;
        const inventory = bankAisMapSheetConnections(
          status.connections,
          origin?.id ?? connectionId,
          rematch,
        );
        const group = listBankAisOriginSiblings(inventory, origin?.id, {
          includeRevokedSiblings: rematch,
        });
        setConnections(inventory);
        setDraft(
          buildBankAisMapDraftWithCash(group, cashAccounts, {
            actorHolders,
            preferredAccountId,
            actorUserId: viewerUserId,
          }),
        );
      } catch {
        // The map is saved. The open rows stay until the next status load.
      }
      router.refresh();
    } catch (err) {
      toastCaptainError(copy.toastMapFailed, err);
    } finally {
      setBusy(false);
    }
  }

  const side = isMobile ? "bottom" : "right";
  const mapReady =
    !needsMap ||
    siblings.every((row) => {
      const item = draft[row.id];
      if (!item) return false;
      if (item.action === "link") return Boolean(item.accountId?.trim());
      return true;
    });

  return (
    <>
      <Sheet
        open={open}
        disablePointerDismissal={retryOpen}
        onOpenChange={(next) => {
          if (!next && !bankAisFetchJobLive()) {
            setConnections([]);
            setDraft({});
          }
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
              "max-h-[95dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]",
          )}
        >
          <SheetHeader className="shrink-0 border-b border-border/30 px-5 py-4 pr-12 text-left sm:px-6">
            <SheetTitle className="text-lg font-semibold tracking-tight text-pretty">
              {title}
            </SheetTitle>
            <SheetDescription className="captain-type-meta text-muted-foreground text-pretty">
              {body}
            </SheetDescription>
            {flowStep ? (
              <BankAisFlowStepper
                current={flowStep}
                labels={{
                  connect: copy.flowStepConnect,
                  map: copy.flowStepMap,
                  sync: copy.flowStepSync,
                }}
                ariaLabel={copy.flowStepperAria}
              />
            ) : null}
          </SheetHeader>

          <BankAisReturnSheetBody
            assigning={assigning}
            showCashLookback={showCashLookback}
            copy={copy}
            closeSheet={closeSheet}
            mapLoadFailed={mapLoadFailed}
            outcome={outcome}
            holenSession={holenSession}
            showSynced={showSynced}
            rematchAddMore={rematchAddMore}
            bankReady={bankReady}
            mapLoading={mapLoading}
            connecting={connecting}
            recapBanks={recapBanks}
            siblings={siblings}
            connectionId={connectionId}
            leftoverScopes={leftoverScopes}
            notIncludedScopes={notIncludedScopes}
            linkedScopes={linkedScopes}
            leftoverScopeSet={leftoverScopeSet}
            busy={busy}
            returnTo={returnTo}
            rematch={rematch}
            setConnections={setConnections}
            toastCaptainError={toastCaptainError}
            depotOnlyMapped={depotOnlyMapped}
            setRetryOpen={setRetryOpen}
            needsMap={needsMap}
            draft={draft}
            holderGroups={holderGroups}
            cashAccounts={cashAccounts}
            grokSuggestedIds={grokSuggestedIds}
            editedRemoteIdsRef={editedRemoteIdsRef}
            setDraft={setDraft}
            setGrokSuggestedIds={setGrokSuggestedIds}
            holenLabelFor={holenLabelFor}
            mapReady={mapReady}
            submitMap={submitMap}
            setMapReload={setMapReload}
            syncBusy={syncBusy}
            needsFirstFetch={needsFirstFetch}
            onFetchActuals={onFetchActuals}
            router={router}
            feedRows={feedRows}
            logbookRows={logbookRows}
            settledFor={settledFor}
            setSettledFor={setSettledFor}
            autoCompleteStartedRef={autoCompleteStartedRef}
            retryComplete={retryComplete}
          />
        </SheetContent>
      </Sheet>

      <BankAisConnectSheet
        open={retryOpen}
        onOpenChange={setRetryOpen}
        returnTo={returnTo}
        initialStatus={initialStatus}
      />
    </>
  );
}
