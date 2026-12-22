"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  CaptainPageChromeWhisper,
  CaptainPageChromeWhisperSeg,
} from "@/components/captain/captain-page-chrome-whisper";
import { CaptainPageSyncChip } from "@/components/captain/captain-page-sync-chip";
import { CaptainStatusDot } from "@/components/captain/status-pill";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useEtoroConnectCopy } from "@/hooks/use-etoro-connect-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIbkrConnectCopy } from "@/hooks/use-ibkr-connect-copy";
import { useWealthapiConnectCopy } from "@/hooks/use-wealthapi-connect-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  getBankAisActualsSyncBusy,
  getBankAisActualsSyncBusyServer,
  noteBankAisHolenProgress,
  seedBankAisHolenLines,
  startBankAisActualsSync,
  subscribeBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import {
  runBankAisHolenSync,
  showBankAisHolenResultToast,
} from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import {
  type BankAisPlatformStatus,
  resolveBankAisToolbarState,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { readBankAisStatusShared } from "@/lib/captain/bank-ais/bank-ais-status-read-shared";
import {
  accountsHeaderChipSkipsRefresh,
  bankAisSyncCtaTone,
  buildBankAisAccountsWhisper,
  buildBankAisActualsWhisper,
  buildBankAisLogbookWhisper,
  dispatchBankAisProgress,
  dispatchBankAisRulesSuggest,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import {
  pageChromeWhisperSegWrapsInside,
  splitPageChromeWhisperSegments,
} from "@/lib/captain/core/page-chrome-whisper-shared";
import {
  etoroConnectCashSkipToast,
  etoroConnectSyncToastInput,
  mapEtoroConnectClientError,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-shared";
import { runEtoroConnectHolenSync } from "@/lib/captain/etoro-connect/etoro-connect-holen-shared";
import {
  compactLiveBookChipLabel,
  type EtoroConnectConnectionPublic,
  joinLiveBookHolenLabels,
  liveBookHolenLabels,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";
import { ibkrConnectSyncToast } from "@/lib/captain/ibkr-connect/ibkr-connect-copy-shared";
import { runIbkrConnectHolenSync } from "@/lib/captain/ibkr-connect/ibkr-connect-holen-shared";
import type { IbkrConnectConnectionPublic } from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { runWealthapiConnectHolenSync } from "@/lib/captain/wealthapi-connect/wealthapi-connect-holen-shared";
import type { WealthapiConnectConnectionPublic } from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { wealthapiHolenLabels } from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

type BankAisFeedSurface = "actuals" | "logbook" | "accounts";

type BankAisFeedWhisperProps = {
  /** Reload the host page after a successful fetch. */
  onSynced?: () => void | Promise<void>;
  /** Actuals = Giro/card. Logbook = mapped SECURITY / depot only. Accounts = both. */
  surface?: BankAisFeedSurface;
  /**
   * `chrome` is the long H1 line. `chip` is the header sync chip
   * (short label, full line in the detail).
   */
  density?: "default" | "chrome" | "chip";
  /** Sit on a shared chrome line (Holdings Prices · FX · Holen). */
  inline?: boolean;
  /** Extra detail above the bank line (prices, FX) inside the chip panel. */
  tooltipLead?: ReactNode;
  /** Shown when this surface has no live book yet (prices-only chip). */
  emptyFallback?: ReactNode;
};

function latestIso(values: Array<string | null | undefined>): string | null {
  let best: string | null = null;
  let bestMs = 0;
  for (const raw of values) {
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (!Number.isFinite(ms) || ms < bestMs) continue;
    best = raw;
    bestMs = ms;
  }
  return best;
}

/** One-line live book Holen — bank and/or eToro names, never protocol. */
export function BankAisActualsWhisper({
  onSynced,
  surface = "actuals",
  density = "default",
  inline = false,
  tooltipLead,
  emptyFallback = null,
}: BankAisFeedWhisperProps) {
  const copy = useBankAisCopy();
  const etoroCopy = useEtoroConnectCopy();
  const ibkrCopy = useIbkrConnectCopy();
  const wealthapiCopy = useWealthapiConnectCopy();
  const router = useRouter();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const includeEtoro = surface === "logbook" || surface === "accounts";
  const [status, setStatus] = useState<BankAisPlatformStatus | null>(null);
  const [etoroLive, setEtoroLive] = useState<EtoroConnectConnectionPublic[]>(
    [],
  );
  const [etoroSyncEnabled, setEtoroSyncEnabled] = useState(true);
  const [wealthapiLive, setWealthapiLive] = useState<
    WealthapiConnectConnectionPublic[]
  >([]);
  const [wealthapiSyncEnabled, setWealthapiSyncEnabled] = useState(true);
  const [ibkrLive, setIbkrLive] = useState<IbkrConnectConnectionPublic[]>([]);
  const [ibkrSyncEnabled, setIbkrSyncEnabled] = useState(true);
  const busy = useSyncExternalStore(
    subscribeBankAisActualsSync,
    getBankAisActualsSyncBusy,
    getBankAisActualsSyncBusyServer,
  );
  const wasBusyRef = useRef(busy);

  const refreshAis = useCallback(async () => {
    try {
      const data = await readBankAisStatusShared(
        withHouseholdPersonQuery("/api/bank-ais/status"),
      );
      setStatus({
        ...data,
        connections: data.connections ?? [],
      });
    } catch {
      setStatus(null);
    }
  }, []);

  const refreshEtoro = useCallback(async () => {
    if (!includeEtoro) {
      setEtoroLive([]);
      return;
    }
    try {
      const data = await captainFetchJson<{
        connections?: EtoroConnectConnectionPublic[];
        syncEnabled?: boolean;
      }>(withHouseholdPersonQuery("/api/etoro-connect/status"));
      setEtoroSyncEnabled(data.syncEnabled !== false);
      setEtoroLive(
        (data.connections ?? []).filter(
          (c) => c.status === "active" || c.status === "error",
        ),
      );
    } catch {
      setEtoroLive([]);
    }
  }, [includeEtoro]);

  const refreshWealthapi = useCallback(async () => {
    if (!includeEtoro) {
      setWealthapiLive([]);
      return;
    }
    try {
      const data = await captainFetchJson<{
        connections?: WealthapiConnectConnectionPublic[];
        syncEnabled?: boolean;
      }>(withHouseholdPersonQuery("/api/wealthapi-connect/status"));
      setWealthapiSyncEnabled(data.syncEnabled !== false);
      setWealthapiLive(
        (data.connections ?? []).filter(
          (c) => c.status === "active" || c.status === "error",
        ),
      );
    } catch {
      setWealthapiLive([]);
    }
  }, [includeEtoro]);

  const refreshIbkr = useCallback(async () => {
    if (!includeEtoro) {
      setIbkrLive([]);
      return;
    }
    try {
      const data = await captainFetchJson<{
        connections?: IbkrConnectConnectionPublic[];
        syncEnabled?: boolean;
      }>(withHouseholdPersonQuery("/api/ibkr-connect/status"));
      setIbkrSyncEnabled(data.syncEnabled !== false);
      setIbkrLive(
        (data.connections ?? []).filter(
          (c) => c.status === "active" || c.status === "error",
        ),
      );
    } catch {
      setIbkrLive([]);
    }
  }, [includeEtoro]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      void refreshAis();
      void refreshEtoro();
      void refreshWealthapi();
      void refreshIbkr();
    });
    return () => {
      cancelled = true;
    };
  }, [refreshAis, refreshEtoro, refreshWealthapi, refreshIbkr]);

  useEffect(() => {
    if (wasBusyRef.current && !busy) {
      void refreshAis();
      void refreshEtoro();
      void refreshWealthapi();
      void refreshIbkr();
      void onSynced?.();
    }
    wasBusyRef.current = busy;
  }, [busy, onSynced, refreshAis, refreshEtoro, refreshWealthapi, refreshIbkr]);

  const connections = status?.connections ?? [];
  const syncProviders = status?.syncProviders;
  const whisper =
    surface === "logbook"
      ? buildBankAisLogbookWhisper(connections, new Date(), syncProviders)
      : surface === "accounts"
        ? buildBankAisAccountsWhisper(connections, new Date(), syncProviders)
        : buildBankAisActualsWhisper(connections, new Date(), syncProviders);
  const etoroConnected = etoroLive.length > 0;
  const wealthapiConnected = wealthapiLive.length > 0;
  const ibkrConnected = ibkrLive.length > 0;
  const etoroCanSync = etoroConnected && etoroSyncEnabled;
  const wealthapiCanSync = wealthapiConnected && wealthapiSyncEnabled;
  const ibkrCanSync = ibkrConnected && ibkrSyncEnabled;
  const brokerVisible = etoroConnected || wealthapiConnected || ibkrConnected;
  const brokerCanSync = etoroCanSync || wealthapiCanSync || ibkrCanSync;
  if (!whisper && !brokerVisible) return emptyFallback;
  const feed = whisper;
  const toolbar = resolveBankAisToolbarState(connections);
  const ctaTone =
    surface === "logbook"
      ? "depot"
      : surface === "accounts"
        ? bankAisSyncCtaTone({
            cashIds: toolbar.syncConnectionIds,
            depotIds: toolbar.logbookSyncConnectionIds,
          })
        : "actuals";
  const syncNowLabel =
    ctaTone === "depot"
      ? copy.syncDepotNow
      : ctaTone === "bank"
        ? copy.syncBankNow
        : copy.syncNow;
  const syncWaitLabel =
    ctaTone === "depot"
      ? copy.syncDepotWait
      : ctaTone === "bank"
        ? copy.syncBankWait
        : copy.syncWait;

  const banksManyLabel =
    feed && feed.bankCount > 1
      ? copy.whisperChrome({
          bankLabel: feed.bankLabel,
          bankCount: feed.bankCount,
        })
      : null;
  const sourceLabels = liveBookHolenLabels({
    etoro: etoroConnected,
    ibkr: ibkrConnected,
    wealthapiLabels: wealthapiHolenLabels(
      wealthapiLive.map((row) => row.brandLabel),
    ),
    bankLabel: feed?.bankLabel ?? null,
    bankCount: feed?.bankCount ?? 0,
    banksManyLabel,
  });
  const sourceLine = joinLiveBookHolenLabels(sourceLabels);
  const chromeLabel = brokerVisible
    ? sourceLine
    : copy.whisperChrome({
        bankLabel: feed?.bankLabel ?? null,
        bankCount: feed?.bankCount ?? 0,
      });
  const lastSyncedAt = latestIso([
    feed?.lastSyncedAt,
    ...etoroLive.map((row) => row.lastSyncedAt),
    ...wealthapiLive.map((row) => row.lastSyncedAt),
    ...ibkrLive.map((row) => row.lastSyncedAt),
  ]);
  const when = lastSyncedAt ? formatDateTime(lastSyncedAt, formatLocale) : null;
  const line = brokerVisible
    ? when
      ? `${chromeLabel} · ${when}`
      : etoroCopy.holenSyncSources(chromeLabel)
    : copy.whisperLine({
        bankLabel: feed?.bankLabel ?? null,
        bankCount: feed?.bankCount ?? 0,
        when,
        surface,
      });
  const aisCanSync = Boolean(feed?.canSync && feed.connectionIds.length > 0);
  const canSync = aisCanSync || brokerCanSync;
  const holenAria = brokerVisible
    ? etoroCopy.holenSyncSources(chromeLabel)
    : syncNowLabel;
  const holenWait = brokerVisible
    ? etoroCopy.holenSyncSources(chromeLabel)
    : syncWaitLabel;
  const chromeTone =
    etoroLive.some((c) => c.status === "error") ||
    wealthapiLive.some((c) => c.status === "error") ||
    ibkrLive.some((c) => c.status === "error") ||
    !lastSyncedAt
      ? "warn"
      : "ok";

  function toastAisResult(
    result: Awaited<ReturnType<typeof runBankAisHolenSync>>,
  ) {
    showBankAisHolenResultToast(result, copy, toastCaptainError);
    dispatchBankAisRulesSuggest(result.createdIds);
  }

  async function runEtoroHolen() {
    try {
      const result = await runEtoroConnectHolenSync(etoroLive);
      const toastInput = etoroConnectSyncToastInput(result);
      if (result.anyPartial) {
        toast.message(etoroCopy.toastSyncedPartial(toastInput));
      } else {
        toast.success(etoroCopy.toastSynced(toastInput));
      }
      const cashSkip = etoroConnectCashSkipToast(
        result.cashSkipReason,
        etoroCopy,
      );
      if (cashSkip) toast.message(cashSkip);
      await refreshEtoro();
    } catch (err) {
      if (err instanceof CaptainFetchError) {
        toast.error(
          localizeError(
            mapEtoroConnectClientError(
              err.message,
              err.status,
              etoroCopy,
              err.code,
            ),
          ),
        );
      } else {
        toastCaptainError(etoroCopy.toastSyncFailed, err);
      }
    }
  }

  function onSync() {
    if (!canSync || busy) return;
    startBankAisActualsSync(async () => {
      const jobs: Array<Promise<void>> = [];
      if (aisCanSync && feed) {
        seedBankAisHolenLines(
          feed.connectionIds.map((id) => {
            const row = status?.connections.find((item) => item.id === id);
            return {
              id,
              label:
                row?.remoteDisplayName?.trim() ||
                row?.institutionName?.trim() ||
                copy.syncNow,
            };
          }),
        );
        jobs.push(
          runBankAisHolenSync({
            connectionIds: feed.connectionIds,
            collectActualsIds: surface !== "logbook",
            onProgress: noteBankAisHolenProgress,
          }).then(toastAisResult),
        );
      }
      if (etoroCanSync) jobs.push(runEtoroHolen());
      if (ibkrCanSync) {
        jobs.push(
          (async () => {
            try {
              const result = await runIbkrConnectHolenSync(ibkrLive);
              toast.message(
                ibkrConnectSyncToast(
                  formatLocale.startsWith("de") ? "de" : "en",
                  result.imported,
                  result.anyPartial,
                ),
              );
              await refreshIbkr();
            } catch (err) {
              toastCaptainError(ibkrCopy.toastSyncFailed, err);
            }
          })(),
        );
      }
      if (wealthapiCanSync) {
        jobs.push(
          (async () => {
            try {
              const result = await runWealthapiConnectHolenSync(wealthapiLive);
              if (result.anyPartial) {
                toast.message(
                  wealthapiCopy.toastSyncedPartial(result.imported),
                );
              } else {
                toast.success(wealthapiCopy.toastSynced(result.imported));
              }
              await refreshWealthapi();
            } catch (err) {
              toastCaptainError(wealthapiCopy.toastSyncFailed, err);
            }
          })(),
        );
      }
      await Promise.all(jobs);
      await refreshAis();
      router.refresh();
    });
  }

  if (density === "chip") {
    const brokerLabels = liveBookHolenLabels({
      etoro: etoroConnected,
      ibkr: ibkrConnected,
      wealthapiLabels: wealthapiHolenLabels(
        wealthapiLive.map((row) => row.brandLabel),
      ),
      bankLabel: null,
      bankCount: 0,
    });
    const chipLabel =
      compactLiveBookChipLabel({
        brokerLabels,
        bankLabel: feed?.bankLabel ?? null,
        bankCount: feed?.bankCount ?? 0,
        banksManyLabel,
      }) || chromeLabel;
    const chipSkipsRefresh = accountsHeaderChipSkipsRefresh({
      surface,
      phase: toolbar.phase,
      bankCanSync: aisCanSync,
      goldConnect: Boolean(status?.configured && status?.entitled),
    });
    const chipRefresh = canSync && !chipSkipsRefresh;
    return (
      <CaptainPageSyncChip
        label={chipLabel}
        detailLabel={line}
        tone={chromeTone}
        detail={
          <>
            {tooltipLead}
            <p className="captain-type-meta">{line}</p>
          </>
        }
        onRefresh={chipRefresh ? () => void onSync() : undefined}
        refreshLabel={
          chipRefresh ? (busy ? copy.progressReopen : holenAria) : undefined
        }
        refreshBusy={busy}
        onRefreshWhileBusy={
          chipRefresh && busy ? () => dispatchBankAisProgress() : undefined
        }
      />
    );
  }

  if (density === "chrome") {
    const labelParts = splitPageChromeWhisperSegments(chromeLabel);
    const parts = labelParts.length > 0 ? labelParts : [chromeLabel];
    const last = parts.length - 1;
    return (
      <CaptainPageChromeWhisper as={inline ? "span" : "div"} role="note">
        <Tooltip>
          <TooltipTrigger
            render={<span />}
            className="captain-page-chrome-whisper__label cursor-help rounded-sm underline decoration-dotted decoration-muted-foreground/45 underline-offset-2 hover:decoration-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40"
          >
            {parts.map((part, index) => (
              <CaptainPageChromeWhisperSeg
                key={part}
                sepAfter={index < last}
                wrapInside={pageChromeWhisperSegWrapsInside(part)}
              >
                {index === 0 ? (
                  <CaptainStatusDot
                    tone={chromeTone}
                    className="mr-1 inline-block align-middle"
                  />
                ) : null}
                {part}
              </CaptainPageChromeWhisperSeg>
            ))}
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start" hideArrow>
            {line}
          </TooltipContent>
        </Tooltip>
        {canSync ? (
          <CaptainPageChromeWhisperSeg>
            {"\u00a0"}
            <Tooltip>
              <TooltipTrigger render={<span className="inline" />}>
                <button
                  type="button"
                  className="captain-touch captain-focus-ring relative inline-flex size-3 min-h-0 align-middle items-center justify-center text-[var(--captain-gold-dim)] hover:text-foreground disabled:pointer-events-none after:absolute after:inset-[-0.65rem]"
                  disabled={busy}
                  aria-label={holenAria}
                  aria-busy={busy || undefined}
                  onClick={() => void onSync()}
                >
                  {busy ? (
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                  ) : (
                    <RefreshCw className="size-3" aria-hidden />
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="start" hideArrow>
                {holenWait}
              </TooltipContent>
            </Tooltip>
          </CaptainPageChromeWhisperSeg>
        ) : null}
      </CaptainPageChromeWhisper>
    );
  }

  return (
    <p
      className="captain-type-chrome min-w-0 max-w-full text-muted-foreground/65"
      role="note"
    >
      <span>{line}</span>
      {canSync ? (
        <>
          {" "}
          <Tooltip>
            <TooltipTrigger render={<span className="inline" />}>
              <button
                type="button"
                className="captain-touch captain-focus-ring relative inline min-h-0 font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline disabled:pointer-events-none after:absolute after:inset-x-[-0.25rem] after:top-0 after:h-11 sm:after:h-10"
                disabled={busy}
                aria-busy={busy || undefined}
                onClick={() => void onSync()}
              >
                {busy ? (
                  <Loader2
                    className="mr-1 inline size-3 align-text-bottom animate-spin"
                    aria-hidden
                  />
                ) : (
                  <RefreshCw
                    className="mr-1 inline size-3 align-text-bottom"
                    aria-hidden
                  />
                )}
                {holenAria}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" hideArrow>
              {holenWait}
            </TooltipContent>
          </Tooltip>
        </>
      ) : null}
    </p>
  );
}

export function BankAisLogbookWhisper(
  props: Omit<BankAisFeedWhisperProps, "surface">,
) {
  return (
    <BankAisActualsWhisper
      {...props}
      surface="logbook"
      density={props.density ?? "chip"}
    />
  );
}

export function BankAisAccountsWhisper(
  props: Omit<BankAisFeedWhisperProps, "surface">,
) {
  return (
    <BankAisActualsWhisper
      {...props}
      surface="accounts"
      density={props.density ?? "chip"}
    />
  );
}
