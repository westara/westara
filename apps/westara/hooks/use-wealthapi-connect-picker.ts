"use client";

import { useEffect, useState } from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useWealthapiConnectCopy } from "@/hooks/use-wealthapi-connect-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type BrokerDepotCandidate,
  type BrokerDepotOccupiedKey,
  isEligibleBrokerDepot,
} from "@/lib/captain/connections/broker-depot-target-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  type WealthapiPickerInstitution,
  wealthapiConnectPickerSlug,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusyKey } from "@/lib/react/with-busy-shared";

export async function resolveExplicitDepotAccountId(
  accountId: string | null,
  occupiedKey: BrokerDepotOccupiedKey,
): Promise<string | null> {
  if (!accountId) return null;
  try {
    const data = await captainFetchJson<{
      accounts?: BrokerDepotCandidate[];
    }>(withHouseholdPersonQuery("/api/settings/accounts"));
    const match = (data.accounts ?? []).find((row) => row.id === accountId);
    if (!match) return null;
    return isEligibleBrokerDepot(match, occupiedKey) ? match.id : null;
  } catch {
    return null;
  }
}

export async function startWealthapiConnectSession(input: {
  institutionId: string;
  accountId: string;
}): Promise<{ link: string | null }> {
  const slug = wealthapiConnectPickerSlug(input.institutionId);
  if (!slug) return { link: null };
  const data = await captainFetchJson<{ link?: string | null }>(
    withHouseholdPersonQuery("/api/wealthapi-connect/session"),
    {
      method: "POST",
      body: JSON.stringify({ accountId: input.accountId, bankSlug: slug }),
    },
  );
  return { link: data.link ?? null };
}

export function useWealthapiConnectPicker(input: {
  accountId: string | null;
  setBusyId: (id: string | null) => void;
  onNeedDepot?: (pending: {
    institutionId: string;
    brokerName: string;
  }) => void;
}) {
  const copy = useWealthapiConnectCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [offered, setOffered] = useState(false);
  const [rows, setRows] = useState<WealthapiPickerInstitution[]>([]);
  const show = offered;

  useEffect(() => {
    let cancelled = false;
    const href = input.accountId
      ? `/api/wealthapi-connect/status?accountId=${encodeURIComponent(input.accountId)}`
      : "/api/wealthapi-connect/status";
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
  }, [input.accountId]);

  useEffect(() => {
    if (!show) return;
    let cancelled = false;
    void Promise.resolve()
      .then(() =>
        captainFetchJson<{ institutions?: WealthapiPickerInstitution[] }>(
          withHouseholdPersonQuery("/api/wealthapi-connect/institutions"),
        ),
      )
      .then((data) => {
        if (!cancelled) setRows(data.institutions ?? []);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [show]);

  async function start(institutionId: string) {
    const slug = wealthapiConnectPickerSlug(institutionId);
    if (!slug) return;
    await withBusyKey(input.setBusyId, institutionId, async () => {
      const explicitDepot = await resolveExplicitDepotAccountId(
        input.accountId,
        "hasWealthapiConnect",
      );
      if (!explicitDepot) {
        const inst = rows.find((row) => row.id === institutionId);
        if (input.onNeedDepot) {
          input.onNeedDepot({
            institutionId,
            brokerName: inst?.name?.trim() || "Depot",
          });
          return;
        }
        toast.error(copy.errorNotDepot);
        return;
      }
      try {
        const data = await startWealthapiConnectSession({
          institutionId,
          accountId: explicitDepot,
        });
        if (data.link) {
          window.location.assign(data.link);
          return;
        }
        toast.error(copy.toastConnectFailed);
      } catch (err) {
        toastCaptainError(copy.toastConnectFailed, err);
      }
    });
  }

  return { show, rows, start };
}
