"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { AccountsHubActionButton } from "@/components/captain/accounts/accounts-hub-action-button";
import { BankAisConnectScopeChoice } from "@/components/captain/bank-ais/bank-ais-connect-picker-parts";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import type { PlanUpgradeRescuePanel } from "@/lib/billing/plan-upgrade-rescue-shared";
import { planUpgradeRescueFromApiError } from "@/lib/billing/plan-upgrade-rescue-shared";
import { AGGREGATION_CONNECT_SCOPES } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  bankAisScopeTitles,
  postBankAisAddScopes,
  postBankAisRemoveScopes,
} from "@/lib/captain/bank-ais/bank-ais-scope-actions-client";
import {
  type BankAisConnectionRow,
  type BankAisConnectScope,
  type BankAisPlatformStatus,
  bankAisAddMoreScopes,
  bankAisLinkedScopes,
  bankAisScopesNotOnLogin,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  BANK_AIS_ADD_MORE_HELP_HREF,
  type BankAisReturnTo,
  bankAisAddedScopeSplit,
  dispatchBankAisMap,
  isBankAisConsentCannotAdd,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type BankAisCopy = ReturnType<typeof useBankAisCopy>;

type BankAisConnectScopeListProps = {
  copy: Pick<
    BankAisCopy,
    | "scopeLegend"
    | "alreadyLinkedChip"
    | "addMoreHelpLink"
    | "scopeTitle"
    | "scopeMeta"
    | "addSelected"
    | "removeSelected"
    | "removeConfirmTitle"
    | "removeConfirmBody"
    | "removeConfirmAction"
    | "cancel"
    | "removeLastTypeHint"
    | "consentRefreshTitle"
    | "consentRefreshBody"
    | "consentRefreshAction"
  >;
  linkedScopes: ReadonlySet<BankAisConnectScope>;
  leftoverScopes: ReadonlySet<BankAisConnectScope>;
  notIncludedScopes?: ReadonlySet<BankAisConnectScope>;
  notIncludedLabel?: (scope: BankAisConnectScope) => string;
  canAdd: boolean;
  canRemove?: boolean;
  disconnectPending?: boolean;
  busy?: boolean;
  /** Sheet footer element. Add and Remove render there instead of in the list. */
  actionsHost?: HTMLElement | null;
  onAddScopes: (
    scopes: BankAisConnectScope[],
    options?: { consentRefresh?: boolean },
  ) => Promise<unknown> | undefined;
  onRemoveScopes?: (
    scopes: BankAisConnectScope[],
  ) => Promise<boolean | undefined> | boolean | undefined;
  collapsible?: boolean;
  onHelpClick?: () => void;
};

/** Full Kontenarten map. Ticks stay local until Add or Remove. */
export function BankAisConnectScopeList({
  copy,
  linkedScopes,
  leftoverScopes,
  notIncludedScopes,
  notIncludedLabel,
  canAdd,
  canRemove = false,
  disconnectPending = false,
  busy = false,
  actionsHost = null,
  onAddScopes,
  onRemoveScopes,
  collapsible = false,
  onHelpClick,
}: BankAisConnectScopeListProps) {
  const [addTicks, setAddTicks] = useState<BankAisConnectScope[]>([]);
  const [removeTicks, setRemoveTicks] = useState<BankAisConnectScope[]>([]);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [consentScopes, setConsentScopes] = useState<
    BankAisConnectScope[] | null
  >(null);
  const [actionBusy, setActionBusy] = useState(false);
  const actionLock = useRef(false);
  const locked = busy || actionBusy;

  function toggle(list: BankAisConnectScope[], scope: BankAisConnectScope) {
    return list.includes(scope)
      ? list.filter((item) => item !== scope)
      : [...list, scope];
  }

  const removeWouldClearLogin =
    linkedScopes.size > 0 &&
    [...linkedScopes].every((scope) => removeTicks.includes(scope));
  const addReady =
    canAdd && !disconnectPending && !locked && addTicks.length > 0;
  const removeReady =
    canRemove &&
    !disconnectPending &&
    !locked &&
    removeTicks.length > 0 &&
    !removeWouldClearLogin &&
    Boolean(onRemoveScopes);

  function beginAction(): boolean {
    if (actionLock.current || busy) return false;
    actionLock.current = true;
    setActionBusy(true);
    return true;
  }

  function endAction() {
    actionLock.current = false;
    setActionBusy(false);
  }

  const showAddAction = canAdd && leftoverScopes.size > 0;
  const showRemoveAction =
    canRemove && linkedScopes.size > 0 && Boolean(onRemoveScopes);
  const actionButtons =
    showAddAction || showRemoveAction ? (
      <div className="grid gap-2">
        {showAddAction ? (
          <AccountsHubActionButton
            type="button"
            actionVariant="primary"
            disabled={!addReady}
            aria-busy={locked}
            onClick={() => {
              if (!beginAction()) return;
              void Promise.resolve(onAddScopes(addTicks))
                .then((result) => {
                  if (isBankAisConsentCannotAdd(result)) {
                    setConsentScopes(addTicks);
                  }
                })
                .finally(endAction);
            }}
          >
            {copy.addSelected(addTicks.map((scope) => copy.scopeTitle(scope)))}
          </AccountsHubActionButton>
        ) : null}
        {showRemoveAction ? (
          <AccountsHubActionButton
            type="button"
            actionVariant="destructive"
            disabled={!removeReady}
            onClick={() => setConfirmRemove(true)}
          >
            {copy.removeSelected(
              removeTicks.map((scope) => copy.scopeTitle(scope)),
            )}
          </AccountsHubActionButton>
        ) : null}
      </div>
    ) : null;

  const rows = (
    <>
      <div className="grid gap-1.5">
        {AGGREGATION_CONNECT_SCOPES.map((scope) => {
          const alreadyOn = linkedScopes.has(scope);
          const notIncluded = !alreadyOn && notIncludedScopes?.has(scope);
          const canTickAdd =
            canAdd &&
            leftoverScopes.has(scope) &&
            !notIncluded &&
            !disconnectPending;
          const canTickRemove = canRemove && alreadyOn && !disconnectPending;
          const pressed = alreadyOn
            ? removeTicks.includes(scope)
            : addTicks.includes(scope);
          return (
            <BankAisConnectScopeChoice
              key={scope}
              pressed={pressed}
              alreadyOn={alreadyOn && !pressed}
              alreadyOnLabel={copy.alreadyLinkedChip}
              title={copy.scopeTitle(scope)}
              meta={
                notIncluded
                  ? notIncludedLabel?.(scope)
                  : scope === "loan" || scope === "membership"
                    ? copy.scopeMeta(scope)
                    : undefined
              }
              busy={locked && pressed}
              onToggle={
                locked
                  ? undefined
                  : canTickAdd
                    ? () => setAddTicks((current) => toggle(current, scope))
                    : canTickRemove
                      ? () =>
                          setRemoveTicks((current) => toggle(current, scope))
                      : undefined
              }
            />
          );
        })}
      </div>
      {removeWouldClearLogin ? (
        <p className="captain-type-meta text-muted-foreground">
          {copy.removeLastTypeHint}
        </p>
      ) : null}
      {actionButtons
        ? actionsHost
          ? createPortal(actionButtons, actionsHost)
          : actionButtons
        : null}
      {canAdd && leftoverScopes.size > 0 ? (
        <Link
          href={BANK_AIS_ADD_MORE_HELP_HREF}
          className="profile-settings-link captain-touch captain-focus-ring inline-flex min-h-11 items-center captain-type-meta font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          onClick={onHelpClick}
        >
          {copy.addMoreHelpLink}
        </Link>
      ) : null}
      <AlertDialog
        open={consentScopes != null}
        onOpenChange={(open) => {
          if (!open) setConsentScopes(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.consentRefreshTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {copy.consentRefreshBody(
                (consentScopes ?? []).map((scope) => copy.scopeTitle(scope)),
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AccountsHubActionButton
              type="button"
              actionVariant="primary"
              onClick={() => {
                const scopes = consentScopes;
                if (!scopes || !beginAction()) return;
                setConsentScopes(null);
                void Promise.resolve(
                  onAddScopes(scopes, { consentRefresh: true }),
                ).finally(endAction);
              }}
            >
              {copy.consentRefreshAction}
            </AccountsHubActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.removeConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {copy.removeConfirmBody(
                removeTicks.map((scope) => copy.scopeTitle(scope)),
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AccountsHubActionButton
              type="button"
              actionVariant="destructive"
              onClick={() => {
                if (!beginAction()) return;
                const scopes = removeTicks;
                setConfirmRemove(false);
                void Promise.resolve(onRemoveScopes?.(scopes))
                  .then((ok) => {
                    if (ok !== false) setRemoveTicks([]);
                  })
                  .finally(endAction);
              }}
            >
              {copy.removeConfirmAction}
            </AccountsHubActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  if (!collapsible) {
    return (
      <fieldset className="space-y-1.5">
        <legend className="captain-type-label text-muted-foreground">
          {copy.scopeLegend}
        </legend>
        {rows}
      </fieldset>
    );
  }

  return (
    <details className="group">
      <summary
        className={cn(
          "captain-focus-ring captain-touch relative flex cursor-pointer list-none items-center gap-1.5 rounded-md",
          "captain-type-meta text-muted-foreground hover:text-foreground",
          "[&::-webkit-details-marker]:hidden",
        )}
      >
        <span className="absolute -inset-y-2 -inset-x-1 min-h-11" aria-hidden />
        <span className="relative min-w-0 flex-1">{copy.scopeLegend}</span>
        <ChevronDown
          className="relative size-3.5 shrink-0 transition-transform duration-200 ease-out group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      <fieldset className="space-y-1.5 pt-2">
        <legend className="sr-only">{copy.scopeLegend}</legend>
        {rows}
      </fieldset>
    </details>
  );
}

/** Kontenarten on a bank that already has a login. One add and one remove. */
export function BankAisLiveLoginScopeList({
  connectionId,
  group,
  copy,
  returnTo,
  busy,
  actionsHost = null,
  onStatus,
  onRescue,
  onClose,
}: {
  connectionId: string;
  group: readonly BankAisConnectionRow[];
  copy: BankAisCopy;
  returnTo: BankAisReturnTo;
  busy: boolean;
  actionsHost?: HTMLElement | null;
  onStatus: (status: BankAisPlatformStatus) => void;
  onRescue: (panel: PlanUpgradeRescuePanel) => void;
  onClose: () => void;
}) {
  const { toastCaptainError } = useCaptainErrorToast();
  const linkedScopes = useMemo(
    () => new Set(bankAisLinkedScopes(group)),
    [group],
  );
  const leftoverScopes = useMemo(
    () => new Set(bankAisAddMoreScopes(group)),
    [group],
  );
  const notIncludedScopes = useMemo(
    () => new Set(bankAisScopesNotOnLogin(group)),
    [group],
  );
  const disconnectPending = group.some((row) =>
    Boolean(row.disconnectScheduledAt),
  );

  async function reload() {
    const next = await captainFetchJson<BankAisPlatformStatus>(
      "/api/bank-ais/status",
    );
    onStatus(next);
  }

  return (
    <BankAisConnectScopeList
      copy={copy}
      linkedScopes={linkedScopes}
      leftoverScopes={leftoverScopes}
      notIncludedScopes={notIncludedScopes}
      notIncludedLabel={(scope) =>
        copy.toastAddScopeUnavailable(copy.scopeTitle(scope))
      }
      canAdd={!disconnectPending}
      canRemove={!disconnectPending}
      disconnectPending={disconnectPending}
      busy={busy}
      actionsHost={actionsHost}
      onAddScopes={(scopes, options) => {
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
              await reload();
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
                dispatchBankAisMap({ connectionId, returnTo });
              }
              if (split.absent.length > 0) {
                toast.message(
                  copy.toastAddScopeUnavailable(
                    bankAisScopeTitles(split.absent, copy.scopeTitle),
                  ),
                );
              }
              if (data.completed && split.absent.length === 0) onClose();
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
            if (err instanceof CaptainFetchError) {
              const panel = planUpgradeRescueFromApiError({
                error: err.message,
                code: err.code,
                quota: err.quota,
                feature: err.feature,
              });
              if (panel) {
                onRescue(panel);
                return;
              }
            }
            toastCaptainError(copy.toastAddScopeFailed(types), err);
          });
      }}
      onRemoveScopes={(scopes) => {
        const types = bankAisScopeTitles(scopes, copy.scopeTitle);
        return postBankAisRemoveScopes({ connectionId, scopes })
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
            await reload();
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
    />
  );
}
