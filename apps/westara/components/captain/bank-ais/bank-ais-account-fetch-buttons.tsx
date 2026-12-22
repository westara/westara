"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";

import { AccountsHubActionButton } from "@/components/captain/accounts-hub-action-button";
import type { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  noteBankAisHolenProgress,
  runBankAisActualsSync,
  seedBankAisHolenLines,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import {
  bankAisDepotTapeIsIncompleteHistory,
  parseBankAisDepotTapeKind,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import {
  showBankAisHolenResultToast,
  showBankAisSignInToast,
} from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import { aisCashEarlierLookbackDays } from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import {
  type BankAisConnectionRow,
  bankAisActualsCreatedIds,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { dispatchBankAisRulesSuggest } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

type BankAisCopy = ReturnType<typeof useBankAisCopy>;

export function BankAisAccountFetchButtons({
  connection,
  copy,
  depotSync,
  busy,
  onRefreshed,
}: {
  connection: BankAisConnectionRow;
  copy: BankAisCopy;
  depotSync: boolean;
  busy: boolean;
  onRefreshed: () => Promise<void> | void;
}) {
  const { toastCaptainError } = useCaptainErrorToast();
  const [earlierBusy, setEarlierBusy] = useState(false);
  const earlierDays = depotSync
    ? null
    : aisCashEarlierLookbackDays(connection.remoteKind);
  const locked = busy || earlierBusy;

  async function onSync() {
    if (locked) return;
    await runBankAisActualsSync(async () => {
      seedBankAisHolenLines([
        {
          id: connection.id,
          label:
            connection.remoteDisplayName?.trim() ||
            connection.institutionName?.trim() ||
            copy.syncNow,
        },
      ]);
      noteBankAisHolenProgress({
        connectionId: connection.id,
        phase: "start",
      });
      try {
        const data = await captainFetchJson<{
          created?: number;
          skipped?: number;
          createdIds?: string[];
          integrityStatus?: string;
          alreadyOnAccountName?: string | null;
          accountName?: string | null;
          categorizeSource?: "grok" | "local";
          destination?: string | null;
          depotTape?: string | null;
          snapshotFilled?: number;
          starterRulesCreated?: number;
          bankSignIn?: boolean;
        }>(withHouseholdPersonQuery("/api/bank-ais/sync"), {
          method: "POST",
          body: JSON.stringify({ connectionId: connection.id }),
        });
        const created = data.created ?? 0;
        const toLogbook = data.destination === "logbook";
        showBankAisHolenResultToast(
          {
            created,
            createdActuals: toLogbook ? 0 : created,
            createdLogbook: toLogbook ? created : 0,
            skipped: data.skipped ?? 0,
            createdIds: data.createdIds ?? [],
            categorizeSource: data.categorizeSource,
            integrityStatus: data.integrityStatus,
            okCount: 1,
            failedCount: 0,
            lastError: null,
            alreadyOnAccountName: data.alreadyOnAccountName ?? null,
            firstAccountName: data.accountName ?? null,
            createdHostAccountName:
              created > 0 ? (data.accountName?.trim() ?? null) : null,
            depotTape: parseBankAisDepotTapeKind(data.depotTape),
            depotTapeHosts:
              bankAisDepotTapeIsIncompleteHistory(
                parseBankAisDepotTapeKind(data.depotTape),
              ) && data.accountName?.trim()
                ? [data.accountName.trim()]
                : [],
            snapshotFilled: toLogbook ? (data.snapshotFilled ?? 0) : 0,
            starterRulesCreated: data.starterRulesCreated ?? 0,
            bankSignIn: data.bankSignIn === true,
            signInConnectionIds: data.bankSignIn ? [connection.id] : [],
          },
          copy,
          toastCaptainError,
        );
        dispatchBankAisRulesSuggest(bankAisActualsCreatedIds(data));
        noteBankAisHolenProgress({
          connectionId: connection.id,
          phase: "ok",
        });
        await onRefreshed();
      } catch (err) {
        noteBankAisHolenProgress({
          connectionId: connection.id,
          phase: "failed",
        });
        toastCaptainError(copy.toastSyncFailed, err);
      }
    });
  }

  async function onEarlier() {
    if (locked || earlierDays == null) return;
    setEarlierBusy(true);
    try {
      await runBankAisActualsSync(async () => {
        seedBankAisHolenLines([
          {
            id: connection.id,
            label:
              connection.remoteKind === "card"
                ? copy.earlierBookingsCard
                : copy.earlierBookingsYear,
          },
        ]);
        noteBankAisHolenProgress({
          connectionId: connection.id,
          phase: "start",
        });
        const data = await captainFetchJson<{
          created?: number;
          createdIds?: string[];
          bankSignIn?: boolean;
          earlierFound?: boolean;
        }>(withHouseholdPersonQuery("/api/bank-ais/sync"), {
          method: "POST",
          body: JSON.stringify({
            connectionId: connection.id,
            earlier: true,
          }),
        });
        const created = data.created ?? 0;
        if (data.bankSignIn && created === 0) {
          showBankAisSignInToast(copy, [connection.id]);
        } else if (data.earlierFound && created > 0) {
          toast.message(copy.toastEarlierLoaded);
          dispatchBankAisRulesSuggest(bankAisActualsCreatedIds(data));
        } else if (data.earlierFound) {
          toast.message(copy.toastEarlierAlready);
        } else {
          toast.message(copy.toastEarlierNone);
        }
        noteBankAisHolenProgress({
          connectionId: connection.id,
          phase: "ok",
        });
        await onRefreshed();
      });
    } catch (err) {
      noteBankAisHolenProgress({
        connectionId: connection.id,
        phase: "failed",
      });
      toastCaptainError(copy.toastSyncFailed, err);
    } finally {
      setEarlierBusy(false);
    }
  }

  return (
    <>
      <AccountsHubActionButton
        type="button"
        actionVariant="tertiary"
        leading={
          busy && !earlierBusy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-4" aria-hidden />
          )
        }
        disabled={locked}
        onClick={() => void onSync()}
      >
        {depotSync ? copy.syncDepotNow : copy.syncNow}
      </AccountsHubActionButton>
      {earlierDays != null ? (
        <>
          <AccountsHubActionButton
            type="button"
            actionVariant="tertiary"
            leading={
              earlierBusy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-4" aria-hidden />
              )
            }
            disabled={locked}
            onClick={() => void onEarlier()}
          >
            {connection.remoteKind === "card"
              ? copy.earlierBookingsCard
              : copy.earlierBookingsYear}
          </AccountsHubActionButton>
          <p className="accounts-hub-action-note captain-type-meta text-pretty text-muted-foreground">
            {copy.earlierBookingsHint}
          </p>
        </>
      ) : null}
    </>
  );
}
