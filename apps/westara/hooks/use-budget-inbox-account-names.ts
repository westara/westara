"use client";

import { useEffect, useState } from "react";

import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import {
  buildAccountNameByIdMap,
  buildAccountOwnerByIdMap,
} from "@/lib/captain/budget/budget-import-source-display-shared";

/** Account names and owners for the Account column of the bookings. */
export function useBudgetInboxAccountNames() {
  const [accountNameById, setAccountNameById] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [accountOwnerById, setAccountOwnerById] = useState<Map<string, string>>(
    () => new Map(),
  );

  useEffect(() => {
    let cancelled = false;
    void fetchAccountsSettingsClient()
      .then((accounts) => {
        if (cancelled) return;
        setAccountNameById(buildAccountNameByIdMap(accounts));
        setAccountOwnerById(buildAccountOwnerByIdMap(accounts));
      })
      .catch(() => {
        // optional — Account column still shows notes without names
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { accountNameById, accountOwnerById };
}
