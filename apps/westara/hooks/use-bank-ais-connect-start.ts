"use client";

import type { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import type { PlanUpgradeRescuePanel } from "@/lib/billing/plan-upgrade-rescue-shared";
import { planUpgradeRescueFromApiError } from "@/lib/billing/plan-upgrade-rescue-shared";
import {
  BANKSAPI_DIRECT_INSTITUTION_ID,
  type BankAisConnectScope,
  type BankAisInstitution,
  type BankAisPlatformStatus,
  bankAisLiveVendorGroupForInstitution,
  bankAisPlanInstitutionConnect,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  type BankAisReturnTo,
  dispatchBankAisMap,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { isEtoroConnectPickerId } from "@/lib/captain/etoro-connect/etoro-connect-shared";
import { isIbkrConnectPickerId } from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { isWealthapiConnectPickerId } from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { withBusyKey } from "@/lib/react/with-busy-shared";

type BankAisCopy = ReturnType<typeof useBankAisCopy>;

/** Starts a bank login, or adds a missing account type on an existing login. */
export function useBankAisConnectStart(args: {
  accountId: string | null;
  returnTo: BankAisReturnTo;
  homeCountry: string;
  status: BankAisPlatformStatus | null;
  copy: BankAisCopy;
  wantCash: boolean;
  wantDepot: boolean;
  wantCard: boolean;
  wantBausparen: boolean;
  wantLoan: boolean;
  wantMembership: boolean;
  setStatus: (status: BankAisPlatformStatus) => void;
  setRescue: (panel: PlanUpgradeRescuePanel | null) => void;
  setBusyId: (key: string | null) => void;
  startEtoro: () => Promise<void>;
  startIbkr: () => Promise<void>;
  startWealthapi: (institutionId: string) => Promise<void>;
  onOpenChange?: (open: boolean) => void;
  toastCaptainError: (title: string, err: unknown) => void;
}): {
  startLink: (
    inst: BankAisInstitution,
    options?: { forceFreshImport?: boolean },
  ) => Promise<void>;
  startBanksapiDirect: () => Promise<void>;
} {
  const {
    accountId,
    returnTo,
    homeCountry,
    status,
    copy,
    wantCash,
    wantDepot,
    wantCard,
    wantBausparen,
    wantLoan,
    wantMembership,
    setStatus,
    setRescue,
    setBusyId,
    startEtoro,
    startIbkr,
    startWealthapi,
    onOpenChange,
    toastCaptainError,
  } = args;

  async function settleSilentAddScope(input: {
    connectionId: string;
    scope: BankAisConnectScope;
  }) {
    const next = await captainFetchJson<BankAisPlatformStatus>(
      "/api/bank-ais/status",
    );
    setStatus({
      configured: next.configured,
      entitled: next.entitled,
      connections: next.connections ?? [],
      sandboxAvailable: next.sandboxAvailable,
      connectsEnabled: next.connectsEnabled,
      connectProviders: next.connectProviders,
    });
    toast.message(copy.toastAddScopeConnected(copy.scopeTitle(input.scope)));
    dispatchBankAisMap({
      connectionId: input.connectionId,
      returnTo,
    });
    onOpenChange?.(false);
  }

  async function startLink(
    inst: BankAisInstitution,
    options?: { forceFreshImport?: boolean },
  ) {
    if (isEtoroConnectPickerId(inst.id)) {
      await startEtoro();
      return;
    }
    if (isIbkrConnectPickerId(inst.id)) {
      await startIbkr();
      return;
    }
    if (isWealthapiConnectPickerId(inst.id)) {
      await startWealthapi(inst.id);
      return;
    }
    const liveGroup = bankAisLiveVendorGroupForInstitution(
      status?.connections ?? [],
      { institutionId: inst.id, provider: inst.provider },
    );
    const chosen: BankAisConnectScope[] = [];
    if (wantCash) chosen.push("cash");
    if (wantDepot) chosen.push("depot");
    if (wantCard) chosen.push("card");
    if (wantBausparen) chosen.push("bausparen");
    if (wantLoan) chosen.push("loan");
    if (wantMembership) chosen.push("membership");
    const plan = options?.forceFreshImport
      ? {
          ...bankAisPlanInstitutionConnect({ selected: chosen, liveGroup: [] }),
          mode: "import" as const,
        }
      : bankAisPlanInstitutionConnect({ selected: chosen, liveGroup });
    if (plan.mode === "already-on") {
      toast.message(copy.alreadyLinkedAtBank);
      return;
    }
    const firstScope = plan.first;
    if (!firstScope) return;
    setRescue(null);
    await withBusyKey(setBusyId, inst.id, async () => {
      try {
        if (plan.mode === "add-more" && plan.targetConnectionId) {
          const data = await captainFetchJson<{
            link?: string | null;
            completed?: boolean;
            connectionId?: string;
            unavailable?: boolean;
            needsSignIn?: boolean;
          }>(`/api/bank-ais/connections/${plan.targetConnectionId}/reauth`, {
            method: "POST",
            body: JSON.stringify({
              returnTo,
              scope: firstScope,
              scopes: [firstScope, ...plan.queue],
            }),
          });
          if (data.link) {
            window.location.assign(data.link);
            return;
          }
          if (data.unavailable && firstScope) {
            toast.message(
              copy.toastAddScopeUnavailable(copy.scopeTitle(firstScope)),
            );
            return;
          }
          if (data.needsSignIn && firstScope) {
            toast.message(
              copy.toastAddScopeNeedsSignIn(copy.scopeTitle(firstScope)),
            );
            return;
          }
          if (data.completed) {
            await settleSilentAddScope({
              connectionId:
                data.connectionId?.trim() || plan.targetConnectionId,
              scope: firstScope,
            });
            return;
          }
          toast.error(copy.toastNoLink);
          return;
        }
        const data = await captainFetchJson<{
          link?: string | null;
          connectionId?: string;
          completed?: boolean;
        }>("/api/bank-ais/requisitions", {
          method: "POST",
          body: JSON.stringify({
            institutionId: inst.id,
            institutionName: inst.name,
            institutionLogoUrl: inst.logo,
            country: inst.countries[0] ?? homeCountry,
            returnTo,
            scope: firstScope,
            scopes: chosen,
            ...(inst.provider ? { provider: inst.provider } : {}),
            ...(accountId ? { accountId } : {}),
            ...(options?.forceFreshImport ? { forceFreshImport: true } : {}),
          }),
        });
        if (data.link) {
          window.location.assign(data.link);
          return;
        }
        if (data.completed) {
          const settledId = data.connectionId?.trim();
          if (!settledId) {
            toast.message(
              copy.toastAddScopeConnected(copy.scopeTitle(firstScope)),
            );
            return;
          }
          await settleSilentAddScope({
            connectionId: settledId,
            scope: firstScope,
          });
          return;
        }
        toast.error(copy.toastNoLink);
      } catch (err) {
        if (err instanceof CaptainFetchError) {
          if (
            err.code === "SCOPE_ALREADY_LINKED" ||
            err.code === "BANK_ALREADY_LINKED"
          ) {
            toast.message(copy.alreadyLinkedAtBank);
            return;
          }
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
        toastCaptainError(copy.toastConnectFailed, err);
      }
    });
  }

  async function startBanksapiDirect() {
    await withBusyKey(setBusyId, BANKSAPI_DIRECT_INSTITUTION_ID, async () => {
      try {
        const data = await captainFetchJson<{
          link?: string | null;
        }>("/api/bank-ais/requisitions", {
          method: "POST",
          body: JSON.stringify({
            institutionId: BANKSAPI_DIRECT_INSTITUTION_ID,
            provider: "banksapi",
            returnTo,
          }),
        });
        if (data.link) {
          window.location.assign(data.link);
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
        toastCaptainError(copy.toastConnectFailed, err);
      }
    });
  }

  return { startLink, startBanksapiDirect };
}
