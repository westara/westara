"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { BankAisProgressReopen } from "@/components/captain/bank-ais/bank-ais-progress-reopen";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import {
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";
import {
  getBankAisActualsSyncBusy,
  getBankAisHolenLines,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import {
  bankAisFetchJobLive,
  clearBankAisProgressLeft,
  getBankAisConnectProgressBusy,
  getBankAisConnectProgressConnectionId,
  getBankAisProgressLeftConnectionId,
  noteBankAisProgressLeftFromJobs,
} from "@/lib/captain/bank-ais/bank-ais-connect-progress-store-shared";
import {
  type BankAisPlatformStatus,
  bankAisFirstAutoOpenMapRemoteId,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { readBankAisStatusShared } from "@/lib/captain/bank-ais/bank-ais-status-read-shared";
import {
  type BankAisConnectDetail,
  type BankAisHostMapResolve,
  type BankAisReturnQuery,
  type BankAisReturnTo,
  bankAisConnectDetailFromEvent,
  bankAisHostMapResolveFromFetch,
  bankAisMapDetailFromEvent,
  bankAisReturnIsConnected,
  bankAisRulesSuggestIdsFromEvent,
  CAPTAIN_OPEN_BANK_AIS_CONNECT_EVENT,
  CAPTAIN_OPEN_BANK_AIS_MAP_EVENT,
  CAPTAIN_OPEN_BANK_AIS_PROGRESS_EVENT,
  CAPTAIN_OPEN_BANK_AIS_RULES_SUGGEST_EVENT,
  parseBankAisReturnQuery,
  parseBankAisReturnTo,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { suggestBudgetRulesClient } from "@/lib/captain/budget/budget-rules-client-shared";

const BankAisConnectSheet = dynamic(
  () =>
    import("@/components/captain/bank-ais/bank-ais-connect-sheet").then(
      (mod) => mod.BankAisConnectSheet,
    ),
  { ssr: false },
);

const BankAisReturnSheet = dynamic(
  () =>
    import("@/components/captain/bank-ais/bank-ais-return-sheet").then(
      (mod) => mod.BankAisReturnSheet,
    ),
  { ssr: false },
);

const BudgetRulesSuggestSheet = dynamic(
  () =>
    import("@/components/captain/budget/budget-rules-suggest-sheet").then(
      (mod) => mod.BudgetRulesSuggestSheet,
    ),
  { ssr: false },
);

import { toast } from "@/lib/captain/toast/captain-toast";

function returnToFromPath(pathname: string): BankAisReturnTo {
  if (pathname.startsWith("/budget/spend")) return "actuals";
  if (pathname.startsWith("/bridge")) return "setup";
  if (pathname.startsWith("/settings/integrations")) return "integrations";
  return "accounts";
}

function stripBankAisQuery(params: URLSearchParams): void {
  params.delete("bankais");
  params.delete("connection");
  params.delete("accounts");
  params.delete("synced");
  params.delete("connect");
}

async function resolveHostMapConnectionId(
  requestedId?: string,
): Promise<BankAisHostMapResolve> {
  const explicit = requestedId?.trim() ?? "";
  if (explicit) return { ok: true, connectionId: explicit };
  try {
    const data = await captainFetchJson<BankAisPlatformStatus>(
      "/api/bank-ais/status",
    );
    return bankAisHostMapResolveFromFetch({
      ok: true,
      connections: data.connections,
    });
  } catch {
    return bankAisHostMapResolveFromFetch({ ok: false });
  }
}

/**
 * Global Open Banking sheets — connect + return — opened from query or event.
 */
export function BankAisHost() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const copy = useBankAisCopy();
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectDetail, setConnectDetail] = useState<BankAisConnectDetail>({});
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnResult, setReturnResult] = useState<BankAisReturnQuery | null>(
    null,
  );
  const [returnRematch, setReturnRematch] = useState(false);
  const [mapPreferredAccountId, setMapPreferredAccountId] = useState<
    string | null
  >(null);
  const openedPendingMap = useRef(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestIds, setSuggestIds] = useState<string[]>([]);
  const [suggestInitial, setSuggestInitial] = useState<Awaited<
    ReturnType<typeof suggestBudgetRulesClient>
  > | null>(null);

  const reopenProgress = useCallback(() => {
    const leftConnectionId = getBankAisProgressLeftConnectionId();
    const connectBusyNow = getBankAisConnectProgressBusy();
    const holenId = getBankAisHolenLines()[0]?.id ?? null;
    const holenBusy = getBankAisActualsSyncBusy();
    clearBankAisProgressLeft();
    setReturnResult((current) => {
      if (current?.connectionId) return current;
      const connectionId =
        (holenBusy && holenId ? holenId : null) ??
        getBankAisConnectProgressConnectionId() ??
        holenId ??
        leftConnectionId ??
        "";
      if (!connectionId) return current;
      return {
        outcome: connectBusyNow ? "pending" : "linked",
        connectionId,
        accounts: 0,
        synced: 0,
      };
    });
    setReturnOpen(true);
  }, []);

  const clearQuery = useCallback(() => {
    const next = new URLSearchParams(searchParams.toString());
    stripBankAisQuery(next);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  useEffect(() => {
    const connect = searchParams.get("connect");
    if (connect !== "bank" && connect !== "map") return;
    let cancelled = false;
    void (async () => {
      if (connect === "bank") {
        if (cancelled) return;
        setConnectDetail({
          returnTo: returnToFromPath(pathname),
        });
        setConnectOpen(true);
        clearQuery();
        return;
      }
      try {
        const lookup = await resolveHostMapConnectionId();
        if (cancelled) return;
        if (!lookup.ok) {
          toast.error(copy.toastLoadFailed);
        } else if (lookup.connectionId) {
          openedPendingMap.current = true;
          setReturnRematch(false);
          setReturnResult({
            outcome: "linked",
            connectionId: lookup.connectionId,
            accounts: 0,
            synced: 0,
          });
          setReturnOpen(true);
        } else {
          setConnectDetail({
            returnTo: returnToFromPath(pathname),
          });
          setConnectOpen(true);
        }
      } catch {
        // toolbar still offers Assign bank accounts
      }
      if (!cancelled) clearQuery();
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, pathname, clearQuery, copy.toastLoadFailed]);

  useEffect(() => {
    const parsed = parseBankAisReturnQuery(searchParams);
    if (!parsed) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      // Deferred like the sheet below, so a Strict Mode re-run counts once.
      if (bankAisReturnIsConnected(parsed.outcome)) {
        trackUmamiEvent(UMAMI_EVENTS.bankConnect);
      }
      openedPendingMap.current = true;
      setReturnRematch(false);
      setReturnResult(parsed);
      setReturnOpen(true);
      clearQuery();
    });
    return () => {
      cancelled = true;
    };
  }, [searchParams, clearQuery]);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = bankAisConnectDetailFromEvent(event);
      setConnectDetail({
        accountId: detail.accountId,
        returnTo: detail.returnTo ?? returnToFromPath(pathname),
      });
      setConnectOpen(true);
    };
    const onMap = (event: Event) => {
      const detail = bankAisMapDetailFromEvent(event);
      const requestedId = detail.connectionId;
      void (async () => {
        const lookup = await resolveHostMapConnectionId(requestedId);
        if (!lookup.ok) {
          toast.error(copy.toastLoadFailed);
          return;
        }
        if (!lookup.connectionId) {
          setConnectDetail({
            returnTo: returnToFromPath(pathname),
          });
          setConnectOpen(true);
          return;
        }
        openedPendingMap.current = true;
        setReturnRematch(Boolean(requestedId));
        setMapPreferredAccountId(detail.preferredAccountId ?? null);
        setReturnResult({
          outcome: "linked",
          connectionId: lookup.connectionId,
          accounts: 0,
          synced: 0,
        });
        setReturnOpen(true);
      })();
    };
    const onSuggest = (event: Event) => {
      const ids = bankAisRulesSuggestIdsFromEvent(event);
      if (ids.length === 0) return;
      void (async () => {
        try {
          const result = await suggestBudgetRulesClient({
            source: "import_batch",
            transactionIds: ids,
          });
          if (result.suggestions.length === 0) return;
          setSuggestIds(ids);
          setSuggestInitial(result);
          setSuggestOpen(true);
        } catch {
          // stay quiet — Autopilot is optional after AIS write
        }
      })();
    };
    window.addEventListener(CAPTAIN_OPEN_BANK_AIS_CONNECT_EVENT, onOpen);
    window.addEventListener(CAPTAIN_OPEN_BANK_AIS_MAP_EVENT, onMap);
    window.addEventListener(
      CAPTAIN_OPEN_BANK_AIS_PROGRESS_EVENT,
      reopenProgress,
    );
    window.addEventListener(
      CAPTAIN_OPEN_BANK_AIS_RULES_SUGGEST_EVENT,
      onSuggest,
    );
    return () => {
      window.removeEventListener(CAPTAIN_OPEN_BANK_AIS_CONNECT_EVENT, onOpen);
      window.removeEventListener(CAPTAIN_OPEN_BANK_AIS_MAP_EVENT, onMap);
      window.removeEventListener(
        CAPTAIN_OPEN_BANK_AIS_PROGRESS_EVENT,
        reopenProgress,
      );
      window.removeEventListener(
        CAPTAIN_OPEN_BANK_AIS_RULES_SUGGEST_EVENT,
        onSuggest,
      );
    };
  }, [copy.toastLoadFailed, pathname, reopenProgress]);

  useEffect(() => {
    if (openedPendingMap.current) return;
    if (returnOpen) return;
    const connect = searchParams.get("connect");
    if (connect === "bank" || connect === "map") return;
    if (parseBankAisReturnQuery(searchParams)) return;
    if (
      !pathname.startsWith("/accounts") &&
      !pathname.startsWith("/settings/integrations")
    ) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const data = await readBankAisStatusShared("/api/bank-ais/status");
        if (cancelled || openedPendingMap.current) return;
        const pendingId = bankAisFirstAutoOpenMapRemoteId(
          data.connections ?? [],
        );
        if (!pendingId) return;
        openedPendingMap.current = true;
        setReturnRematch(false);
        setReturnResult({
          outcome: "linked",
          connectionId: pendingId,
          accounts: 0,
          synced: 0,
        });
        setReturnOpen(true);
      } catch {
        // stay quiet — toolbar still offers Assign bank accounts
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname, searchParams, returnOpen]);

  return (
    <>
      <BankAisConnectSheet
        open={connectOpen}
        onOpenChange={setConnectOpen}
        returnTo={connectDetail.returnTo ?? parseBankAisReturnTo(undefined)}
        accountId={connectDetail.accountId}
        initialScope={connectDetail.scope}
        onEtoroConnected={() => {
          dispatchAccountsRowsRefresh();
          router.refresh();
        }}
        onIbkrConnected={() => {
          dispatchAccountsRowsRefresh();
          router.refresh();
        }}
      />
      <BankAisReturnSheet
        open={returnOpen}
        onOpenChange={(open) => {
          if (open) clearBankAisProgressLeft();
          else if (bankAisFetchJobLive()) noteBankAisProgressLeftFromJobs();
          else clearBankAisProgressLeft();
          setReturnOpen(open);
          if (!open) {
            setReturnRematch(false);
            setMapPreferredAccountId(null);
            dispatchAccountsRowsRefresh();
            router.refresh();
          }
        }}
        result={returnResult}
        returnTo={returnToFromPath(pathname)}
        rematch={returnRematch}
        preferredAccountId={mapPreferredAccountId}
      />
      <BankAisProgressReopen sheetOpen={returnOpen} onOpen={reopenProgress} />
      <BudgetRulesSuggestSheet
        open={suggestOpen}
        source={
          suggestIds.length > 0
            ? { kind: "import_batch", transactionIds: suggestIds }
            : null
        }
        initialResult={suggestInitial}
        onOpenChange={(open) => {
          setSuggestOpen(open);
          if (!open) {
            setSuggestInitial(null);
            setSuggestIds([]);
          }
        }}
        onAccepted={() => {
          router.refresh();
        }}
      />
    </>
  );
}
