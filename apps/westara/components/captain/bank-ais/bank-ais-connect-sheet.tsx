"use client";

/**
 * Bank picker — Logbook-calm: search, one gold CTA.
 */

import { Loader2 } from "lucide-react";
import { useLocale } from "next-intl";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  BankAisConnectInstitutionList,
  BankAisConnectLeftoverTools,
  BankAisConnectScopeChoice,
  BankAisConnectSearchField,
  scrollConnectBankList,
} from "@/components/captain/bank-ais/bank-ais-connect-picker-parts";
import { BankAisLiveLoginScopeList } from "@/components/captain/bank-ais/bank-ais-connect-scope-list";
import { BankAisSafetyDisclosure } from "@/components/captain/bank-ais/bank-ais-safety-disclosure";
import { BrokerDepotConnectSheet } from "@/components/captain/connections/broker-depot-connect-sheet";
import { EtoroConnectSheet } from "@/components/captain/etoro-connect/etoro-connect-sheet";
import { IbkrConnectSheet } from "@/components/captain/ibkr-connect/ibkr-connect-sheet";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBankAisBrokerPicker } from "@/hooks/use-bank-ais-broker-picker";
import { useBankAisConnectStart } from "@/hooks/use-bank-ais-connect-start";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { useHasFeature } from "@/hooks/use-entitlements";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMobileFormSheetKeyboardLayout } from "@/hooks/use-mobile-form-sheet-keyboard-layout";
import { useWealthapiConnectCopy } from "@/hooks/use-wealthapi-connect-copy";
import {
  startWealthapiConnectSession,
  useWealthapiConnectPicker,
} from "@/hooks/use-wealthapi-connect-picker";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  buildPlanUpgradeRescuePanel,
  type PlanUpgradeRescuePanel,
  planUpgradeRescueFromApiError,
} from "@/lib/billing/plan-upgrade-rescue-shared";
import { bankAisChromeEntitled } from "@/lib/captain/bank-ais/bank-ais-chrome-shared";
import {
  aggregationConnectScopeFromAccountType,
  BANKSAPI_DIRECT_INSTITUTION_ID,
  type BankAisConnectScope,
  type BankAisInstitution,
  type BankAisPlatformStatus,
  bankAisLinkedScopes,
  bankAisLiveVendorGroupForInstitution,
  bankAisPlanInstitutionConnect,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  BANK_AIS_SANDBOX_INSTITUTION_ID,
  type BankAisReturnTo,
  bankAisCatalogSearchQuery,
  bankAisConnectRescueSource,
  bankAisGroupSearchQuery,
  bankAisInstitutionGroupId,
  bankAisInstitutionSearchIsWide,
  bankAisTogglePrimaryConnectChoice,
  defaultBankAisCountryFromLocale,
  filterBankAisInstitutions,
  isBankAisInstitutionGroup,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { isEtoroConnectPickerId } from "@/lib/captain/etoro-connect/etoro-connect-shared";
import { isIbkrConnectPickerId } from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import { LOGBOOK_FORM_BTN_GOLD } from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { isWealthapiConnectPickerId } from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type BankAisConnectSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnTo?: BankAisReturnTo;
  accountId?: string | null;
  initialStatus?: BankAisPlatformStatus | null;
  initialScope?: BankAisConnectScope | null;
  /** After a Read-key connect from this picker (Accounts detail refresh). */
  onEtoroConnected?: () => void;
  /** After an IBKR Flex connect from this picker (Accounts detail refresh). */
  onIbkrConnected?: () => void;
};

type BankAisConnectFormProps = Omit<
  BankAisConnectSheetProps,
  "open" | "onEtoroConnected" | "onIbkrConnected"
> & {
  /** Inline picker — no sheet chrome. */
  embedded?: boolean;
  onOpenChange?: (open: boolean) => void;
  onStartEtoro?: (accountId: string | null) => void;
  onStartIbkr?: (accountId: string | null) => void;
  onNeedWealthapiDepot?: (pending: {
    institutionId: string;
    brokerName: string;
  }) => void;
};

export function BankAisConnectSheet({
  open,
  onOpenChange,
  returnTo = "accounts",
  accountId = null,
  initialStatus = null,
  initialScope = null,
  onEtoroConnected,
  onIbkrConnected,
}: BankAisConnectSheetProps) {
  const wealthapiCopy = useWealthapiConnectCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [etoroOpen, setEtoroOpen] = useState(false);
  const [etoroAccountId, setEtoroAccountId] = useState<string | null>(null);
  const [ibkrOpen, setIbkrOpen] = useState(false);
  const [ibkrAccountId, setIbkrAccountId] = useState<string | null>(null);
  const [wealthapiPending, setWealthapiPending] = useState<{
    institutionId: string;
    brokerName: string;
  } | null>(null);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        {open ? (
          <BankAisConnectForm
            key={`${returnTo}-${accountId ?? "any"}-${initialScope ?? "auto"}`}
            returnTo={returnTo}
            accountId={accountId}
            initialStatus={initialStatus}
            initialScope={initialScope}
            onOpenChange={onOpenChange}
            onStartEtoro={(id) => {
              onOpenChange(false);
              setEtoroAccountId(id);
              setEtoroOpen(true);
            }}
            onStartIbkr={(id) => {
              onOpenChange(false);
              setIbkrAccountId(id);
              setIbkrOpen(true);
            }}
            onNeedWealthapiDepot={(pending) => {
              onOpenChange(false);
              setWealthapiPending(pending);
            }}
          />
        ) : null}
      </Sheet>
      <EtoroConnectSheet
        open={etoroOpen}
        accountId={etoroAccountId}
        onOpenChange={(next) => {
          setEtoroOpen(next);
          if (!next) setEtoroAccountId(null);
        }}
        onConnected={() => {
          setEtoroOpen(false);
          setEtoroAccountId(null);
          onEtoroConnected?.();
        }}
      />
      <IbkrConnectSheet
        open={ibkrOpen}
        accountId={ibkrAccountId}
        onOpenChange={(next) => {
          setIbkrOpen(next);
          if (!next) setIbkrAccountId(null);
        }}
        onConnected={() => {
          setIbkrOpen(false);
          setIbkrAccountId(null);
          onIbkrConnected?.();
        }}
      />
      {wealthapiPending ? (
        <BrokerDepotConnectSheet
          open
          brokerName={wealthapiPending.brokerName}
          brokerKeywords={[wealthapiPending.brokerName]}
          occupiedKey="hasWealthapiConnect"
          onOpenChange={(next) => {
            if (!next) setWealthapiPending(null);
          }}
          onContinueWithDepot={async (depotAccountId) => {
            try {
              const data = await startWealthapiConnectSession({
                institutionId: wealthapiPending.institutionId,
                accountId: depotAccountId,
              });
              if (data.link) {
                window.location.assign(data.link);
                return;
              }
              toast.error(wealthapiCopy.toastConnectFailed);
            } catch (err) {
              toastCaptainError(wealthapiCopy.toastConnectFailed, err);
            }
          }}
        />
      ) : null}
    </>
  );
}

export function BankAisConnectForm({
  returnTo = "accounts",
  accountId = null,
  initialStatus = null,
  initialScope = null,
  embedded = false,
  onStartEtoro,
  onStartIbkr,
  onNeedWealthapiDepot,
  onOpenChange,
}: BankAisConnectFormProps) {
  const copy = useBankAisCopy();
  const planEntitled = useHasFeature("bank_open_banking");
  const { toastCaptainError } = useCaptainErrorToast();
  const locale = useLocale();
  const isMobile = useIsMobile();
  const keyboardLayout = useMobileFormSheetKeyboardLayout(
    !embedded && isMobile,
  );
  const [status, setStatus] = useState<BankAisPlatformStatus | null>(
    initialStatus,
  );
  const homeCountry = defaultBankAisCountryFromLocale(locale);
  const searchId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const loadSeq = useRef(0);
  const institutionsRef = useRef<BankAisInstitution[]>([]);
  const lastCatalogKey = useRef<string | null>(null);
  const [institutions, setInstitutions] = useState<BankAisInstitution[]>([]);
  const [query, setQuery] = useState("");
  const bankSearch = useCaptainSearchQuery(query, {
    remoteDelayMs: 280,
    onDraft: setQuery,
  });
  const [searchFocused, setSearchFocused] = useState(false);
  const [addActionsHost, setAddActionsHost] = useState<HTMLDivElement | null>(
    null,
  );
  const [typesOpen, setTypesOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingBanks, setLoadingBanks] = useState(false);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rescue, setRescue] = useState<PlanUpgradeRescuePanel | null>(null);
  const [wantCash, setWantCash] = useState(
    initialScope == null || initialScope === "cash",
  );
  const [wantDepot, setWantDepot] = useState(initialScope === "depot");
  const [wantCard, setWantCard] = useState(initialScope === "card");
  const [wantBausparen, setWantBausparen] = useState(
    initialScope === "bausparen",
  );
  const [wantLoan, setWantLoan] = useState(initialScope === "loan");
  const [wantMembership, setWantMembership] = useState(
    initialScope === "membership",
  );
  const extrasOn = wantCard || wantBausparen || wantLoan || wantMembership;
  const hasScope = wantCash || wantDepot || extrasOn;

  const wealthapiPicker = useWealthapiConnectPicker({
    accountId,
    setBusyId,
    onNeedDepot: onNeedWealthapiDepot,
  });
  const showWealthapi = wealthapiPicker.show;
  const { showEtoro, showIbkr, pickerInstitutions, startEtoro, startIbkr } =
    useBankAisBrokerPicker({
      accountId,
      institutions,
      wealthapiRows: wealthapiPicker.rows,
      showWealthapi,
      setBusyId,
      onStartEtoro,
      onStartIbkr,
    });

  const loadInstitutions = useCallback(
    async (search: string) => {
      const seq = ++loadSeq.current;
      setRescue(null);
      setCatalogBusy(true);
      try {
        const params = new URLSearchParams({
          country: homeCountry,
          provider: "finapi",
        });
        const q = bankAisCatalogSearchQuery(search);
        if (bankAisInstitutionSearchIsWide(q)) {
          params.set("q", q.slice(0, 80));
        }
        const data = await captainFetchJson<{
          institutions?: BankAisInstitution[];
        }>(`/api/bank-ais/institutions?${params}`);
        if (seq !== loadSeq.current) return;
        const next = data.institutions ?? [];
        // Keep the last catalog so "vr" hits stay visible when a later
        // token (büd) would otherwise replace them with an empty page.
        if (next.length === 0 && q && institutionsRef.current.length > 0) {
          return;
        }
        institutionsRef.current = next;
        setInstitutions(next);
      } catch (err) {
        if (seq !== loadSeq.current) return;
        if (err instanceof CaptainFetchError) {
          const panel = planUpgradeRescueFromApiError({
            error: err.message,
            code: err.code,
            quota: err.quota,
            feature: err.feature,
          });
          if (panel) {
            setRescue(panel);
            institutionsRef.current = [];
            setInstitutions([]);
            return;
          }
        }
        toastCaptainError(copy.toastBanksFailed, err);
      } finally {
        if (seq === loadSeq.current) setCatalogBusy(false);
      }
    },
    [copy.toastBanksFailed, homeCountry, toastCaptainError],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await captainFetchJson<BankAisPlatformStatus>(
          "/api/bank-ais/status",
        );
        if (cancelled) return;
        setStatus({
          configured: data.configured,
          entitled: data.entitled,
          connections: data.connections ?? [],
          sandboxAvailable: data.sandboxAvailable,
          connectsEnabled: data.connectsEnabled,
          connectProviders: data.connectProviders,
        });
      } catch (err) {
        if (!cancelled) toastCaptainError(copy.toastLoadFailed, err);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Mount-only: remounted when the sheet opens.
  }, [copy.toastLoadFailed, toastCaptainError]);

  useEffect(() => {
    if (!accountId || initialScope) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = await captainFetchJson<{
          accounts?: Array<{ id: string; accountType: string }>;
        }>(withHouseholdPersonQuery("/api/settings/accounts"));
        if (cancelled) return;
        const row = (data.accounts ?? []).find((item) => item.id === accountId);
        if (!row) return;
        const scope = aggregationConnectScopeFromAccountType(row.accountType);
        setWantCash(scope === "cash");
        setWantDepot(scope === "depot");
        setWantCard(scope === "card");
        setWantBausparen(scope === "bausparen");
        setWantLoan(scope === "loan");
        setWantMembership(scope === "membership");
      } catch {
        // keep the cash default
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId, initialScope]);

  const configured = status?.configured ?? false;
  const connectsEnabled = status?.connectsEnabled ?? configured;
  const entitled = bankAisChromeEntitled(status?.entitled, false, planEntitled);
  const canPick = connectsEnabled && entitled;
  const connectProviders = status?.connectProviders ?? [];
  const showFinapiPicker = connectProviders.includes("finapi");
  const showBanksapiDirect = connectProviders.includes("banksapi");
  const lockRescue =
    configured && !entitled
      ? buildPlanUpgradeRescuePanel({
          kind: "bank_open_banking",
          highlightPlan: "saas_pro",
          source: bankAisConnectRescueSource(returnTo),
        })
      : null;

  useEffect(() => {
    if (!canPick || !showFinapiPicker) return;
    const searchText = bankSearch.remoteQuery.trim();
    const wide = bankAisInstitutionSearchIsWide(searchText);
    if (!wide && searchText.length > 0) return;
    const catalog = wide ? bankAisCatalogSearchQuery(searchText) : "";
    const catalogKey = wide ? `q:${catalog}` : "variety";
    if (lastCatalogKey.current === catalogKey) return;
    lastCatalogKey.current = catalogKey;
    void loadInstitutions(wide ? searchText : "");
  }, [bankSearch.remoteQuery, canPick, loadInstitutions, showFinapiPicker]);

  const filtered = useMemo(
    () =>
      filterBankAisInstitutions(pickerInstitutions, bankSearch.deferredQuery),
    [pickerInstitutions, bankSearch.deferredQuery],
  );

  function setSearchQuery(next: string) {
    setQuery(next);
    if (!next.trim()) setTypesOpen(false);
  }

  useEffect(() => {
    if (!bankSearch.deferredQuery.trim() && !searchFocused) return;
    scrollConnectBankList(listRef.current);
  }, [bankSearch.deferredQuery, searchFocused]);

  const selected = useMemo(() => {
    const row =
      pickerInstitutions.find((inst) => inst.id === selectedId) ?? null;
    if (row && isEtoroConnectPickerId(row.id) && !showEtoro) return null;
    if (row && isIbkrConnectPickerId(row.id) && !showIbkr) return null;
    if (row && isWealthapiConnectPickerId(row.id) && !showWealthapi) {
      return null;
    }
    return row;
  }, [pickerInstitutions, selectedId, showEtoro, showIbkr, showWealthapi]);

  const linkedInstitutionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const row of status?.connections ?? []) {
      if (row.status === "revoked") continue;
      const id = row.institutionId.trim();
      if (id) ids.add(id);
    }
    return ids;
  }, [status?.connections]);

  const selectedLiveGroup = useMemo(() => {
    if (
      !selected ||
      isEtoroConnectPickerId(selected.id) ||
      isIbkrConnectPickerId(selected.id) ||
      isWealthapiConnectPickerId(selected.id)
    ) {
      return [];
    }
    return bankAisLiveVendorGroupForInstitution(status?.connections ?? [], {
      institutionId: selected.id,
      provider: selected.provider,
    });
  }, [selected, status?.connections]);

  const liveLinked = useMemo(
    () => new Set(bankAisLinkedScopes(selectedLiveGroup)),
    [selectedLiveGroup],
  );

  const selectedConnectPlan = useMemo(() => {
    const chosen: BankAisConnectScope[] = [];
    if (wantCash) chosen.push("cash");
    if (wantDepot) chosen.push("depot");
    if (wantCard) chosen.push("card");
    if (wantBausparen) chosen.push("bausparen");
    if (wantLoan) chosen.push("loan");
    if (wantMembership) chosen.push("membership");
    return bankAisPlanInstitutionConnect({
      selected: chosen,
      liveGroup: selectedLiveGroup,
    });
  }, [
    selectedLiveGroup,
    wantBausparen,
    wantCard,
    wantCash,
    wantDepot,
    wantLoan,
    wantMembership,
  ]);

  const liveLogin = selectedConnectPlan.targetConnectionId != null;

  async function onPickInstitution(inst: BankAisInstitution) {
    if (!isBankAisInstitutionGroup(inst)) {
      setSelectedId(inst.id);
      return;
    }
    const groupId = bankAisInstitutionGroupId(inst);
    if (!groupId) {
      setSelectedId(null);
      setSearchQuery(bankAisGroupSearchQuery(inst.name));
      return;
    }
    setRescue(null);
    await withBusy(setLoadingBanks, async () => {
      try {
        const params = new URLSearchParams({ group: groupId });
        if (inst.provider) params.set("provider", inst.provider);
        const data = await captainFetchJson<{
          institutions?: BankAisInstitution[];
        }>(`/api/bank-ais/institutions?${params}`);
        const members = data.institutions ?? [];
        if (members.length === 1 && members[0]) {
          institutionsRef.current = members;
          setInstitutions(members);
          setSelectedId(members[0].id);
          return;
        }
        setSelectedId(null);
        setSearchQuery(bankAisGroupSearchQuery(inst.name));
      } catch (err) {
        toastCaptainError(copy.toastBanksFailed, err);
        setSelectedId(null);
        setSearchQuery(bankAisGroupSearchQuery(inst.name));
      }
    });
  }

  const { startLink, startBanksapiDirect } = useBankAisConnectStart({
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
    startWealthapi: wealthapiPicker.start,
    onOpenChange,
    toastCaptainError,
  });

  const side = isMobile ? "bottom" : "right";
  const searching =
    !embedded && isMobile && (searchFocused || query.trim().length > 0);
  const listRefreshing = catalogBusy || loadingBanks;
  const showInitialLoad = listRefreshing && filtered.length === 0;
  const showEmpty =
    !showInitialLoad && filtered.length === 0 && !listRefreshing;
  const sheetInset = "px-6 md:px-7";
  const hideTypesForSearch = searching && !typesOpen;
  const pinAddActions =
    !embedded && !hideTypesForSearch && selectedConnectPlan.mode === "add-more";
  const chosenTypeLabels = [
    wantCash ? copy.scopeCashTitle : null,
    wantDepot ? copy.scopeDepotTitle : null,
    wantCard ? copy.scopeCardTitle : null,
    wantBausparen ? copy.scopeBausparenTitle : null,
    wantLoan ? copy.scopeLoanTitle : null,
    wantMembership ? copy.scopeMembershipTitle : null,
  ].filter((label): label is string => Boolean(label));
  // Keyboard closed: CSS 92dvh owns height so the sheet stays below the
  // status bar. Keyboard open: lift + cap, still never paint into the notch.
  const sheetStyle: CSSProperties | undefined =
    !embedded && side === "bottom" && keyboardLayout.maxHeightPx != null
      ? {
          maxHeight: `min(${keyboardLayout.maxHeightPx}px, calc(100dvh - var(--captain-phone-panel-top, 3.75rem)))`,
          ...(keyboardLayout.bottomPx > 0
            ? { bottom: `${keyboardLayout.bottomPx}px` }
            : {}),
        }
      : undefined;

  const banksapiDirectButton =
    canPick && showBanksapiDirect ? (
      <div className="space-y-2">
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {copy.banksapiDirectHint}
        </p>
        <Button
          type="button"
          variant="gold"
          className={cn(LOGBOOK_FORM_BTN_GOLD, "captain-touch h-11 w-full")}
          disabled={busyId != null}
          onClick={() => void startBanksapiDirect()}
        >
          {busyId === BANKSAPI_DIRECT_INSTITUTION_ID ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : null}
          {copy.connectCta}
        </Button>
      </div>
    ) : null;

  const pickerFields =
    canPick && (showFinapiPicker || showBanksapiDirect) ? (
      <div
        className={cn(
          "space-y-3",
          embedded ? "px-0 pt-0 pb-0" : cn("pt-4 pb-0", sheetInset),
        )}
      >
        {banksapiDirectButton}
        {showFinapiPicker ? (
          <>
            {/* Search keeps the bank list on screen. Reopen the type rows from the summary. */}
            {hideTypesForSearch ? (
              <button
                type="button"
                className="captain-touch captain-focus-ring w-full rounded-lg border border-border/80 px-3 py-2 text-left"
                aria-expanded={false}
                onClick={() => setTypesOpen(true)}
              >
                <span className="captain-type-label block text-muted-foreground">
                  {copy.scopeLegend}
                </span>
                <span className="mt-0.5 block truncate text-base font-semibold text-foreground sm:text-sm sm:font-medium">
                  {chosenTypeLabels.join(" · ")}
                </span>
              </button>
            ) : liveLogin && selectedConnectPlan.targetConnectionId ? (
              <BankAisLiveLoginScopeList
                connectionId={selectedConnectPlan.targetConnectionId}
                group={selectedLiveGroup}
                copy={copy}
                returnTo={returnTo}
                busy={busyId != null}
                actionsHost={embedded ? null : addActionsHost}
                onStatus={setStatus}
                onRescue={setRescue}
                onClose={() => onOpenChange?.(false)}
              />
            ) : (
              <fieldset className="space-y-1.5">
                <legend className="captain-type-label text-muted-foreground">
                  {copy.scopeLegend}
                </legend>
                <div className="grid gap-1.5">
                  <BankAisConnectScopeChoice
                    pressed={wantCash}
                    alreadyOn={liveLinked.has("cash")}
                    alreadyOnLabel={copy.alreadyLinkedChip}
                    title={copy.scopeCashTitle}
                    onToggle={() => {
                      const next = bankAisTogglePrimaryConnectChoice(
                        { wantCash, wantDepot },
                        "cash",
                        extrasOn,
                      );
                      setWantCash(next.wantCash);
                      setWantDepot(next.wantDepot);
                    }}
                  />
                  <BankAisConnectScopeChoice
                    pressed={wantDepot}
                    alreadyOn={liveLinked.has("depot")}
                    alreadyOnLabel={copy.alreadyLinkedChip}
                    title={copy.scopeDepotTitle}
                    onToggle={() => {
                      const next = bankAisTogglePrimaryConnectChoice(
                        { wantCash, wantDepot },
                        "depot",
                        extrasOn,
                      );
                      setWantCash(next.wantCash);
                      setWantDepot(next.wantDepot);
                    }}
                  />
                  <BankAisConnectScopeChoice
                    pressed={wantCard}
                    alreadyOn={liveLinked.has("card")}
                    alreadyOnLabel={copy.alreadyLinkedChip}
                    title={copy.scopeCardTitle}
                    onToggle={() => setWantCard((on) => !on)}
                  />
                  <BankAisConnectScopeChoice
                    pressed={wantBausparen}
                    alreadyOn={liveLinked.has("bausparen")}
                    alreadyOnLabel={copy.alreadyLinkedChip}
                    title={copy.scopeBausparenTitle}
                    onToggle={() => setWantBausparen((on) => !on)}
                  />
                  <BankAisConnectScopeChoice
                    pressed={wantLoan}
                    alreadyOn={liveLinked.has("loan")}
                    alreadyOnLabel={copy.alreadyLinkedChip}
                    title={copy.scopeLoanTitle}
                    meta={copy.scopeLoanMeta}
                    onToggle={() => setWantLoan((on) => !on)}
                  />
                  <BankAisConnectScopeChoice
                    pressed={wantMembership}
                    alreadyOn={liveLinked.has("membership")}
                    alreadyOnLabel={copy.alreadyLinkedChip}
                    title={copy.scopeMembershipTitle}
                    meta={copy.scopeMembershipMeta}
                    onToggle={() => setWantMembership((on) => !on)}
                  />
                </div>
              </fieldset>
            )}
            <div
              className={cn(
                "space-y-1.5 pb-2",
                !embedded && "sticky top-0 z-10 bg-card pt-1",
              )}
            >
              <p className="captain-type-label text-muted-foreground">
                {copy.bankPickerLegend}
              </p>
              <BankAisConnectSearchField
                searchId={searchId}
                query={query}
                listRefreshing={listRefreshing}
                copy={copy}
                onQueryChange={setSearchQuery}
                compositionProps={bankSearch.compositionProps}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
              />
            </div>
          </>
        ) : null}
      </div>
    ) : null;

  const pickerList = (
    <BankAisConnectInstitutionList
      listRef={listRef}
      embedded={embedded}
      sheetInset={sheetInset}
      rescue={rescue}
      lockRescue={lockRescue}
      connectsEnabled={Boolean(connectsEnabled)}
      canPick={canPick}
      showEtoro={showEtoro}
      showIbkr={showIbkr}
      showInitialLoad={showInitialLoad}
      showEmpty={showEmpty}
      query={query}
      filtered={filtered}
      listRefreshing={listRefreshing}
      institutions={institutions}
      selectedId={selectedId}
      homeCountry={homeCountry}
      linkedInstitutionIds={linkedInstitutionIds}
      copy={copy}
      searching={searching}
      sandboxAvailable={Boolean(status?.sandboxAvailable)}
      onDismissRescue={() => setRescue(null)}
      onCtaClick={() => onOpenChange?.(false)}
      onPickInstitution={(inst) => void onPickInstitution(inst)}
      onStartSandbox={() =>
        void startLink({
          id: BANK_AIS_SANDBOX_INSTITUTION_ID,
          name: copy.sandboxName,
          bic: null,
          blz: null,
          city: null,
          logo: null,
          countries: ["XX"],
          transactionTotalDays: "90",
        })
      }
    />
  );

  const brokerRowSelected =
    selected != null &&
    (isEtoroConnectPickerId(selected.id) ||
      isIbkrConnectPickerId(selected.id) ||
      isWealthapiConnectPickerId(selected.id));
  const showContinueControl =
    showFinapiPicker || showEtoro || showIbkr || showWealthapi;

  const leftoverTools = selected ? (
    <BankAisConnectLeftoverTools
      selected={selected}
      plan={selectedConnectPlan}
      busyId={busyId}
      copy={copy}
      onStartLink={(inst, options) => void startLink(inst, options)}
    />
  ) : null;

  const continueButton = (
    <div className="space-y-2.5">
      {(liveLogin && !brokerRowSelected) || !showContinueControl ? null : (
        <Button
          type="button"
          variant="gold"
          className={cn(LOGBOOK_FORM_BTN_GOLD, "captain-touch h-11 w-full")}
          disabled={
            !selected ||
            isBankAisInstitutionGroup(selected) ||
            busyId != null ||
            (!brokerRowSelected && !hasScope) ||
            (!brokerRowSelected && selectedConnectPlan.mode === "already-on")
          }
          onClick={() => {
            if (selected) void startLink(selected);
          }}
        >
          {busyId ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : null}
          {brokerRowSelected && selected
            ? copy.continueWithBroker(selected.name)
            : copy.continueToBank}
        </Button>
      )}
      {leftoverTools}
    </div>
  );

  const safetyBlock =
    status?.configured === false ? null : (
      <BankAisSafetyDisclosure
        defaultOpen={false}
        showWhisper={embedded}
        providers={
          selected?.provider
            ? [selected.provider]
            : (status?.connectProviders ?? [])
        }
      />
    );

  if (embedded) {
    return (
      <div className="flex flex-col gap-3">
        {safetyBlock}
        {pickerFields}
        {showFinapiPicker || showEtoro || showIbkr || showWealthapi
          ? pickerList
          : null}
        {showContinueControl &&
        (canPick || showEtoro || showIbkr || showWealthapi)
          ? continueButton
          : null}
      </div>
    );
  }

  return (
    <SheetContent
      side={side}
      dismiss="drag"
      style={sheetStyle}
      className={cn(
        "bank-ais-connect-sheet flex min-h-0 flex-col gap-0 overflow-hidden p-0",
        "captain-sheet captain-trade-sheet",
        side === "bottom" &&
          "data-[side=bottom]:h-[calc(100dvh-var(--captain-phone-panel-top,3.75rem))] data-[side=bottom]:max-h-[calc(100dvh-var(--captain-phone-panel-top,3.75rem))] rounded-t-2xl",
      )}
    >
      <SheetHeader
        className={cn(
          "shrink-0 space-y-1.5 border-b border-border/30 pt-7 pb-4 text-left md:py-4",
          sheetInset,
          "pr-12",
        )}
      >
        <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
          {copy.connectTitle}
        </SheetTitle>
        <SheetDescription className="captain-type-meta text-pretty text-muted-foreground">
          {copy.connectSafetyWhisper}
        </SheetDescription>
        {status?.accessSandbox ? (
          <p className="captain-type-meta text-pretty text-muted-foreground">
            {copy.accessSandboxNote}
          </p>
        ) : null}
        {safetyBlock}
      </SheetHeader>
      <div
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-y-contain",
          // Header hairline is pb-4. Scope fields bring their own pt-4.
          // Sync-off and broker-only lists do not, so the notice sat on the rule.
          pickerFields ? null : "pt-4",
          canPick || showEtoro || showIbkr || showWealthapi
            ? null
            : "pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        )}
      >
        {pickerFields}
        {showFinapiPicker || showEtoro || showIbkr || showWealthapi
          ? pickerList
          : null}
      </div>

      {pinAddActions ||
      (showContinueControl &&
        (canPick || showEtoro || showIbkr || showWealthapi) &&
        !(
          liveLogin &&
          !brokerRowSelected &&
          selectedConnectPlan.mode !== "already-on"
        )) ? (
        <SheetFooter
          className={cn(
            "shrink-0 border-t border-border/30 bg-card py-3",
            sheetInset,
          )}
        >
          {pinAddActions ? <div ref={setAddActionsHost} /> : continueButton}
        </SheetFooter>
      ) : null}
    </SheetContent>
  );
}
