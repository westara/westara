"use client";

import { Landmark, Link2, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ReportsExportMenu } from "@/components/captain/reports/reports-export-menu";
import { Button } from "@/components/ui/button";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useHasFeature } from "@/hooks/use-entitlements";
import { dispatchAccountsOpenCreate } from "@/lib/captain/accounts/accounts-page-shared";
import {
  getBankAisActualsSyncBusy,
  getBankAisActualsSyncBusyServer,
  noteBankAisHolenProgress,
  seedBankAisHolenLines,
  startBankAisActualsSync,
  subscribeBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import {
  bankAisChromeConfigured,
  bankAisChromeEntitled,
  bankAisChromeLiveConnect,
  bankAisChromeShowBankPath,
} from "@/lib/captain/bank-ais/bank-ais-chrome-shared";
import {
  getBankAisConnectProgressBusy,
  getBankAisConnectProgressBusyServer,
  subscribeBankAisConnectProgress,
} from "@/lib/captain/bank-ais/bank-ais-connect-progress-store-shared";
import {
  runBankAisHolenSync,
  showBankAisHolenResultToast,
} from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import {
  type BankAisPlatformStatus,
  bankAisHolenConnectionIds,
  bankAisLiveGroupRelinkTargetId,
  bankAisToolbarFetchIds,
  resolveBankAisToolbarState,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { readBankAisStatusShared } from "@/lib/captain/bank-ais/bank-ais-status-read-shared";
import {
  bankAisSyncCtaTone,
  dispatchBankAisConnect,
  dispatchBankAisMap,
  dispatchBankAisProgress,
  dispatchBankAisRulesSuggest,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { CAPTAIN_TOOLBAR_CONTROL_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { CaptainImportIcon } from "@/lib/captain/core/transfer-icons-shared";
import { CAPTAIN_HEADER_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

type AccountsPageToolbarProps = {
  className?: string;
  exportingPdf?: boolean;
  /** False when there are no accounts to export. */
  exportEnabled?: boolean;
  onExportPdf?: () => void;
  onExportCsv?: () => void;
  /** Illiquid page: no Holen / Import / Connect bank. */
  illiquidMode?: boolean;
  /** SSR AIS snapshot — gold Bank verbinden must not wait on a client fetch. */
  initialAis?: BankAisPlatformStatus | null;
};

export function AccountsPageToolbar({
  className,
  exportingPdf = false,
  exportEnabled = true,
  onExportPdf,
  onExportCsv,
  illiquidMode = false,
  initialAis = null,
}: AccountsPageToolbarProps) {
  const copy = useAccountsCopy();
  const bankCopy = useBankAisCopy();
  const planEntitled = useHasFeature("bank_open_banking");
  const router = useRouter();
  const { toastCaptainError } = useCaptainErrorToast();
  const [ais, setAis] = useState<BankAisPlatformStatus | null>(initialAis);
  const busy = useSyncExternalStore(
    subscribeBankAisActualsSync,
    getBankAisActualsSyncBusy,
    getBankAisActualsSyncBusyServer,
  );
  const connectBusy = useSyncExternalStore(
    subscribeBankAisConnectProgress,
    getBankAisConnectProgressBusy,
    getBankAisConnectProgressBusyServer,
  );
  const wasBusyRef = useRef(busy);

  const applyAis = useCallback((data: BankAisPlatformStatus | null) => {
    setAis(
      data
        ? {
            ...data,
            connections: data.connections ?? [],
          }
        : null,
    );
  }, []);

  const refreshAis = useCallback(async () => {
    try {
      const data = await readBankAisStatusShared("/api/bank-ais/status");
      applyAis(data);
    } catch {
      applyAis(null);
    }
  }, [applyAis]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await readBankAisStatusShared("/api/bank-ais/status");
        if (!cancelled) applyAis(data);
      } catch {
        if (!cancelled) applyAis(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyAis]);

  useEffect(() => {
    if (wasBusyRef.current && !busy) {
      void refreshAis();
    }
    wasBusyRef.current = busy;
  }, [busy, refreshAis]);

  const toolbar = resolveBankAisToolbarState(ais?.connections ?? []);
  const relinkTargetId = bankAisLiveGroupRelinkTargetId(ais?.connections ?? []);
  const fetchIds = bankAisHolenConnectionIds(
    bankAisToolbarFetchIds(toolbar),
    ais?.connections ?? [],
    ais?.syncProviders,
  );
  const configured = bankAisChromeConfigured(
    ais?.configured,
    Boolean(initialAis?.configured),
  );
  const entitled = bankAisChromeEntitled(
    ais?.entitled,
    Boolean(initialAis?.entitled),
    planEntitled,
  );
  const showGoldConnect =
    !illiquidMode &&
    bankAisChromeLiveConnect({
      liveConfigured: ais?.configured,
      ssrConfigured: Boolean(initialAis?.configured),
      liveEntitled: ais?.entitled,
      ssrEntitled: Boolean(initialAis?.entitled),
      planEntitled,
    });
  const showBankPath =
    !illiquidMode && bankAisChromeShowBankPath(configured, entitled);
  const canSync = fetchIds.length > 0;
  /** Gold Holen is the only in-progress mark. The ⋯ menu stays a menu. */
  const goldSyncVisible =
    showGoldConnect && toolbar.phase === "sync" && canSync;
  const ctaTone = bankAisSyncCtaTone({
    cashIds: toolbar.syncConnectionIds,
    depotIds: toolbar.logbookSyncConnectionIds,
  });
  const syncLabel =
    ctaTone === "depot"
      ? bankCopy.syncDepotNow
      : ctaTone === "bank"
        ? bankCopy.syncBankNow
        : bankCopy.syncNow;
  const syncWaitLabel =
    ctaTone === "depot"
      ? bankCopy.syncDepotWait
      : ctaTone === "bank"
        ? bankCopy.syncBankWait
        : bankCopy.syncWait;
  const mapLabel =
    toolbar.remapOpenCount > 1
      ? bankCopy.mapChooseAccountsOpen(toolbar.remapOpenCount)
      : bankCopy.mapChooseAccounts;
  const goldToolbarClass = cn(
    CAPTAIN_TOOLBAR_CONTROL_CLASS,
    "captain-touch hidden h-10 min-h-10 gap-1.5 px-3 sm:inline-flex",
    "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
  );

  function onSyncAll() {
    if (!canSync) return;
    startBankAisActualsSync(async () => {
      seedBankAisHolenLines(
        fetchIds.map((id) => {
          const row = ais?.connections.find((item) => item.id === id);
          return {
            id,
            label:
              row?.remoteDisplayName?.trim() ||
              row?.institutionName?.trim() ||
              bankCopy.syncNow,
          };
        }),
      );
      try {
        const result = await runBankAisHolenSync({
          connectionIds: fetchIds,
          collectActualsIds: true,
          onProgress: noteBankAisHolenProgress,
        });
        if (result.failedCount === fetchIds.length && result.lastError) {
          toastCaptainError(bankCopy.toastSyncFailed, result.lastError);
        } else {
          showBankAisHolenResultToast(result, bankCopy, toastCaptainError);
        }
        dispatchBankAisRulesSuggest(result.createdIds);
        await refreshAis();
        router.refresh();
      } catch (err) {
        toastCaptainError(bankCopy.toastSyncFailed, err);
      }
    });
  }

  // ⋯ always mounts in page header — on phones it owns Import + bank actions too.
  if (!onExportPdf || !onExportCsv) {
    return null;
  }

  return (
    <div
      className={cn(
        "accounts-page-toolbar flex shrink-0 items-center justify-end gap-2",
        className,
      )}
    >
      {!illiquidMode ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(CAPTAIN_HEADER_ACTION_CLASS, "hidden sm:inline-flex")}
          onClick={() => router.push("/import")}
          data-testid="accounts-import"
          aria-label={copy.toolbar.import}
          title={copy.toolbar.import}
        >
          <CaptainImportIcon className="size-4 shrink-0" aria-hidden />
          <span>{copy.toolbar.import}</span>
        </Button>
      ) : null}
      {showGoldConnect &&
      toolbar.phase === "map" &&
      toolbar.remapConnectionId ? (
        <Button
          type="button"
          variant="gold"
          size="sm"
          className={goldToolbarClass}
          onClick={() =>
            dispatchBankAisMap({
              connectionId: toolbar.remapConnectionId as string,
              returnTo: "accounts",
            })
          }
          aria-label={mapLabel}
          data-testid="accounts-bank-ais-primary"
        >
          <span>{mapLabel}</span>
        </Button>
      ) : null}
      {goldSyncVisible ? (
        <Button
          type="button"
          variant="gold"
          size="sm"
          className={goldToolbarClass}
          aria-busy={busy || undefined}
          aria-label={busy ? bankCopy.progressReopen : syncLabel}
          title={busy ? syncWaitLabel : undefined}
          onClick={() => {
            if (busy) dispatchBankAisProgress();
            else void onSyncAll();
          }}
          data-testid="accounts-bank-ais-primary"
        >
          {busy ? (
            <Loader2
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden
            />
          ) : null}
          <span>{syncLabel}</span>
        </Button>
      ) : null}
      {showGoldConnect && toolbar.phase === "connect" ? (
        connectBusy ? (
          <Button
            type="button"
            variant="gold"
            size="sm"
            className={goldToolbarClass}
            aria-busy
            aria-label={bankCopy.progressReopen}
            onClick={() => dispatchBankAisProgress()}
            data-testid="accounts-bank-ais-primary"
          >
            <Loader2
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden
            />
            <span>{bankCopy.returnConnecting}</span>
          </Button>
        ) : (
          <Button
            type="button"
            variant="gold"
            size="sm"
            className={goldToolbarClass}
            onClick={() => dispatchBankAisConnect({ returnTo: "accounts" })}
            aria-label={bankCopy.connectCta}
            data-testid="accounts-bank-ais-primary"
          >
            <Landmark className="size-3.5" aria-hidden />
            <span>{bankCopy.connectCta}</span>
          </Button>
        )
      ) : null}
      <ReportsExportMenu
        testIdPrefix="accounts"
        triggerClassName="captain-touch size-11 rounded-full sm:size-9"
        exportingPdf={exportingPdf}
        busy={goldSyncVisible ? false : busy}
        exportEnabled={exportEnabled}
        onExportPdf={onExportPdf}
        onExportCsv={onExportCsv}
        onAdd={dispatchAccountsOpenCreate}
        actionItems={
          illiquidMode
            ? undefined
            : [
                {
                  label: copy.toolbar.import,
                  icon: CaptainImportIcon,
                  onClick: () => router.push("/import"),
                  testId: "accounts-mobile-import",
                  mobileOnly: true,
                },
              ]
        }
        extraItems={
          showBankPath
            ? [
                ...(showGoldConnect && canSync
                  ? [
                      {
                        label: busy ? bankCopy.progressReopen : syncLabel,
                        icon: busy ? Loader2 : RefreshCw,
                        onClick: () => {
                          if (busy) dispatchBankAisProgress();
                          else void onSyncAll();
                        },
                        testId: "accounts-bank-ais-sync",
                        mobileOnly: toolbar.phase === "sync",
                      },
                    ]
                  : []),
                ...(showGoldConnect &&
                (toolbar.remapConnectionId ||
                  toolbar.canRemapSkipped ||
                  relinkTargetId)
                  ? [
                      {
                        label:
                          toolbar.phase === "map"
                            ? mapLabel
                            : bankCopy.mapChooseAccounts,
                        icon: Link2,
                        onClick: () => {
                          const connectionId =
                            toolbar.remapConnectionId ??
                            relinkTargetId ??
                            (ais?.connections ?? []).find(
                              (row) =>
                                row.status === "linked" && !row.accountId,
                            )?.id;
                          if (!connectionId) return;
                          dispatchBankAisMap({
                            connectionId,
                            returnTo: "accounts" as const,
                          });
                        },
                        testId: "accounts-bank-ais-map",
                        mobileOnly: toolbar.phase === "map",
                      },
                    ]
                  : []),
                {
                  label: connectBusy
                    ? bankCopy.returnConnecting
                    : bankCopy.connectCta,
                  icon: connectBusy ? Loader2 : Landmark,
                  onClick: () => {
                    if (connectBusy) dispatchBankAisProgress();
                    else dispatchBankAisConnect({ returnTo: "accounts" });
                  },
                  testId: "accounts-bank-ais-connect",
                  mobileOnly: showGoldConnect && toolbar.phase === "connect",
                },
              ]
            : undefined
        }
        copy={{
          menuAria: copy.export.menuAria,
          addLabel: illiquidMode
            ? copy.illiquid.addCta
            : copy.toolbar.addAccount,
          extraSection: bankCopy.overflowSection,
          exportSection: copy.export.exportSection,
          csv: copy.export.csv,
          pdfReport: copy.export.pdfReport,
          pdfPreparing: copy.export.pdfPreparing,
          busyTooltip: exportingPdf
            ? copy.export.pdfPreparing
            : busy
              ? bankCopy.syncWait
              : undefined,
        }}
      />
    </div>
  );
}
