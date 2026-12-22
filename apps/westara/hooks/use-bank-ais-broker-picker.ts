"use client";

import { useEffect, useMemo, useState } from "react";
import { resolveExplicitDepotAccountId } from "@/hooks/use-wealthapi-connect-picker";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { BankAisInstitution } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  ETORO_CONNECT_PICKER_ID,
  etoroConnectPickerInstitution,
  withEtoroConnectPicker,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";
import {
  IBKR_CONNECT_PICKER_ID,
  ibkrConnectPickerInstitution,
  withIbkrConnectPicker,
} from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import { withWealthapiConnectPicker } from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusyKey } from "@/lib/react/with-busy-shared";

function useBrokerOffered(
  accountId: string | null,
  path: "/api/etoro-connect/status" | "/api/ibkr-connect/status",
): boolean {
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const href = accountId
      ? `${path}?accountId=${encodeURIComponent(accountId)}`
      : path;
    void Promise.resolve()
      .then(() =>
        captainFetchJson<{
          enabled?: boolean;
          connection?: { id?: string } | null;
        }>(withHouseholdPersonQuery(href)),
      )
      .then((data) => {
        if (cancelled) return;
        setOffered(Boolean(data.enabled) && !data.connection);
      })
      .catch(() => {
        if (!cancelled) setOffered(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, path]);
  return offered;
}

export function useBankAisBrokerPicker<T extends BankAisInstitution>(input: {
  accountId: string | null;
  institutions: readonly T[];
  wealthapiRows: readonly T[];
  showWealthapi: boolean;
  setBusyId: (id: string | null) => void;
  onStartEtoro?: (accountId: string | null) => void;
  onStartIbkr?: (accountId: string | null) => void;
}): {
  showEtoro: boolean;
  showIbkr: boolean;
  pickerInstitutions: T[];
  startEtoro: () => Promise<void>;
  startIbkr: () => Promise<void>;
} {
  const etoroOffered = useBrokerOffered(
    input.accountId,
    "/api/etoro-connect/status",
  );
  const ibkrOffered = useBrokerOffered(
    input.accountId,
    "/api/ibkr-connect/status",
  );
  const showEtoro = etoroOffered;
  const showIbkr = ibkrOffered;

  const pickerInstitutions = useMemo(
    () =>
      withWealthapiConnectPicker(
        withIbkrConnectPicker(
          withEtoroConnectPicker(
            input.institutions,
            showEtoro,
            etoroConnectPickerInstitution() as T,
          ),
          showIbkr,
          ibkrConnectPickerInstitution() as T,
        ),
        input.showWealthapi ? input.wealthapiRows : [],
      ),
    [
      input.institutions,
      input.showWealthapi,
      input.wealthapiRows,
      showEtoro,
      showIbkr,
    ],
  );

  async function startEtoro() {
    await withBusyKey(input.setBusyId, ETORO_CONNECT_PICKER_ID, async () => {
      const target = await resolveExplicitDepotAccountId(
        input.accountId,
        "hasEtoroConnect",
      );
      input.onStartEtoro?.(target);
    });
  }

  async function startIbkr() {
    await withBusyKey(input.setBusyId, IBKR_CONNECT_PICKER_ID, async () => {
      const target = await resolveExplicitDepotAccountId(
        input.accountId,
        "hasIbkrConnect",
      );
      input.onStartIbkr?.(target);
    });
  }

  return {
    showEtoro,
    showIbkr,
    pickerInstitutions,
    startEtoro,
    startIbkr,
  };
}
