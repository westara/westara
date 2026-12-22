"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import {
  getBankAisActualsSyncBusy,
  getBankAisActualsSyncBusyServer,
  subscribeBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import { bankAisDepotTapeNoteModel } from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import type { BankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-shared";
import { readBankAisStatusShared } from "@/lib/captain/bank-ais/bank-ais-status-read-shared";
import { importWizardHref } from "@/lib/captain/import/import-wizard-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

/** Persistent Logbook line when a connected depot has no SECURITY bookings. */
export function BankAisDepotTapeNote() {
  const copy = useBankAisCopy();
  const [status, setStatus] = useState<BankAisPlatformStatus | null>(null);
  const busy = useSyncExternalStore(
    subscribeBankAisActualsSync,
    getBankAisActualsSyncBusy,
    getBankAisActualsSyncBusyServer,
  );
  const wasBusyRef = useRef(busy);

  const refresh = useCallback(async () => {
    try {
      const data = await readBankAisStatusShared(
        withHouseholdPersonQuery("/api/bank-ais/status"),
      );
      setStatus({
        configured: data.configured,
        entitled: data.entitled,
        connections: data.connections ?? [],
        sandboxAvailable: data.sandboxAvailable,
      });
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      void refresh();
    });
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  useEffect(() => {
    if (wasBusyRef.current && !busy) {
      void refresh();
    }
    wasBusyRef.current = busy;
  }, [busy, refresh]);

  const model = bankAisDepotTapeNoteModel(status?.connections ?? []);
  if (!model) return null;
  const note = copy.depotTapeNoteFromModel(model);
  if (!note) return null;

  return (
    <p className="captain-type-meta mb-3 max-w-3xl text-pretty text-muted-foreground">
      <span>{note}</span>
      {" · "}
      <Link
        href={importWizardHref("logbook")}
        className="captain-touch captain-focus-ring inline-flex min-h-11 items-center text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
      >
        {copy.depotTapeImportCta(model.hosts.length > 1)}
      </Link>
    </p>
  );
}
