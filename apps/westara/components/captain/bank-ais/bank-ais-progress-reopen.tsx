"use client";

import { ChevronRight, Loader2 } from "lucide-react";
import { useSyncExternalStore } from "react";

import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useBankAisHolenSession } from "@/hooks/use-bank-ais-holen-session";
import {
  bankAisProgressCanReopen,
  getBankAisConnectProgressBusy,
  getBankAisConnectProgressBusyServer,
  getBankAisProgressLeftKind,
  getBankAisProgressLeftKindServer,
  subscribeBankAisConnectProgress,
} from "@/lib/captain/bank-ais/bank-ais-connect-progress-store-shared";
import { cn } from "@/lib/utils";

/**
 * Way back into Konten verknüpfen while the bank is still sending accounts
 * or Holen is fetching each account. The sheet can close; this stays.
 */
export function BankAisProgressReopen({
  sheetOpen,
  onOpen,
}: {
  sheetOpen: boolean;
  onOpen: () => void;
}) {
  const copy = useBankAisCopy();
  const holen = useBankAisHolenSession();
  const connectBusy = useSyncExternalStore(
    subscribeBankAisConnectProgress,
    getBankAisConnectProgressBusy,
    getBankAisConnectProgressBusyServer,
  );
  const leftKind = useSyncExternalStore(
    subscribeBankAisConnectProgress,
    getBankAisProgressLeftKind,
    getBankAisProgressLeftKindServer,
  );
  const visible = bankAisProgressCanReopen({
    sheetOpen,
    connectBusy,
    holenBusy: holen.busy,
    holenLineCount: holen.lines.length,
    leftKind,
  });
  if (!visible) return null;

  const fetchingAccounts = holen.busy && holen.lines.length > 0;
  const live = fetchingAccounts || connectBusy;
  const label = fetchingAccounts
    ? copy.syncProgressTitle
    : connectBusy
      ? copy.returnConnecting
      : copy.progressReopen;

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4",
        "bottom-[calc(var(--captain-mobile-nav-offset)+0.75rem)]",
        "md:bottom-6 md:left-6 md:right-auto md:justify-start",
      )}
    >
      <button
        type="button"
        className="captain-touch pointer-events-auto inline-flex h-11 max-w-full items-center gap-2 rounded-full border border-border/70 bg-background/95 px-4 text-sm font-medium text-foreground shadow-sm backdrop-blur-sm"
        onClick={onOpen}
        aria-label={copy.progressReopen}
        data-testid="bank-ais-progress-reopen"
      >
        {live ? (
          <Loader2
            className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
            aria-hidden
          />
        ) : null}
        <span className="min-w-0 truncate">{label}</span>
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
      </button>
    </div>
  );
}
