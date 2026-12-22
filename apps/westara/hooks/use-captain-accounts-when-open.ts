"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import { toFleetAccount } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";

export type CaptainAccountsLoadStatus = "idle" | "loading" | "ready" | "failed";

/** Load fleet accounts while a sheet is open. Fail leaves last-good rows. */
export function useCaptainAccountsWhenOpen(open: boolean): {
  accountsById: ReadonlyMap<string, FleetAccount> | null;
  liveAccountIds: ReadonlySet<string> | null;
  settingsRows: readonly AccountSettingsRow[] | null;
  status: CaptainAccountsLoadStatus;
  retry: () => void;
  reset: () => void;
} {
  const [settingsRows, setSettingsRows] = useState<
    readonly AccountSettingsRow[] | null
  >(null);
  const [status, setStatus] = useState<CaptainAccountsLoadStatus>("idle");
  const loadGen = useRef(0);

  const applySuccess = useCallback((rows: readonly AccountSettingsRow[]) => {
    setSettingsRows(rows);
    setStatus("ready");
  }, []);

  const retry = useCallback(() => {
    const gen = ++loadGen.current;
    setStatus("loading");
    void fetchAccountsSettingsClient()
      .then((rows) => {
        if (gen !== loadGen.current) return;
        applySuccess(rows);
      })
      .catch(() => {
        if (gen !== loadGen.current) return;
        setStatus("failed");
      });
  }, [applySuccess]);

  const reset = useCallback(() => {
    loadGen.current += 1;
    setSettingsRows(null);
    setStatus("idle");
  }, []);

  useEffect(() => {
    if (!open) return;
    const gen = ++loadGen.current;
    void fetchAccountsSettingsClient()
      .then((rows) => {
        if (gen !== loadGen.current) return;
        applySuccess(rows);
      })
      .catch(() => {
        if (gen !== loadGen.current) return;
        setStatus("failed");
      });
    return () => {
      loadGen.current += 1;
    };
  }, [applySuccess, open]);

  const accountsById = useMemo(() => {
    if (!settingsRows) return null;
    return new Map(settingsRows.map((row) => [row.id, toFleetAccount(row)]));
  }, [settingsRows]);

  const liveAccountIds = useMemo(() => {
    if (!settingsRows) return null;
    return new Set(settingsRows.map((row) => row.id));
  }, [settingsRows]);

  return {
    accountsById,
    liveAccountIds,
    settingsRows,
    status,
    retry,
    reset,
  };
}
