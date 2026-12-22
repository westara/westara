"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { EtoroConnectStatus } from "@/components/captain/etoro-connect/etoro-connect-status";
import { IbkrConnectStatus } from "@/components/captain/ibkr-connect/ibkr-connect-status";
import { IntegrationsSettingsNavRow } from "@/components/captain/integrations/integrations-settings-nav-row";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { WealthapiConnectStatus } from "@/components/captain/wealthapi-connect/wealthapi-connect-status";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useEtoroConnectCopy } from "@/hooks/use-etoro-connect-copy";
import { useIbkrConnectCopy } from "@/hooks/use-ibkr-connect-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { useWealthapiConnectCopy } from "@/hooks/use-wealthapi-connect-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { CAPTAIN_STATUS_PILL_SHEET } from "@/lib/captain/core/status-pill-shared";
import { CAPTAIN_CONNECTION_SHEET_HEADER } from "@/lib/captain/core/ui-classes-shared";
import {
  buildIntegrationsDepotRows,
  type IntegrationsDepotPayload,
  type IntegrationsDepotRow,
  integrationsDepotRowKey,
} from "@/lib/captain/integrations/integrations-depot-rows-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";

function payloadOf(
  result: PromiseSettledResult<IntegrationsDepotPayload>,
): IntegrationsDepotPayload | undefined {
  return result.status === "fulfilled" ? result.value : undefined;
}

export function IntegrationsDepotRows({
  onLiveCountChange,
}: {
  onLiveCountChange?: (count: number) => void;
}) {
  const etoroCopy = useEtoroConnectCopy();
  const wealthapiCopy = useWealthapiConnectCopy();
  const ibkrCopy = useIbkrConnectCopy();
  const isMobile = useIsMobile();
  const side = isMobile ? "bottom" : "right";
  const [rows, setRows] = useState<IntegrationsDepotRow[]>([]);
  const [open, setOpen] = useState<IntegrationsDepotRow | null>(null);

  const labels = useMemo(
    () => ({
      etoroTitle: etoroCopy.sectionTitle,
      etoroStatus: etoroCopy.integrationsConnected,
      wealthapiFallback: wealthapiCopy.sectionTitle,
      wealthapiStatus: wealthapiCopy.integrationsConnected,
      ibkrTitle: ibkrCopy.sectionTitle,
      ibkrStatus: ibkrCopy.statusConnected,
    }),
    [
      etoroCopy.integrationsConnected,
      etoroCopy.sectionTitle,
      ibkrCopy.sectionTitle,
      ibkrCopy.statusConnected,
      wealthapiCopy.integrationsConnected,
      wealthapiCopy.sectionTitle,
    ],
  );

  const applyPayloads = useCallback(
    (
      etoro?: IntegrationsDepotPayload,
      wealthapi?: IntegrationsDepotPayload,
      ibkr?: IntegrationsDepotPayload,
    ) => {
      const next = buildIntegrationsDepotRows({
        etoro,
        wealthapi,
        ibkr,
        labels,
      });
      setRows(next);
      onLiveCountChange?.(next.length);
      setOpen((current) => {
        if (!current) return null;
        return (
          next.find(
            (row) =>
              row.kind === current.kind && row.accountId === current.accountId,
          ) ?? null
        );
      });
    },
    [labels, onLiveCountChange],
  );

  const loadPayloads = useCallback(async () => {
    const [etoro, wealthapi, ibkr] = await Promise.allSettled([
      captainFetchJson<IntegrationsDepotPayload>(
        withHouseholdPersonQuery("/api/etoro-connect/status"),
      ),
      captainFetchJson<IntegrationsDepotPayload>(
        withHouseholdPersonQuery("/api/wealthapi-connect/status"),
      ),
      captainFetchJson<IntegrationsDepotPayload>(
        withHouseholdPersonQuery("/api/ibkr-connect/status"),
      ),
    ]);
    return {
      etoro: payloadOf(etoro),
      wealthapi: payloadOf(wealthapi),
      ibkr: payloadOf(ibkr),
    };
  }, []);

  const refresh = useCallback(async () => {
    const next = await loadPayloads();
    applyPayloads(next.etoro, next.wealthapi, next.ibkr);
  }, [applyPayloads, loadPayloads]);

  useEffect(() => {
    let cancelled = false;
    void loadPayloads().then((next) => {
      if (cancelled) return;
      applyPayloads(next.etoro, next.wealthapi, next.ibkr);
    });
    return () => {
      cancelled = true;
    };
  }, [applyPayloads, loadPayloads]);

  if (rows.length === 0 && open == null) return null;

  return (
    <>
      {rows.map((row) => (
        <IntegrationsSettingsNavRow
          key={integrationsDepotRowKey(row)}
          title={row.title}
          ariaLabel={row.title}
          onClick={() => setOpen(row)}
        />
      ))}

      <Sheet
        open={open != null}
        onOpenChange={(next) => {
          if (!next) setOpen(null);
        }}
      >
        <SheetContent
          side={side}
          dismiss="drag"
          className={cn(
            "flex min-h-0 flex-col gap-0 overflow-hidden p-0",
            "captain-sheet captain-trade-sheet",
            side === "bottom" &&
              "data-[side=bottom]:h-[calc(100dvh-var(--captain-phone-panel-top,3.75rem))] data-[side=bottom]:max-h-[calc(100dvh-var(--captain-phone-panel-top,3.75rem))] rounded-t-2xl pb-[env(safe-area-inset-bottom)]",
          )}
        >
          <SheetHeader className={CAPTAIN_CONNECTION_SHEET_HEADER}>
            <SheetTitle className="text-pretty font-[family-name:var(--font-captain-display)] text-base font-semibold leading-snug tracking-tight sm:text-lg">
              {open?.title ?? ""}
            </SheetTitle>
            {open?.status ? (
              <CaptainStatusPill
                tone="ok"
                label={open.status}
                className={CAPTAIN_STATUS_PILL_SHEET}
              />
            ) : null}
            <SheetDescription className="sr-only">
              {open?.status ?? ""}
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
            {open?.kind === "etoro" && open.accountId ? (
              <EtoroConnectStatus
                embedded
                hideChrome
                accountId={open.accountId}
                onAccountsChanged={() => {
                  void refresh();
                }}
              />
            ) : null}
            {open?.kind === "wealthapi" && open.accountId ? (
              <WealthapiConnectStatus
                embedded
                hideChrome
                accountId={open.accountId}
                onAccountsChanged={() => {
                  void refresh();
                }}
              />
            ) : null}
            {open?.kind === "ibkr" && open.accountId ? (
              <IbkrConnectStatus
                embedded
                hideChrome
                accountId={open.accountId}
                onAccountsChanged={() => {
                  void refresh();
                }}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
