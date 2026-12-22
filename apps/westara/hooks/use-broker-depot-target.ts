"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import {
  type BrokerDepotCandidate,
  type BrokerDepotOccupiedKey,
  type BrokerDepotTargetSelection,
  buildCreateBrokerDepotPayload,
  buildCreateBrokerDepotSelection,
  buildInitialBrokerDepotTarget,
  isBrokerDepotSelectionValid,
} from "@/lib/captain/connections/broker-depot-target-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

type UseBrokerDepotTargetInput = {
  open: boolean;
  explicitAccountId: string | null | undefined;
  brokerName: string;
  brokerKeywords: readonly string[];
  occupiedKey: BrokerDepotOccupiedKey;
  defaultCurrency?: string;
};

export function useBrokerDepotTarget({
  open,
  explicitAccountId,
  brokerName,
  brokerKeywords,
  occupiedKey,
  defaultCurrency,
}: UseBrokerDepotTargetInput) {
  const needsSelection = !explicitAccountId;
  const keywordsKey = brokerKeywords.join("\0");

  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [allAccounts, setAllAccounts] = useState<BrokerDepotCandidate[]>([]);
  const [candidates, setCandidates] = useState<BrokerDepotCandidate[]>([]);
  const [createdAccount, setCreatedAccount] = useState<{
    id: string;
    name: string;
    nativeCurrency: string;
  } | null>(null);
  const [selection, setSelection] = useState<BrokerDepotTargetSelection>(() =>
    buildCreateBrokerDepotSelection({
      brokerName,
      defaultCurrency,
    }),
  );

  useEffect(() => {
    if (!open || !needsSelection) return;
    let cancelled = false;
    void Promise.resolve()
      .then(async () => {
        if (cancelled) return;
        setLoading(true);
        setLoadFailed(false);
        setCreatedAccount(null);
        const data = await captainFetchJson<{
          accounts?: BrokerDepotCandidate[];
        }>(withHouseholdPersonQuery("/api/settings/accounts"));
        if (cancelled) return;
        const rows = data.accounts ?? [];
        setAllAccounts(rows);
        const initial = buildInitialBrokerDepotTarget({
          allAccounts: rows,
          occupiedKey,
          brokerName,
          brokerKeywords: keywordsKey ? keywordsKey.split("\0") : [],
          defaultCurrency,
        });
        setCandidates(initial.candidates);
        setSelection(initial.selection);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
        setAllAccounts([]);
        setCandidates([]);
        setSelection(
          buildCreateBrokerDepotSelection({
            brokerName,
            defaultCurrency,
          }),
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    needsSelection,
    brokerName,
    defaultCurrency,
    keywordsKey,
    occupiedKey,
  ]);

  const resolvedAccountId = useMemo(() => {
    if (explicitAccountId) return explicitAccountId;
    if (selection.mode === "existing") return selection.accountId;
    return createdAccount?.id ?? null;
  }, [createdAccount?.id, explicitAccountId, selection]);

  const resetCreated = useCallback(() => {
    setCreatedAccount(null);
  }, []);

  const updateSelection = useCallback((next: BrokerDepotTargetSelection) => {
    setSelection(next);
    setCreatedAccount(null);
  }, []);

  const selectCreateMode = useCallback(() => {
    setSelection(
      buildCreateBrokerDepotSelection({
        allAccounts,
        brokerName,
        defaultCurrency,
      }),
    );
    setCreatedAccount(null);
  }, [allAccounts, brokerName, defaultCurrency]);

  const ensureDepotAccountId = useCallback(async (): Promise<string> => {
    if (explicitAccountId) return explicitAccountId;
    if (selection.mode === "existing") return selection.accountId;
    if (createdAccount) return createdAccount.id;
    const payload = buildCreateBrokerDepotPayload(selection);
    const data = await captainFetchJson<{
      account?: { id: string; name: string; nativeCurrency?: string | null };
    }>(withHouseholdPersonQuery("/api/settings/accounts"), {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (!data.account?.id) {
      throw new Error("DEPOT_CREATE_FAILED");
    }
    const created = {
      id: data.account.id,
      name: data.account.name || payload.name,
      nativeCurrency: data.account.nativeCurrency || payload.nativeCurrency,
    };
    setCreatedAccount(created);
    setSelection({
      mode: "existing",
      accountId: created.id,
      name: created.name,
      nativeCurrency: created.nativeCurrency,
    });
    setCandidates((prev) => [
      {
        id: created.id,
        name: created.name,
        accountType: "bank_portfolio",
        nativeCurrency: created.nativeCurrency,
        institutionName: payload.institutionName,
        ownerLabel: payload.ownerLabel,
        statementBook: false,
      },
      ...prev,
    ]);
    dispatchAccountsRowsRefresh();
    return created.id;
  }, [createdAccount, explicitAccountId, selection]);

  return {
    needsSelection,
    loading,
    loadFailed,
    candidates,
    selection,
    setSelection: updateSelection,
    selectCreateMode,
    valid: !needsSelection || isBrokerDepotSelectionValid(selection),
    willCreateNew:
      needsSelection && selection.mode === "create" && !createdAccount,
    resolvedAccountId,
    ensureDepotAccountId,
    resetCreated,
  };
}
