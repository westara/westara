"use client";

import { Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { useRouter } from "next/navigation";
import type { Dispatch, SetStateAction } from "react";
import { BankAisConnectScopeList } from "@/components/captain/bank-ais/bank-ais-connect-scope-list";
import { BankAisHolenProgress } from "@/components/captain/bank-ais/bank-ais-holen-progress";
import { BankAisMapRemoteRow } from "@/components/captain/bank-ais/bank-ais-map-remote-row";
import { NoBuiltInAiHint } from "@/components/captain/intelligence/no-built-in-ai-notice";
import { Button } from "@/components/ui/button";
import { SheetFooter } from "@/components/ui/sheet";
import type { BankAisCopy } from "@/hooks/use-bank-ais-copy";
import type { useBankAisHolenSession } from "@/hooks/use-bank-ais-holen-session";
import { useNoBuiltInAiSource } from "@/hooks/use-no-built-in-ai-source";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  type BankAisHolderGroup,
  bankAisHolderLooksJoint,
  formatAisHolderHeading,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  bankAisScopeTitles,
  postBankAisAddScopes,
  postBankAisRemoveScopes,
} from "@/lib/captain/bank-ais/bank-ais-scope-actions-client";
import {
  type BankAisConnectionRow,
  type BankAisConnectScope,
  type BankAisPlatformStatus,
  bankAisIsDownloadFailedMarker,
  bankAisMapSheetConnections,
  bankAisOffersAccountTypeChanges,
  refineAggregationAccountKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  BANK_AIS_ASSIGN_HELP_HREF,
  BANK_AIS_FETCH_HELP_HREF,
  BANK_AIS_TROUBLESHOOT_HELP_HREF,
  type BankAisMapDraft,
  type BankAisReturnTo,
  bankAisActualsHref,
  bankAisAddedScopeSplit,
  bankAisMapKindRank,
  formatBankAisReturnSyncBankMeta,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import type { BankAisVendorGroup } from "@/lib/captain/bank-ais/bank-ais-vendor-group-shared";
import { budgetSpendImportHref } from "@/lib/captain/budget/budget-bank-import-shared";
import { LOGBOOK_FORM_BTN_GOLD } from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type CashAccountOption = {
  id: string;
  name: string;
  accountType: string;
  ownerLabel?: string | null;
  ibanLast4?: string | null;
  iban?: string | null;
  isPortemonnaie?: boolean | null;
};

type BankAisReturnSheetBodyProps = {
  assigning: boolean;
  showCashLookback: boolean;
  copy: BankAisCopy;
  closeSheet: () => void;
  mapLoadFailed: boolean;
  outcome: string;
  holenSession: ReturnType<typeof useBankAisHolenSession>;
  showSynced: boolean;
  rematchAddMore: boolean;
  bankReady: boolean;
  mapLoading: boolean;
  connecting: boolean;
  recapBanks: readonly BankAisVendorGroup<BankAisConnectionRow>[];
  siblings: readonly BankAisConnectionRow[];
  connectionId: string | null;
  leftoverScopes: readonly BankAisConnectScope[];
  notIncludedScopes: ReadonlySet<BankAisConnectScope>;
  linkedScopes: ReadonlySet<BankAisConnectScope>;
  leftoverScopeSet: ReadonlySet<BankAisConnectScope>;
  busy: boolean;
  returnTo: BankAisReturnTo;
  rematch: boolean;
  setConnections: Dispatch<SetStateAction<BankAisConnectionRow[]>>;
  toastCaptainError: (title: string, err: unknown) => void;
  depotOnlyMapped: boolean;
  setRetryOpen: (open: boolean) => void;
  needsMap: boolean;
  draft: Record<string, BankAisMapDraft>;
  holderGroups: readonly BankAisHolderGroup<BankAisConnectionRow>[];
  cashAccounts: readonly CashAccountOption[];
  grokSuggestedIds: readonly string[];
  editedRemoteIdsRef: { current: Set<string> };
  setDraft: Dispatch<SetStateAction<Record<string, BankAisMapDraft>>>;
  setGrokSuggestedIds: Dispatch<SetStateAction<string[]>>;
  holenLabelFor: (id: string) => string;
  mapReady: boolean;
  submitMap: () => void | Promise<void>;
  setMapReload: Dispatch<SetStateAction<number>>;
  syncBusy: boolean;
  needsFirstFetch: boolean;
  onFetchActuals: () => void;
  router: ReturnType<typeof useRouter>;
  feedRows: readonly { id?: string | null }[];
  logbookRows: readonly { id?: string | null }[];
  settledFor: string | null;
  setSettledFor: Dispatch<SetStateAction<string | null>>;
  autoCompleteStartedRef: { current: string | null };
  retryComplete: () => void | Promise<void>;
};

/** Scroll body and footer of the bank return sheet. */
export function BankAisReturnSheetBody(props: BankAisReturnSheetBodyProps) {
  const {
    assigning,
    showCashLookback,
    copy,
    closeSheet,
    mapLoadFailed,
    outcome,
    holenSession,
    showSynced,
    rematchAddMore,
    bankReady,
    mapLoading,
    connecting,
    recapBanks,
    siblings,
    connectionId,
    leftoverScopes,
    notIncludedScopes,
    linkedScopes,
    leftoverScopeSet,
    busy,
    returnTo,
    rematch,
    setConnections,
    toastCaptainError,
    depotOnlyMapped,
    setRetryOpen,
    needsMap,
    draft,
    holderGroups,
    cashAccounts,
    grokSuggestedIds,
    editedRemoteIdsRef,
    setDraft,
    setGrokSuggestedIds,
    holenLabelFor,
    mapReady,
    submitMap,
    setMapReload,
    syncBusy,
    needsFirstFetch,
    onFetchActuals,
    router,
    feedRows,
    logbookRows,
    settledFor,
    setSettledFor,
    autoCompleteStartedRef,
    retryComplete,
  } = props;

  async function refreshReturnRows() {
    if (!connectionId) return;
    const status = await captainFetchJson<BankAisPlatformStatus>(
      "/api/bank-ais/status",
    );
    setConnections(
      bankAisMapSheetConnections(status.connections, connectionId, rematch),
    );
  }

  const leftoverKontenarten =
    bankAisOffersAccountTypeChanges(siblings[0]?.provider) &&
    connectionId &&
    (leftoverScopes.length > 0 || notIncludedScopes.size > 0) ? (
      <BankAisConnectScopeList
        copy={copy}
        linkedScopes={linkedScopes}
        leftoverScopes={leftoverScopeSet}
        notIncludedScopes={notIncludedScopes}
        notIncludedLabel={(scope) =>
          copy.toastAddScopeUnavailable(copy.scopeTitle(scope))
        }
        canAdd={!siblings.some((row) => row.disconnectScheduledAt)}
        canRemove={!siblings.some((row) => row.disconnectScheduledAt)}
        disconnectPending={siblings.some((row) =>
          Boolean(row.disconnectScheduledAt),
        )}
        busy={busy}
        onAddScopes={(scopes, options) => {
          if (!connectionId) return;
          const types = bankAisScopeTitles(scopes, copy.scopeTitle);
          return postBankAisAddScopes({
            connectionId,
            scopes,
            returnTo,
            consentRefresh: options?.consentRefresh,
          })
            .then(async (data) => {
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
                await refreshReturnRows();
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
            })
            .catch((err) => {
              if (
                err instanceof CaptainFetchError &&
                (err.code === "VENDOR_UNAVAILABLE" ||
                  err.code === "VENDOR_REJECTED")
              ) {
                toast.message(copy.toastVendorUnavailable);
                return;
              }
              toastCaptainError(copy.toastAddScopeFailed(types), err);
            });
        }}
        onRemoveScopes={(scopes) => {
          if (!connectionId) return false;
          const types = bankAisScopeTitles(scopes, copy.scopeTitle);
          return postBankAisRemoveScopes({
            connectionId,
            scopes,
          })
            .then(async (data) => {
              if (
                data.refused === "last_type" ||
                data.refused === "last_account"
              ) {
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
              await refreshReturnRows();
              if ((data.failed?.length ?? 0) > 0) {
                toast.message(copy.toastRemovePartial);
                return false;
              }
              toast.message(copy.toastRemoveDone(types));
              return true;
            })
            .catch((err) => {
              toastCaptainError(copy.toastRemoveFailed(types), err);
              return false;
            });
        }}
        onHelpClick={closeSheet}
      />
    ) : null;

  const noAiSource = useNoBuiltInAiSource();
  return (
    <>
      <div
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-3 pb-6 sm:px-6"
        aria-busy={mapLoading || connecting || busy}
      >
        {assigning ? (
          <p className="captain-type-meta pb-3 text-muted-foreground/90 text-pretty">
            {showCashLookback ? (
              <>
                {copy.lookbackLine}
                {" · "}
                <Link
                  href={budgetSpendImportHref()}
                  className="text-[var(--captain-gold-dim)] underline-offset-2 transition-colors hover:text-foreground hover:underline"
                  onClick={closeSheet}
                >
                  {copy.lookbackImport}
                </Link>
                {" · "}
              </>
            ) : null}
            <Link
              href={BANK_AIS_ASSIGN_HELP_HREF}
              className="text-[var(--captain-gold-dim)] underline-offset-2 transition-colors hover:text-foreground hover:underline"
              onClick={closeSheet}
            >
              {copy.mapHelpLink}
            </Link>
          </p>
        ) : null}
        {!assigning &&
        (mapLoadFailed || outcome === "pending" || outcome === "error") ? (
          <p className="captain-type-meta pb-3 text-pretty">
            <Link
              href={BANK_AIS_TROUBLESHOOT_HELP_HREF}
              className="text-[var(--captain-gold-dim)] underline-offset-2 transition-colors hover:text-foreground hover:underline"
              onClick={closeSheet}
            >
              {copy.troubleshootHelpLink}
            </Link>
          </p>
        ) : null}
        {holenSession.busy && holenSession.lines.length > 0 && !showSynced ? (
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
        {rematchAddMore && bankReady && !mapLoading && !connecting ? (
          <div
            className="space-y-4 py-1"
            data-testid="bank-ais-return-add-more"
          >
            {recapBanks[0] ? (
              <div className="space-y-0.5">
                <p className="text-base font-medium leading-snug text-pretty text-foreground">
                  {recapBanks[0].institutionName || copy.title}
                </p>
                <p className="captain-type-meta text-muted-foreground">
                  {formatBankAisReturnSyncBankMeta(recapBanks[0].connections) ??
                    copy.alreadyLinkedAtBank}
                </p>
              </div>
            ) : null}
            {leftoverKontenarten}
          </div>
        ) : null}
        {showSynced ? (
          <div className="space-y-4 py-1" data-testid="bank-ais-return-sync">
            <div className="space-y-1.5">
              <p className="text-base font-medium tracking-tight text-pretty text-foreground">
                {depotOnlyMapped
                  ? copy.returnSyncDepotTitle
                  : copy.returnSyncTitle}
              </p>
              <p className="captain-type-meta text-pretty text-muted-foreground">
                {depotOnlyMapped
                  ? copy.returnSyncDepotBody
                  : copy.returnSyncBody}
              </p>
              {siblings.some((row) =>
                bankAisIsDownloadFailedMarker(row.lastError),
              ) ? (
                <p className="captain-type-meta text-pretty text-muted-foreground">
                  {copy.downloadFailedNote}
                </p>
              ) : null}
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
              <p className="captain-type-meta text-pretty">
                {showCashLookback ? (
                  <>
                    <Link
                      href={budgetSpendImportHref()}
                      className="text-[var(--captain-gold-dim)] underline-offset-2 transition-colors hover:text-foreground hover:underline"
                      onClick={closeSheet}
                    >
                      {copy.lookbackImport}
                    </Link>
                    {" · "}
                  </>
                ) : null}
                <Link
                  href={BANK_AIS_FETCH_HELP_HREF}
                  className="text-[var(--captain-gold-dim)] underline-offset-2 transition-colors hover:text-foreground hover:underline"
                  onClick={closeSheet}
                >
                  {copy.fetchHelpLink}
                </Link>
              </p>
            </div>
            {recapBanks.length > 0 ? (
              <ul className="space-y-2.5 border-t border-border/40 pt-3">
                {recapBanks.map((group) => {
                  const meta =
                    formatBankAisReturnSyncBankMeta(group.connections) ??
                    copy.returnAccounts(group.connections.length);
                  return (
                    <li
                      key={group.id}
                      className="min-w-0"
                      data-testid="bank-ais-return-sync-bank"
                    >
                      <p className="text-sm font-medium leading-snug text-pretty text-foreground">
                        {group.institutionName || copy.title}
                      </p>
                      <p className="captain-type-meta text-muted-foreground">
                        {meta}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {leftoverKontenarten}
            <div className="flex flex-col items-stretch gap-2 pt-1">
              {rematch ? null : (
                <Button
                  type="button"
                  variant="outline"
                  className="captain-button-outline captain-touch h-11 w-full"
                  onClick={() => setRetryOpen(true)}
                  data-testid="bank-ais-add-another-bank"
                >
                  {copy.addAnotherBank}
                </Button>
              )}
            </div>
          </div>
        ) : null}
        {mapLoading && !needsMap ? (
          <p className="flex items-center gap-2 py-4 captain-type-meta text-muted-foreground">
            <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
            {copy.loading}
          </p>
        ) : null}
        {connecting ? (
          <div
            className="space-y-3 py-2"
            data-testid="bank-ais-return-connecting"
            aria-live="polite"
          >
            {siblings.length > 0 ? (
              <BankAisHolenProgress
                title={copy.returnConnecting}
                body={copy.returnConnectingBody}
                lines={siblings.map((row) => ({
                  id: row.id,
                  label: holenLabelFor(row.id),
                  phase: bankAisIsDownloadFailedMarker(row.lastError)
                    ? "failed"
                    : "waiting",
                }))}
                labelFor={(phase) =>
                  phase === "failed"
                    ? copy.syncAccountDownloadFailed
                    : copy.syncAccountWaiting
                }
              />
            ) : (
              <p className="flex items-center gap-2 py-2 text-sm text-foreground">
                <Loader2
                  className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
                {copy.returnConnecting}
              </p>
            )}
          </div>
        ) : null}
        {needsMap ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="captain-type-meta text-pretty text-muted-foreground">
                {copy.mapProgressBody}
              </p>
              {noAiSource ? (
                <NoBuiltInAiHint
                  source={noAiSource}
                  spot="account_mapping"
                  show={holderGroups.some((group) =>
                    group.rows.some(
                      (row) =>
                        refineAggregationAccountKind(
                          row.remoteKind,
                          row.remoteDisplayName,
                        ) === "unknown",
                    ),
                  )}
                />
              ) : null}
              <p
                className="captain-type-meta text-muted-foreground"
                data-testid="bank-ais-map-recap"
              >
                {copy.mapRecap(
                  Object.values(draft).filter((item) => item.action !== "skip")
                    .length,
                  Object.values(draft).filter((item) => item.action === "skip")
                    .length,
                )}
              </p>
            </div>
            {holderGroups.flatMap((group) => {
              const showHolderHead = holderGroups.length > 1;
              const groupHeading =
                group.relation === "self"
                  ? copy.mapHolderOwn
                  : group.relation === "unknown"
                    ? copy.mapHolderUnknown
                    : (formatAisHolderHeading(group.label) ??
                      copy.mapHolderUnknown);
              const groupHint =
                group.relation === "other"
                  ? copy.mapHolderOtherHint
                  : group.relation === "household"
                    ? bankAisHolderLooksJoint(group.label)
                      ? copy.mapHolderJointHint
                      : copy.mapHolderOtherHint
                    : null;
              const rows = [...group.rows]
                .sort(
                  (left, right) =>
                    bankAisMapKindRank(
                      refineAggregationAccountKind(
                        left.remoteKind,
                        left.remoteDisplayName,
                      ),
                    ) -
                    bankAisMapKindRank(
                      refineAggregationAccountKind(
                        right.remoteKind,
                        right.remoteDisplayName,
                      ),
                    ),
                )
                .flatMap((row) => {
                  const item = draft[row.id];
                  if (!item) return [];
                  const refinedKind = refineAggregationAccountKind(
                    row.remoteKind,
                    row.remoteDisplayName,
                  );
                  return [
                    <BankAisMapRemoteRow
                      key={row.id}
                      row={row}
                      item={item}
                      siblings={siblings}
                      cashAccounts={cashAccounts}
                      draft={draft}
                      showHolderHead={showHolderHead}
                      holderLabel={group.label}
                      holderRelation={group.relation}
                      fallbackTitle={copy.title}
                      kindLabel={copy.kindLabel(refinedKind)}
                      unclear={
                        refinedKind === "unknown" ? copy.mapUnclear : null
                      }
                      changeLabel={copy.mapChange}
                      actionLabels={{
                        link: copy.mapActionLink,
                        create: copy.mapActionCreate,
                        skip: copy.mapActionSkip,
                      }}
                      sentenceSkip={copy.mapSentenceSkip}
                      pickAccountLabel={copy.mapPickAccount}
                      noMatchLabel={copy.mapNoMatch}
                      accountsReady={!mapLoading}
                      downloadFailedLabel={copy.syncAccountDownloadFailed}
                      alreadyAssigned={copy.mapAlreadyAssigned}
                      alreadyLinked={copy.mapAlreadyLinked}
                      alreadyLinkedTo={copy.mapAlreadyLinkedTo}
                      twinHint={copy.mapTwinHint}
                      twinHintLink={copy.mapTwinHintLink}
                      holderCreateFor={copy.mapHolderCreateFor}
                      grokHint={copy.mapGrokHint}
                      typedLinkedHint={copy.mapTypedLinked}
                      typedAskHint={copy.mapTypedAsk}
                      grokSuggested={grokSuggestedIds.includes(row.id)}
                      closeSheet={closeSheet}
                      editedRemoteIdsRef={editedRemoteIdsRef}
                      setDraft={setDraft}
                      setGrokSuggestedIds={setGrokSuggestedIds}
                    />,
                  ];
                });
              if (rows.length === 0) return [];
              const list = (
                <div
                  key={`rows-${group.key || "unknown"}`}
                  className="divide-y divide-border/50 border-t border-border/50"
                >
                  {rows}
                </div>
              );
              if (!showHolderHead) return [list];
              return [
                <div
                  key={`holder-${group.key || "unknown"}`}
                  className="space-y-2"
                >
                  <div className="space-y-0.5">
                    <p
                      className={cn(
                        "text-base font-semibold tracking-tight sm:text-sm",
                        group.relation === "unknown"
                          ? "text-muted-foreground"
                          : "text-foreground",
                      )}
                    >
                      {groupHeading}
                    </p>
                    {groupHint ? (
                      <p className="captain-type-meta text-muted-foreground">
                        {groupHint}
                      </p>
                    ) : null}
                  </div>
                  {list}
                </div>,
              ];
            })}
          </div>
        ) : null}
      </div>
      <SheetFooter className="shrink-0 gap-2 border-t border-border/30 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-col sm:px-6">
        {needsMap ? (
          <Button
            type="button"
            variant="gold"
            className={cn(
              LOGBOOK_FORM_BTN_GOLD,
              "captain-touch h-11 w-full gap-2",
            )}
            disabled={!mapReady || busy}
            aria-busy={busy}
            onClick={() => {
              void submitMap();
            }}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {copy.mapImport}
          </Button>
        ) : rematchAddMore ? null : mapLoadFailed ? (
          <Button
            type="button"
            variant="gold"
            className={cn(LOGBOOK_FORM_BTN_GOLD, "captain-touch h-11 w-full")}
            onClick={() => setMapReload((n) => n + 1)}
          >
            {copy.returnRetry}
          </Button>
        ) : mapLoading ? (
          <Button
            type="button"
            variant="gold"
            className={cn(
              LOGBOOK_FORM_BTN_GOLD,
              "captain-touch h-11 w-full gap-2",
            )}
            disabled
            aria-busy
          >
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {copy.mapTitle}
          </Button>
        ) : showSynced ? (
          <Button
            type="button"
            variant="gold"
            className={cn(
              LOGBOOK_FORM_BTN_GOLD,
              "captain-touch h-11 w-full gap-2",
            )}
            disabled={mapLoading || busy || syncBusy}
            aria-busy={syncBusy || busy}
            onClick={() => {
              if (needsFirstFetch) {
                onFetchActuals();
                return;
              }
              closeSheet();
              router.push(
                feedRows.length > 0
                  ? bankAisActualsHref()
                  : logbookRows.length > 0
                    ? "/log"
                    : "/accounts",
              );
            }}
          >
            {syncBusy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : needsFirstFetch ? (
              <RefreshCw className="size-4" aria-hidden />
            ) : null}
            {needsFirstFetch
              ? feedRows.length > 0 && logbookRows.length > 0
                ? copy.syncBankNow
                : logbookRows.length > 0
                  ? copy.syncDepotNow
                  : copy.syncNow
              : feedRows.length > 0
                ? copy.returnViewActuals
                : logbookRows.length > 0
                  ? copy.returnViewLogbook
                  : copy.returnViewAccounts}
          </Button>
        ) : outcome === "signin" ? (
          <Button
            type="button"
            variant="gold"
            className={cn(LOGBOOK_FORM_BTN_GOLD, "captain-touch h-11 w-full")}
            onClick={() => {
              closeSheet();
              router.push("/login");
            }}
          >
            {copy.returnRetry}
          </Button>
        ) : (
          <Button
            type="button"
            variant="gold"
            className={cn(
              LOGBOOK_FORM_BTN_GOLD,
              "captain-touch h-11 w-full gap-2",
            )}
            disabled={busy || connecting}
            aria-busy={busy || connecting}
            onClick={() => {
              if (connectionId && outcome === "pending") {
                if (settledFor !== connectionId) return;
                setSettledFor(null);
                autoCompleteStartedRef.current = connectionId;
                void retryComplete();
                return;
              }
              closeSheet();
              setRetryOpen(true);
            }}
          >
            {busy || connecting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {copy.returnRetry}
          </Button>
        )}
        {needsMap ? null : (
          <button
            type="button"
            className="captain-touch min-h-11 rounded-full px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
            onClick={() => {
              closeSheet();
            }}
          >
            {copy.returnDone}
          </button>
        )}
      </SheetFooter>
    </>
  );
}
